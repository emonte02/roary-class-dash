import * as T from 'three'
import { openCampus, daylight, contact, mapLayer, garageMap, campusGuide } from '@fiu/virtual-campus'
import {
  relief,
  garageAt,
  garages,
  activeRamp,
  rampHeight,
  corridors,
  traffic,
  streetAt,
  extent,
  courtDriveHeight,
  bridgeDriveHeight,
  gateDriveHeight,
  techDriveHeight,
  sipaDriveZoom,
  storageDriveZoom,
  walkingMap,
} from '@fiu/virtual-campus/navigation'
import { box, cyl, white, sedan, combine } from './art.js'
import { breathe, countTextures, drawOnce, steadyPicture } from './prepare.js'
import { route, clamp } from './route.js'
import { looseObjects } from './props.js'
import { fadeTrees, lookThrough, sightMap } from './view.js'
import { shuttleImpacts, launch, contactDepth } from './shuttle-impact.js'
import { shift, driveCart, dispatch, rotation } from './shuttle.js'
import { shuttleArt } from './shuttle-art.js'

const PI = Math.PI,
  sin = Math.sin,
  cos = Math.cos
const delta = (a, b) => Math.atan2(sin(b - a), cos(b - a))
function place(mesh, p) {
  const g = garageAt(p.x, p.z)
  const r = activeRamp(g, p)
  const pitch = r ? -Math.atan(((rampHeight(r, p.x + 1.5) - rampHeight(r, p.x - 1.5)) * sin(p.angle)) / 3) : 0
  mesh.position.set(p.x, relief(p.x, p.z) + (p.y ?? 0) + (g ? 0.055 : 0), p.z)
  mesh.rotation.set(pitch, p.angle, mesh.rotation.z, 'YXZ')
}
function cones(offsets = [-0.61, 0.61]) {
  const p = new T.Group()
  for (const s of offsets) {
    box(p, 0xde4e11, s, 0.093, 0, 0.91, 0.18, 0.91)
    for (let k = 0; k < 5; k++)
      cyl(p, k % 2 ? white : 0xff5005, s, k * 0.27 + 0.26, 0, 0.45 - k * 0.089, 0.28)
  }
  combine(p)
  return p
}
// `progress` gets the finished share of the load, from 0 to 1, and a short text.
export async function createGame({ $, finish, beep, prefs, engine, audio, progress, lost }) {
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(52, 1, 0.18, 420)
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  $('world').append(renderer.domElement)
  // The campus frees its shapes after the load, so a lost picture cannot return.
  renderer.domElement.addEventListener('webglcontextlost', lost)
  // The campus does not report its progress. Move the bar with the time, more
  // and more slowly, so that it never reaches the end of a step too early.
  // `usual` is the time of the step on a computer, in milliseconds.
  async function follow(work, from, to, text, usual, share = () => 0) {
    const began = performance.now()
    const look = () => {
      const time = 0.95 * (1 - Math.exp((began - performance.now()) / usual))
      progress(from + (to - from) * Math.min(1, Math.max(time, share())), text)
    }
    look()
    const timer = setInterval(look, 100)
    try {
      return await work
    } finally {
      clearInterval(timer)
    }
  }
  const {
    sun,
    roofs,
    update: updateCampus,
    warm,
  } = await follow(
    openCampus({ scene, camera: cam, renderer, parkedVehicles: true }),
    0.1,
    0.55,
    'Building the campus',
    3500,
  )
  // Read the shapes before the campus frees them.
  const loose = await looseObjects(scene, walkingMap(undefined, undefined, true), thump)
  const sight = await sightMap(scene)
  fadeTrees(scene)
  const pictures = countTextures(scene)
  await follow(
    warm({ release: true }),
    0.55,
    0.75,
    'Painting the buildings',
    1800,
    () => renderer.info.memory.textures / pictures,
  )

  const layer = mapLayer(),
    map = $('map').getContext('2d')
  const shuttle = shuttleArt(scene),
    car = shuttle.cart
  const shadow = contact(scene, 0, 0, 2.5, 5.1, 0.126)
  const crossTraffic = traffic.flatMap((street, j) => {
    const path = route(street)
    return Array.from({ length: Math.ceil(path.length / 145) }, (_, i) => {
      const obj = sedan(scene, [0x2778bf, 0xe9dacf, 0x931b23, 0x2d4058][(i + j) % 4])
      combine(obj)
      return { obj, path, start: 37 + i * 143, side: i % 2 ? 1 : -1 }
    })
  })
  // Include the short road segments near the first three pickups.
  function circleTraffic() {
    return corridors
      .filter(([name, oneWay]) => name === 'East Campus Circle' && !oneWay)
      .flatMap(([, , points]) => {
        const path = route(points)
        const count = Math.ceil(path.length / 92)
        return Array.from({ length: count }, (_, i) => {
          const obj = sedan(scene, [0x3582ac, 0xffcb50, 0xc83440, 0xd9ecf3][i % 4])
          combine(obj)
          return { obj, path, start: ((i + 0.3) * path.length) / count, side: i % 2 ? 1 : -1 }
        })
      })
  }

  crossTraffic.push(...circleTraffic())
  shuttle.impacts = shuttleImpacts(scene, crossTraffic, cones([0]), loose, collision)
  const rideRequests = rotation(),
    keys = new Set()
  let state,
    then,
    raf,
    drag,
    pedal,
    gas,
    active = false,
    scale = 1
  function resize() {
    const w = $('drive').clientWidth,
      h = $('drive').clientHeight
    if (!w || !h) return
    renderer.setPixelRatio(scale * Math.min(devicePixelRatio, 1.75, Math.sqrt(2100000 / (w * h))))
    renderer.setSize(w, h)
    cam.aspect = w / h

    cam.updateProjectionMatrix()
  }
  window.addEventListener('resize', resize)
  const watchPicture = steadyPicture((share) => {
    scale = share
    resize()
  })
  function toast(msg, time = 1.2) {
    $('toast').textContent = msg
    state.toast = time
  }
  function hint(msg, time = 3) {
    $('hint').textContent = msg
    state.hint = time
  }

  function start() {
    resize()
    state = { ...shift(Math.random, rideRequests), t: 0, score: 0, hit: 0, speed: 0, view: +prefs.chase }
    state.pushCar = (bay) => shuttle.impacts.parkedHit(state, bay)
    state.pushCar.loose = (item) => loose.knock(item, state)
    shuttle.impacts.reset(true)
    loose.reset()
    clearControls()
    toast('', 0)
    hint(
      matchMedia('(pointer: coarse)').matches
        ? 'Hold Gas · Drag to steer · Choose a colored ring'
        : 'WASD or arrows · Choose a colored ring',
      5,
    )
    step(0)
    render(0)
    resume()
  }
  function clearControls() {
    drag = null
    pedal = gas = null
    keys.clear()
    showPedals(false, false)
  }
  // Use the same unlocked Web Audio context as the engine and pickup chime.
  // A late download must never play over a different ride or the pause menu.
  let requestVoice
  function stopVoice() {
    if (requestVoice?.onended) requestVoice.stop()
    requestVoice = null
  }
  async function speakRequest(s) {
    if (!prefs.sound || !audio) return
    stopVoice()
    const source = audio.createBufferSource()
    requestVoice = source
    try {
      const response = await fetch(import.meta.env.BASE_URL + 'voices/' + s.request.file)
      if (!response.ok) throw new Error('Missing student recording')
      source.buffer = await audio.decodeAudioData(await response.arrayBuffer())
      if (requestVoice !== source || !prefs.sound || s.requestTime <= 0) return
      source.connect(audio.destination)
      source.onended = () => {
        if (requestVoice === source) requestVoice = null
      }
      source.start(audio.currentTime + 0.13)
    } catch (error) {
      console.warn('Student audio unavailable', error)
    } finally {
      if (requestVoice === source && !source.onended) requestVoice = null
    }
  }
  function pause() {
    stopVoice()
    engine(0, false)
    active = false
    cancelAnimationFrame(raf)
    clearControls()
  }
  function resume() {
    if (active) return
    active = true
    then = performance.now()
    raf = requestAnimationFrame(frame)
  }

  function camera() {
    toast(prefs.chase ? 'Chase camera' : 'Elevated camera', 0.85)
  }
  function collision() {
    const s = state
    if (s.hit > 0) return
    s.hit = 0.48
    const penalty = Math.min(50, s.score)
    s.score -= penalty
    s.chain = 0
    s.clean = false
    beep(105, 0.21)
    navigator.vibrate?.(38)
    if (penalty && s.toast <= 0) toast('−' + penalty + ' pts', 0.5)
  }
  // A tree or a sign costs a little speed, but no points.
  function thump(item) {
    if (state.t - (state.thump ?? -1) < 0.12) return
    state.thump = state.t
    beep(item.height > 2.2 ? 88 : 190, 0.12)
    navigator.vibrate?.(16)
  }
  function step(dt) {
    const s = state
    s.t += dt
    s.hit -= dt
    if (s.toast > 0 && (s.toast -= dt) <= 0) $('toast').textContent = ''
    if (s.hint > 0 && (s.hint -= dt) <= 0) $('hint').textContent = ''

    const steer = drag
      ? drag.turn
      : Number(keys.has('ArrowRight') || keys.has('KeyD')) - Number(keys.has('ArrowLeft') || keys.has('KeyA'))
    const braking = pedal !== null || keys.has('ArrowDown') || keys.has('KeyS')
    const accelerating = !braking && (gas !== null || keys.has('ArrowUp') || keys.has('KeyW'))
    driveCart(s, dt, steer, braking, accelerating, loose, collision, s.pushCar)
    shuttle.impacts.step(s, dt)
    loose.step(s, dt)
    const before = s.passenger
    if (dispatch(s, dt, toast, beep)) {
      finish(s.rides > 0, s.score, s.rides + ' on time · ' + s.late + ' late')
      return
    }
    if (!before && s.passenger) {
      hint('', 0)
      speakRequest(s)
    } else if (before && !s.passenger) stopVoice()
    s.garage = garageAt(s.point.x, s.point.z) || garages[0]
    s.braking = braking
    s.accelerating = accelerating
    for (const vehicle of crossTraffic) {
      const { obj, path, start, side } = vehicle
      if (s.t === 0) {
        vehicle.wait = 0
        vehicle.close = false
      }
      const d = (start + (s.t - vehicle.wait) * 7.8) % path.length
      const pos = path.sample(side === 1 ? d : path.length - d, side * 1.66)
      const distance = Math.hypot(pos.x - s.point.x, pos.z - s.point.z)
      if (shuttle.impacts.displaced(vehicle, s, pos, dt)) continue
      // Keep traffic already at the arrival point out of play until it clears.
      if (s.t === 0) vehicle.hiddenOnArrival = distance < 14
      if (distance > 16) vehicle.hiddenOnArrival = false
      obj.visible = !vehicle.hiddenOnArrival && distance < 196 && d > 4 && d < path.length - 4
      if (!obj.visible) continue
      if (side < 0) pos.angle += PI
      if (Math.abs(s.speed) < 2) {
        // Yield to Roary.
        const point = s.point
        const dx = point.x - pos.x,
          dz = point.z - pos.z
        const ahead = dx * sin(pos.angle) + dz * cos(pos.angle)
        const across = dx * cos(pos.angle) - dz * sin(pos.angle)
        if (ahead > 0 && ahead < 6 && Math.abs(across) < 2.6) {
          vehicle.wait += dt
        }
      }
      place(obj, pos)
      if (s.point.y > 2 || !s.ready) continue
      const hit = distance < 6 && contactDepth(s.point, pos)
      if (hit) {
        vehicle.close = false
        vehicle.body = launch(s, pos, hit)
        collision('Traffic hit!')
      } else if (distance < 5.4 && s.speed > 17 && s.passenger && s.hit <= 0) vehicle.close = s.passenger
      else if (distance > 7 && vehicle.close) {
        if (vehicle.close === s.passenger && s.hit <= 0) {
          s.score += 40
          toast('Close pass · +40', 0.7)
          beep(960)
        }
        vehicle.close = false
      }
    }
  }
  function drawMap() {
    const s = state,
      p = s.point,
      m = map
    m.clearRect(0, 0, 360, 256)
    m.save()

    const center = 172,
      zoom = 1.42
    m.translate(180, center)
    m.scale(zoom, zoom)
    m.rotate(p.angle - PI)
    m.translate(-p.x, -p.z)
    m.drawImage(layer, 0, 0, ...extent)
    for (const g of garages) {
      if (Math.hypot(g.x - p.x, g.z - p.z) > 210) continue
      m.fillStyle = g === garageAt(p.x, p.z) ? '#21bd8a' : '#477598'
      m.fillRect(g.left, g.top, g.w, g.h)
      garageMap(m, g, garageAt(p.x, p.z) === g && p.y === g.y)
      m.save()
      m.translate(g.cx, g.cz)
      m.rotate(PI - p.angle)
      m.fillStyle = 'white'
      m.textAlign = 'center'
      m.font = 'bold 15px Arial'
      m.fillText(g.name, 0, 0)
      m.restore()
    }
    m.restore()
    const pin = (target, gap, up = 70, down = up) => {
      const dx = (target.x - p.x) * zoom,
        dz = (target.z - p.z) * zoom
      const u = dz * sin(p.angle) - dx * cos(p.angle)
      const v = -dx * sin(p.angle) - dz * cos(p.angle)
      const scale = Math.max(
        Math.min(1, 150 / Math.abs(u), (v < 0 ? up : down) / Math.abs(v)),
        gap / Math.hypot(u, v),
      )
      return Number.isFinite(scale) ? [180 + u * scale, center + v * scale] : null
    }
    const garage = garageAt(p.x, p.z)
    const street = garage
      ? garage.name +
        ' · ' +
        (p.y === garage.y && garage.y ? 'Level 2' : activeRamp(garage, p) ? 'Ramp' : 'Level 1')
      : streetAt(p)
    if (street) {
      m.fillStyle = '#031c40ea'
      m.fillRect(0, 200, 360, 56)
      m.fillStyle = '#fff9df'
      m.textAlign = 'center'
      m.font = '600 39px Barlow'
      m.fillText(street, 180, 240, 318)
    }
    if (s.target) {
      const at = pin(s.target, 30, 150, 14)
      if (at) {
        m.fillStyle = '#25ffac'
        m.strokeStyle = '#082247'
        m.lineWidth = 4
        m.beginPath()
        m.arc(...at, 12, 0, 2 * PI)
        m.fill()
        m.stroke()
      }
    }
    m.fillStyle = '#ffcf18'
    m.strokeStyle = '#071e40'
    m.lineWidth = 3
    m.save()
    m.translate(180, center)
    m.beginPath()
    m.moveTo(0, -23)
    m.lineTo(-17, 17)
    m.lineTo(0, 10)
    m.lineTo(17, 17)
    m.closePath()
    m.fill()
    m.stroke()
    m.restore()
  }
  function followDrive(s, dt) {
    const p = s.point,
      a = s.yaw
    const inGarage =
      clamp((s.garage.h / 2 + 8 - Math.abs(p.z - s.garage.cz)) / 14, 0, 1) *
      clamp((s.garage.w / 2 + 8 - Math.abs(p.x - s.garage.cx)) / 14, 0, 1)
    const v = (0.74 + 0.26 * s.view) * (1 - inGarage)
    const baseZoom = cam.aspect < 0.78 ? 1.38 - v * 0.33 : 0.92
    const approachZoom = sipaDriveZoom(p.x, p.z, baseZoom, v)
    const zoom = storageDriveZoom(p.x, p.z, approachZoom, v, a)
    const dist = (13 - v * 3.4) * zoom
    const rise = courtDriveHeight(p.x, p.z, a, dist, (11.55 - v * 8.02) * zoom)
    const bridgeHeight = bridgeDriveHeight(p.x, p.z, a, dist, rise)
    const techHeight = techDriveHeight(p.x, p.z, a, dist, bridgeHeight)
    let height = gateDriveHeight(p.x, p.z, a, dist, techHeight)
    // Go below a roof together with the shuttle, and stay in front of a wall.
    // Look a little ahead, because the camera needs time to move.
    const best = { back: dist, height }
    if (!inGarage)
      for (const early of [0, s.speed * 0.18]) {
        const way = s.heading ?? a
        const next = sight.place(p.x + early * sin(way), p.z + early * cos(way), a, dist, height)
        best.back = Math.min(best.back, next.back)
        best.height = Math.min(best.height, next.height)
      }
    const drop = height - best.height,
      near = dist - best.back
    s.drop = T.MathUtils.damp(s.drop ?? drop, drop, drop > s.drop ? 12 : 3, dt)
    s.near = T.MathUtils.damp(s.near ?? near, near, near > s.near ? 12 : 3, dt)
    height -= s.drop
    const back = dist - s.near
    const y = p.y ?? 0

    const center = p.x,
      centerZ = p.z
    cam.position.set(center - back * sin(a), y + height + inGarage * 4, centerZ - back * cos(a))
    const ahead = (11 + v * 1.5 - inGarage * 3.7) * zoom
    cam.lookAt(center + sin(a) * ahead, y + 0.35 + v * 0.39, centerZ + cos(a) * ahead)
  }
  function showGarages(p, current, incline, behind) {
    const y = p.y ?? 0
    roofs.forEach(({ roof, shell, deck, ramps }, i) => {
      const g = garages[i]
      const inside = current === g
      roof.visible = shell.visible = !inside && behind !== g
      deck.visible = !g.y || (inside && y > 1.05)
      for (const [j, ramp] of ramps.entries()) {
        const overpass = inside && !incline && y < 0.5 && Math.abs(g.ramps[j].z - p.z) < 14
        ramp.visible = !overpass
      }
    })
  }

  function render(dt) {
    const s = state,
      p = s.point
    showPedals(s.braking, s.accelerating)
    engine(s.speed, true)
    place(car, p)
    car.brakeLamps.visible = s.braking
    const lean = clamp(delta(s.yaw, p.angle), -0.21, 0.21)
    car.driver.rotation.y = T.MathUtils.damp(car.driver.rotation.y, lean * 1.65, 9, dt)
    const slip = clamp(delta(s.heading ?? p.angle, p.angle), -0.35, 0.35)
    car.rotation.z = T.MathUtils.damp(
      car.rotation.z,
      lean * Math.min(0.21, Math.abs(s.speed) * 0.014) + slip * 0.04,
      9,
      dt,
    )
    shadow.position.set(p.x, relief(p.x, p.z) + p.y + 0.128, p.z)
    shadow.rotation.set(-PI / 2 + car.rotation.x, p.angle, 0, 'YXZ')
    s.yaw += delta(s.yaw, p.angle) * (1 - Math.exp(-9 * dt))
    s.view = T.MathUtils.damp(s.view, +prefs.chase, 7, dt)
    followDrive(s, dt)
    cam.position.y += relief(p.x, p.z)
    s.rush = T.MathUtils.damp(s.rush || 0, clamp((s.speed - 12) / 10, 0, 1), 4, dt)
    cam.fov = 52 + s.rush * 5 + 13 * clamp((0.8 - cam.aspect) / 0.35, 0, 1)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    lookThrough(cam, p.x, relief(p.x, p.z) + (p.y ?? 0) + 1.1, p.z)
    sun.target.position.set(p.x + 7 * sin(s.yaw), 0, p.z + 7 * cos(s.yaw))
    sun.position.copy(sun.target.position).add(daylight)
    const current = garageAt(p.x, p.z)
    showGarages(p, current, activeRamp(current, p), garageAt(cam.position.x, cam.position.z))
    updateCampus(p, s.t, false, true)
    loose.hideTrees()
    $('flash').style.opacity = clamp((s.hit - 0.34) * 1.4, 0, 0.2)
    const seconds = Math.ceil(s.time)
    $('time').textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
    $('time').style.color = s.time < 8 ? '#ff856c' : 'white'
    $('score').textContent = s.score + ' PTS'
    shuttle.update(s, cam)
    $('request').hidden = !(s.requestTime > 0)
    if (s.requestTime > 0) $('request').textContent = s.request.text
    $('bearing').hidden = !s.target
    if (s.target) {
      const gap = Math.ceil(Math.hypot(s.target.x - p.x, s.target.z - p.z))
      $('target').textContent = s.target.name
      $('distance').textContent =
        gap + ' m · ' + Math.ceil(s.deadline) + 's · +' + s.passenger.tier.bonus + 's'
    } else {
      $('target').textContent = 'Look for riders'
      $('distance').textContent = s.rides + ' on time'
    }
    $('distance').style.color = s.passenger && s.deadline < 7 ? '#ff856c' : ''
    $('pace').textContent = s.ground + ' · ' + Math.round(Math.abs(s.speed) * 3.6) + ' km/h'
    drawMap()
    renderer.render(scene, cam)
    shuttle.drawArrow(renderer, $('bearing'), s)
  }
  function frame(now) {
    if (!active) return
    watchPicture(now - then)
    const dt = Math.min(0.25, (now - then) / 1000)
    then = now
    for (let t = 0; t < dt && active; t += 1 / 60) step(Math.min(1 / 60, dt - t))
    if (!active) return
    render(dt)
    raf = requestAnimationFrame(frame)
  }
  const world = $('world')
  world.addEventListener('pointerdown', (e) => {
    if (!active || drag) return
    world.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, turn: 0 }
  })
  world.addEventListener('pointermove', (e) => {
    if (drag?.id !== e.pointerId) return
    const diff = e.clientX - drag.x
    drag.turn = clamp(diff / 56, -1, 1)
  })
  function showPedals(braking, accelerating) {
    $('pedal').classList.toggle('pressed', braking)
    $('gas').classList.toggle('pressed', accelerating)
    const label = accelerating ? Math.round(Math.abs(state.speed) * 2.23694) + ' mph' : 'Gas'
    if ($('speed').textContent !== label) $('speed').textContent = label
  }
  for (const id of ['gas', 'pedal']) {
    $(id).addEventListener('pointerdown', (e) => {
      if (!active) return
      if (id === 'gas') gas = e.pointerId
      else pedal = e.pointerId
      $(id).setPointerCapture(e.pointerId)
    })
  }
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
    window.addEventListener(name, (e) => {
      if (drag?.id === e.pointerId) drag = null
      if (pedal === e.pointerId) pedal = null
      if (gas === e.pointerId) gas = null
    })
  window.addEventListener('keydown', (e) => {
    if (active) keys.add(e.code)
  })
  window.addEventListener('keyup', (e) => keys.delete(e.code))

  // Make the riders, the arrow and the cars that a crash can move, before the
  // first one is necessary.
  const extras = [car, ...crossTraffic.map(({ obj }) => obj)]
  for (const make of [shuttle.prepare, shuttle.impacts.prepare])
    for (const part of make()) {
      if (part) extras.push(part)
      await breathe()
    }
  shuttle.drawArrow.prepare(renderer)
  await drawOnce(renderer, scene, extras, (share) => progress(0.75 + 0.24 * share, 'Calling the riders'))
  shuttle.impacts.reset(true)

  return {
    start,
    pause,
    resume,
    camera,
    guide(sheet) {
      campusGuide(sheet, layer, state.point, null, null)
    },
  }
}
