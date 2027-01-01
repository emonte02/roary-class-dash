import test from 'node:test'
import { statSync } from 'node:fs'
import assert from 'node:assert/strict'
import {
  shift,
  rotation,
  stops,
  pickups,
  dispatch,
  driveCart,
  terrain,
  rideRequest,
  offer,
  tiers,
} from '../src/shuttle.js'
import { garages } from '@fiu/virtual-campus/navigation'
import { walkingMap } from '@fiu/virtual-campus/navigation'
import { checkDropoffs } from './dropoffs.js'
import { nearby } from '../src/route.js'

const map = walkingMap(undefined, undefined, true)
const fresh = () => ({ ...shift(), score: 0, speed: 0, stun: 0 })
const noop = () => {}
const tick = (s, dt = 1 / 60) => dispatch(s, dt, noop, noop, () => 0.5)

test('holding gas through a pickup keeps accelerating on the road', () => {
  const s = fresh()
  tick(s, 10)
  assert.equal(s.time, 90)
  for (let i = 0; i < 108; i++) {
    const before = s.speed
    driveCart(s, 1 / 60, 0, false, true, map, assert.fail)
    tick(s)
    assert.ok(s.speed >= before)
  }
  assert.equal(s.passenger.id, pickups[0].id)
  assert.ok(s.speed > 40)
  Object.assign(s.point, { x: s.target.x, z: s.target.z })
  tick(s)
  assert.equal(s.rides, 1)
  assert.ok(s.score > 400)
  assert.ok(s.time > 105)
  assert.equal(s.passenger, null)
  assert.equal(s.target, null)
  assert.equal(s.requestTime, 0)
})

test('each student has multiple cross-campus choices with code and building name', () => {
  assert.ok(pickups.length >= 49)
  for (const p of pickups) {
    const choices = new Set()
    for (const rand of [0, 0.999]) {
      const s = fresh()
      Object.assign(s.point, p)
      s.spawnAt = { ...p }
      const advertised = offer(p, () => rand)
      s.waiting = [advertised]
      s.ready = true
      dispatch(s, 1 / 60, noop, noop, () => rand)
      assert.equal(s.passenger, advertised)
      assert.equal(s.target, advertised.destination)
      assert.equal(s.trip, advertised.meters)
      assert.match(s.target.name, /^(?:[A-Z0-9]+|SIPA [12]) - .+/)
      assert.ok(s.trip >= 400)
      choices.add(s.target)
    }
    assert.equal(choices.size, 2)
  }
})

test('students spawn as the cart travels without selecting a pickup', () => {
  const s = shift(() => 0.01)
  const other = shift(() => 0.95)
  assert.notDeepEqual(s.waiting, other.waiting)
  const initial = s.waiting
  s.ready = true
  s.point.x -= 100
  tick(s)
  assert.notDeepEqual(s.waiting, initial)
  assert.equal(new Set(s.waiting.map((o) => o.id)).size, s.waiting.length)
  assert.equal(s.target, null)
})
test('a missed class clears the request and destination', () => {
  const s = fresh()
  s.ready = true
  Object.assign(s.point, pickups[0])
  tick(s)
  assert.ok(s.requestTime > 0)
  assert.ok(s.request.text.length > 0)
  // A long cross-campus trip can outlast the initial game clock.
  s.time = s.deadline + 10
  tick(s, s.deadline + 0.1)
  assert.equal(s.late, 1)
  assert.equal(s.target, null)
  assert.equal(s.passenger, null)
  assert.equal(s.requestTime, 0)
  assert.equal(tick(s, s.time), true)
})

test('building drop-offs connect to the public approach on foot', () => {
  // Crossings, entrance walks and forecourts in the site models. A clear
  // ring alone cannot distinguish a front approach from a service yard.
  const approaches = {
    AHC1: [1448, 458],
    AHC2: [1471, 417],
    AHC3: [1415, 325],
    AHC4: [1319, 225],
    AHC5: [1395, 211],
    AS: [433, 933],
    ASTRO: [1312, 430],
    CASE: [1174, 230],
    CBC: [921, 420],
    CP: [1300, 317],
    CSC: [334.5, 830],
    DM: [1124, 657],
    EH: [1021, 880],
    GC: [1273, 688],
    GL: [1125, 510],
    INV1: [1632, 134],
    LC: [853, 584],
    LH: [1130, 844],
    MANGO: [840, 493],
    MARC: [1269, 800],
    OE: [1270, 324],
    PBST: [760, 916],
    PC: [1183, 695],
    PCA: [1024, 306],
    PH: [881, 892],
    PPFAM: [1277, 874],
    PVH: [792, 824],
    RB: [947, 422],
    RDB: [836, 506],
    SAAC: [331, 571],
    SASC: [1457, 662],
    SIPA1: [952, 585],
    SIPA2: [914, 590],
    TAM: [957, 944],
    UA: [1642, 419],
    UT: [1033, 728],
    VH: [1094, 341],
    WPAC: [1294, 914],
    ZEB: [850, 289],
  }
  // Some buildings sit inside the pedestrian core. Follow the entrance
  // walk around obstacles instead of putting the shuttle at the door.
  const via = { ASTRO: [1410, 457], GL: [1098, 506], RDB: [826, 472], SIPA2: [939, 596], WPAC: [1305.5, 911] }
  for (const stop of stops) {
    const { code } = stop
    if (garages.some((garage) => garage.name === code)) continue
    let { x, z } = stop
    let length = 0
    let y = 0
    const path = via[code] ? [via[code], approaches[code]] : [approaches[code]]
    for (const [u, v] of path) {
      const distance = Math.hypot(u - x, v - z)
      length += distance
      const steps = Math.ceil(distance / 0.25)
      for (let i = 1; i <= steps; i++) {
        y = map.floor(x + ((u - x) * i) / steps, z + ((v - z) * i) / steps, y)
        assert.notEqual(y, null, code)
      }
      x = u
      z = v
    }
    assert.ok(length > 0 && length <= 120, code)
  }
})

test('garage drop-offs sit outside an entrance that accepts inbound traffic', () => {
  for (const { name, gates } of garages) {
    const { x, z } = stops.find((stop) => stop.code === name)
    assert.ok(
      gates.some((gate) => {
        const dx = x - gate.x
        const dz = z - gate.z
        return gate.flow !== 'out' && dx * gate.dx + dz * gate.dz < 0 && Math.hypot(dx, dz) < 20
      }),
      name,
    )
  }
})

test('all drop-offs have a clear drive-through lane on the connected road network', () => {
  checkDropoffs(map)
})

test('Wertheim drop-offs land at the front crossing on the south campus loop', () => {
  const { x, z } = stops.find((stop) => stop.code === 'WPAC')
  // The Blue Garage survey places the south end of the SW 17th Street
  // crossing at (1305.9, 907.35). The old stop is now in the grass verge.
  assert.ok(Math.hypot(x - 1305.9, z - 907.35) < 3)
  assert.ok(!pickups.some((p) => p.x === 1335 && p.z === 1048))
  assert.equal(terrain(x, z - 2)[0], 'Road')
  for (let d = 1; d <= 4; d += 0.5) assert.equal(terrain(x, z + d)[0], 'Path')
})

test('all rings sit on paths or at road edges with room for the cart', () => {
  for (const p of [...stops, ...pickups]) {
    const { x, z } = p
    const surface = terrain(x, z)[0]
    assert.ok(
      surface === 'Path' ||
        (surface === 'Road' &&
          [
            [2, 0],
            [-2, 0],
            [0, 2],
            [0, -2],
          ].some(([u, v]) => terrain(x + u, z + v)[0] !== 'Road')),
    )
    for (let u = -6; u <= 6; u++)
      for (let v = -6; v <= 6; v++) {
        if (u * u + v * v > 36) continue
        assert.notEqual(map.floor(x + u, z + v), null, JSON.stringify(p))
        assert.equal(nearby(x + u, z + v, false, 2.35), null)
      }
  }
})

test('pavement, footpaths and grass have distinct speed limits', () => {
  const [road, path, grass] = [
    [1464, 520],
    [1468, 650],
    [1178, 282],
  ].map(([x, z]) => terrain(x, z))
  assert.deepEqual([road[0], path[0], grass[0]], ['Road', 'Path', 'Grass'])
  // Grass and paths are slower than the road, but only a little.
  assert.ok(road[1] > path[1] && path[1] > grass[1] && grass[1] >= 0.8 * road[1])
  assert.ok(road[1] > path[1] && path[1] > grass[1])
})

test('a blocked cart can turn, then back away from a solid obstacle', () => {
  const s = fresh()
  s.point.angle = 0
  s.speed = 25
  let hits = 0
  const wall = { floor: (x, z) => (z > 521.8 ? null : 0) }
  driveCart(s, 1 / 60, 0, false, true, wall, () => hits++)
  assert.equal(hits, 1)
  assert.equal(s.point.z, 520)
  for (let i = 0; i < 30; i++) driveCart(s, 1 / 60, 0, true, false, wall, assert.fail)
  assert.ok(s.point.z < 519)
})

test('every building has a matching local recording for each bubble', () => {
  const codes =
    'WPAC AHC1 AHC2 AHC3 AHC4 AHC5 AS ASTRO CASE CBC CP CSC DM GC GL INV1 LC MANGO MARC OE PC PCA PBST PPFAM RB RDB SAAC SASC SIPA1 SIPA2 VH ZEB EH LH PH PVH TAM UA PG1 PG2 PG3 PG4 PG5 PG6 UT'
  assert.deepEqual(stops.map((t) => t.code).sort(), codes.split(' ').sort())
  assert.equal(new Set(stops.map((o) => o.code)).size, stops.length)
  for (const target of stops) {
    assert.ok(target.lines.length)
    for (const [i, line] of target.lines.entries()) {
      const value = (i + 0.5) / target.lines.length
      const { file, text } = rideRequest(target, () => value)
      assert.equal(text, line)
      assert.ok(text.length > 0)
      assert.equal(file, target.code + '-' + i + '.mp3')
      assert.equal(file.split('-')[0], target.name.split(' - ')[0].replace(' ', ''))
      assert.ok(statSync(new URL('../public/voices/' + file, import.meta.url)).size > 1000)
    }
  }
})

test('color, distance and time match the route before pickup and through delivery', () => {
  const s = shift(() => 0)
  assert.equal(new Set(s.waiting.slice(0, 3).map((o) => o.tier)).size, 3)
  for (const o of s.waiting) {
    assert.equal(
      o.tier,
      tiers.findLast((t) => o.meters >= t.min),
    )
    assert.equal(o.meters, Math.floor(Math.hypot(o.x - o.destination.x, o.z - o.destination.z)))
  }
})
test('the clock is uncapped, pays every promised bonus and only ends at zero', () => {
  const s = fresh()
  s.ready = true
  s.time = 110
  for (let n = 0; n < 30; n++) {
    const ride = s.waiting[n % s.waiting.length]
    Object.assign(s.point, { x: ride.x, z: ride.z })
    assert.ok(!tick(s, 1))
    assert.equal(s.target, ride.destination)
    const time = s.time
    Object.assign(s.point, s.target)
    assert.ok(!tick(s, 1))
    assert.equal(s.time, time - 1 + ride.tier.bonus)
    assert.equal(s.target, null)
    assert.ok(s.waiting.length > 1)
  }
  assert.equal(s.rides, 30)
  assert.ok(s.time > 600)
  assert.equal(tick(s, s.time), true)
})

test('waiting students stay spaced out during exploration and after delivery', () => {
  const range = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
  for (const value of [0, 0.35, 0.75, 0.999]) {
    const s = { ...shift(() => value), speed: 0, score: 0, ready: true }
    const check = () => {
      assert.ok(s.waiting.length >= 3)
      for (const [i, a] of s.waiting.entries())
        for (const b of s.waiting.slice(i + 1)) assert.ok(range(a, b) >= 85)
    }
    check()
    assert.ok(s.waiting.every((p) => range(p, s.point) >= 48))
    s.point.x -= 100
    tick(s)
    check()
    const { x, z } = s.waiting[0]
    Object.assign(s.point, { x, z })
    tick(s)
    assert.ok(s.passenger)
    Object.assign(s.point, { x: s.target.x, z: s.target.z })
    tick(s)
    assert.equal(s.rides, 1)
    check()
    assert.ok(s.waiting.every((p) => range(p, s.point) >= 60))
  }
})

test('each pickup favors a new building even when a familiar one would add a bonus color', () => {
  for (const p of pickups) {
    const eligible = stops.filter((d) => Math.hypot(p.x - d.x, p.z - d.z) >= tiers[0].min)
    for (const unseen of eligible) {
      const history = { remaining: new Set([unseen]), recent: [] }
      const other = offer(p, () => 0, history)
      assert.equal(offer(p, () => 0.99, history, [other]).destination, unseen)
    }
  }
})

test('nearby riders rotate through campus without repeating the last twelve trips', () => {
  let seed = 13
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32
  const history = rotation()
  const s = { ...shift(random, history), ready: true, score: 0 }
  const visited = []
  for (let i = 0; i < stops.length * 3; i++) {
    const range = (p) => Math.hypot(p.x - s.point.x, p.z - s.point.z)
    const rider = s.waiting.toSorted((a, b) => range(a) - range(b))[0]
    for (const o of s.waiting) assert.ok(!visited.slice(-12).includes(o.destination))
    for (const point of [rider, rider.destination]) {
      Object.assign(s.point, { x: point.x, z: point.z })
      dispatch(s, 1 / 60, noop, noop, random)
    }
    assert.equal(s.rides, i + 1)
    visited.push(rider.destination)
    assert.equal(history.recent.at(-1), rider.destination)
    assert.ok(history.recent.length <= 12)
  }
  assert.equal(new Set(visited).size, stops.length)
  assert.equal(new Set(visited.slice(0, 40)).size, 40)
  const retry = shift(random, history)
  for (const o of retry.waiting) assert.ok(!history.recent.includes(o.destination))
})

test('every campus destination accepts a delivery and has another rider within sight', () => {
  for (const destination of stops) {
    const s = { ...shift(() => 0.36), ready: true, score: 0 }
    const pickup = pickups.find((p) => Math.hypot(p.x - destination.x, p.z - destination.z) >= 400)
    s.requests.remaining = new Set([destination])
    const rider = offer(pickup, () => 0.3, s.requests)
    assert.equal(rider.destination, destination)
    assert.equal(s.requests.remaining.size, 1)
    s.waiting = [rider]
    Object.assign(s.point, { x: pickup.x, z: pickup.z })
    tick(s)
    assert.equal(s.target, destination)
    assert.ok(destination.lines.includes(s.request.text))
    assert.equal(s.requests.remaining.size, stops.length)
    Object.assign(s.point, { x: destination.x, z: destination.z })
    tick(s)
    assert.equal(s.rides, 1)
    assert.ok(
      s.waiting.some((p) => Math.hypot(p.x - destination.x, p.z - destination.z) < 190),
      destination.name,
    )
  }
})

test('different random draws can reach every eligible first destination without list-order bias', () => {
  const pickup = pickups[0]
  const eligible = stops.filter((d) => Math.hypot(pickup.x - d.x, pickup.z - d.z) >= tiers[0].min)
  const draws = eligible.map((_, i) => offer(pickup, () => (i + 0.5) / eligible.length).destination)
  assert.deepEqual(new Set(draws), new Set(eligible))
})

test('every requested destination comes up across different random ride sequences', () => {
  const openings = new Set()
  for (let seed = 1; seed <= 12; seed++) {
    let state = seed * 35713
    const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 2 ** 32
    const s = { ...shift(random), ready: true, score: 0 }
    const visited = new Set()
    for (let i = 0; i < stops.length * 2 && visited.size < stops.length; i++) {
      const range = (p) => Math.hypot(p.x - s.point.x, p.z - s.point.z)
      const rider = s.waiting.reduce((a, b) => (range(a) < range(b) ? a : b))
      if (i === 0) openings.add(rider.destination.code)
      assert.ok(!s.requests.recent.includes(rider.destination))
      for (const { x, z } of [rider, rider.destination]) {
        Object.assign(s.point, { x, z })
        dispatch(s, 1 / 60, noop, noop, random)
      }
      assert.equal(s.rides, i + 1)
      visited.add(rider.destination)
    }
    assert.equal(visited.size, stops.length)
  }
  assert.ok(openings.size >= 6)
})
