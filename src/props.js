import { garageAt, relief } from '@fiu/virtual-campus/navigation'
import * as T from 'three'
import { advance, launch } from './shuttle-impact.js'
import { breathe } from './prepare.js'

// Only buildings, garages, water and long, tall walls stop the shuttle. It
// throws or topples each loose object: trees, lamps, signs, benches, bins,
// posts and the pieces of a fence. It rolls over curbs, steps, hedges and low
// walls.
//
// The campus draws most objects as copies of a few shapes. A loose object is
// the group of copies that touch each other. To hide a copy, move it below the
// ground: its place in the plan then still identifies it.
const BELOW = 1000,
  CELL = 2,
  // Only a wall that is longer and higher than this stops the shuttle, in metres.
  LARGE = 6,
  HIGH = 2.2,
  // The shuttle rolls over an object that is lower than this.
  LOW = 0.35,
  // A knocked object stands again when the shuttle is this far away.
  AWAY = 130,
  BUMPER = 0.4
const cell = (v) => Math.floor(v / CELL)
const key = (i, j) => (i + 500) * 10000 + j + 500
const grows = (name) => /^(Royal palm|Shade tree)/.test(name)
const root = (x, z) => Math.round(x * 20) * 1e6 + Math.round(z * 20)

function inside(ring, x, z) {
  let odd = false
  let [a, b] = ring.at(-1)
  for (const [c, d] of ring) {
    if (b > z !== d > z && x < a + ((c - a) * (z - b)) / (d - b)) odd = !odd
    a = c
    b = d
  }
  return odd
}

// `base` is the walking map without the drawn objects. Call this before the
// campus frees its shapes.
export async function looseObjects(scene, base, hit) {
  const parts = [],
    trees = [],
    cells = new Map(),
    copies = new Map(),
    lakes = []
  const box = new T.Box3(),
    matrix = new T.Matrix4()

  // Only a building has no upper end in the walking map.
  const building = (x, z) => base.cameraDistance({ x, z: z + 0.25, y: 50 }, 0, 0.26, 1.3) === 0
  function place(list, x0, z0, x1, z1, item) {
    for (let i = cell(x0); i <= cell(x1); i++)
      for (let j = cell(z0); j <= cell(z1); j++) {
        const id = key(i, j)
        if (!cells.has(id)) cells.set(id, { parts: [], low: [], trees: [], walls: [] })
        cells.get(id)[list].push(item)
      }
  }
  function addPart(obj, i, shape) {
    box.copy(shape).applyMatrix4(matrix)
    const { min, max } = box
    const x = (min.x + max.x) / 2,
      z = (min.z + max.z) / 2,
      wide = Math.max(max.x - min.x, max.z - min.z)
    const ground = relief(x, z)
    // Paving and paint are flat. Nothing on the street is higher than 14 m.
    if (max.y - ground < 0.15 || min.y - ground > 14 || max.y - ground > 16) return
    if (wide > 60 || building(x, z)) return
    const e = matrix.elements,
      upright = Math.abs(e[1]) + Math.abs(e[9]) + Math.abs(e[4]) + Math.abs(e[6]) < 0.02
    const part = {
      obj,
      i,
      x,
      z,
      wide,
      low: min.y,
      top: max.y,
      box: [min.x, min.z, max.x, max.z],
      // The half sizes along the two sides of the object.
      sides: upright
        ? [
            (Math.hypot(e[0], e[2]) * (shape.max.x - shape.min.x)) / 2,
            (Math.hypot(e[8], e[10]) * (shape.max.z - shape.min.z)) / 2,
          ]
        : [(max.x - min.x) / 2, (max.z - min.z) / 2],
      angle: upright ? Math.atan2(e[8], e[10]) : 0,
      // The walking map stops a person at these shapes only.
      firm: /^(Box|Cylinder)Geometry$/.test(obj.geometry.type),
      group: null,
    }
    parts.push(part)
    place('parts', ...part.box, part)
    // The shuttle cannot reach a part that is high above the ground.
    if (min.y - ground < 3.3) place('low', ...part.box, part)
  }
  function addCopy(obj, i) {
    const a = obj.instanceMatrix.array,
      id = root(a[16 * i + 12], a[16 * i + 14])
    if (!copies.has(id)) copies.set(id, [])
    copies.get(id).push({ obj, i })
  }
  const meshes = []
  scene.updateMatrixWorld()
  scene.traverseVisible((o) => {
    const { shore, moves, ground, distant, lodRange } = o.userData
    if (shore) lakes.push(shore)
    if (o.isMesh && !o.isBatchedMesh && !moves && !ground && !distant && !lodRange) meshes.push(o)
  })
  let rested = performance.now()
  for (const obj of meshes) {
    if (performance.now() - rested > 40) {
      await breathe()
      rested = performance.now()
    }
    const { geometry, userData } = obj
    if (grows(obj.name) || obj.name.startsWith('D23')) continue
    // Tall walls and fences that the campus draws as thin panels.
    for (const [x, z, length, angle, low, top, depth = 0.072] of userData.barriers ?? []) {
      if (top < HIGH || low > 1 || length < LARGE) continue
      const r = length / 2 + depth
      place('walls', x - r, z - r, x + r, z + r, { x, z, sides: [length / 2, depth / 2], angle, top })
    }
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    const shape = geometry.boundingBox
    if (!obj.isInstancedMesh) {
      matrix.copy(obj.matrixWorld)
      box.copy(shape).applyMatrix4(matrix)
      if (Math.max(box.max.x - box.min.x, box.max.z - box.min.z) <= LARGE) addPart(obj, -1, shape)
      continue
    }
    const { trunk } = userData
    const plant = trunk || userData.reach
    for (let i = 0; i < obj.count; i++) {
      if (plant) addCopy(obj, i)
      obj.getMatrixAt(i, matrix)
      const e = matrix.elements
      if (trunk) {
        const r = Array.isArray(trunk) ? trunk[geometry.attributes.useOther.getX(i)] : trunk
        const tree = { x: e[12], z: e[14], r, height: Math.abs(e[5]), tree: true, body: null }
        if (tree.height < 0.3) continue
        trees.push(tree)
        place('trees', tree.x - r, tree.z - r, tree.x + r, tree.z + r, tree)
      } else if (!plant) addPart(obj, i, (matrix.premultiply(obj.matrixWorld), shape))
    }
  }

  function touches({ x, z, sides: [a, b], angle }, u, v, pad) {
    const c = Math.cos(angle),
      s = Math.sin(angle),
      dx = u - x,
      dz = v - z
    return Math.abs(dx * c - dz * s) < a + pad && Math.abs(dx * s + dz * c) < b + pad
  }
  const near = (x, z) => cells.get(key(cell(x), cell(z)))

  // Find all parts that touch this one, at the first contact. A large part is
  // not a member. Each part of a long row, such as a fence, is its own group.
  function groupOf(first) {
    if (first.group) return first.group
    const list = [first],
      seen = new Set(list),
      size = [...first.box],
      gap = 0.03
    let row = false,
      carries = false
    for (let n = 0; n < list.length && !row; n++) {
      const { box: a, low, top } = list[n]
      for (let i = cell(a[0] - gap); i <= cell(a[2] + gap); i++)
        for (let j = cell(a[1] - gap); j <= cell(a[3] + gap); j++)
          for (const other of cells.get(key(i, j))?.parts ?? []) {
            const b = other.box
            if (other.group || seen.has(other)) continue
            if (a[0] > b[2] + gap || a[2] < b[0] - gap || a[1] > b[3] + gap || a[3] < b[1] - gap) continue
            if (low > other.top + gap || top < other.low - gap) continue
            if (other.wide > LARGE) {
              carries ||= other.low - relief(other.x, other.z) > HIGH
              continue
            }
            seen.add(other)
            list.push(other)
            for (const k of [0, 1]) size[k] = Math.min(size[k], b[k])
            for (const k of [2, 3]) size[k] = Math.max(size[k], b[k])
          }
      row = list.length > 200 || size[2] - size[0] > 9 || size[3] - size[1] > 9
    }
    if (row) for (const p of list) join([p], p.box, carries)
    else join(list, size, carries)
    return first.group
  }
  // Is a building or a garage near this box? Keep the answer for each square.
  const walled = new Map()
  function atBuilding(x0, z0, x1, z1, reach) {
    for (let i = Math.floor(x0 - reach); i <= x1 + reach; i++)
      for (let j = Math.floor(z0 - reach); j <= z1 + reach; j++) {
        const id = i * 10000 + j
        if (!walled.has(id)) walled.set(id, !!garageAt(i + 0.5, j + 0.5) || building(i + 0.5, j + 0.5))
        if (walled.get(id)) return true
      }
    return false
  }
  function join(list, [x0, z0, x1, z1], carries) {
    const x = (x0 + x1) / 2,
      z = (z0 + z1) / 2,
      low = Math.min(...list.map((p) => p.low)),
      top = Math.max(...list.map((p) => p.top)),
      thick = Math.min(...(list.length > 1 ? [x1 - x0, z1 - z0] : list[0].sides.map((v) => 2 * v)))
    const rise = top - relief(x, z)
    // One wide, low part is a step or a planter.
    const step = list.length === 1 && thick > 0.6 && list[0].wide > 1.5 && rise < 1.3
    // A pillar or a letter at the front of a building stays in its place.
    const stays = rise < LOW || step || (rise > HIGH && atBuilding(x0, z0, x1, z1, carries ? 4 : 0.8))
    const group = { parts: list, stays, x, z, height: top - low, thick, body: null }
    for (const p of list) p.group = group
  }

  // The campus copies the visible part of a list into a second one for the
  // graphics chip, and keeps it while the view has the same cells. Correct
  // this second list too.
  const sources = new Map(),
    late = new Map()
  function shift({ obj, i }, hidden) {
    if (i < 0) {
      obj.matrixWorld.elements[13] += hidden ? -BELOW : BELOW
      return
    }
    const attr = obj.instanceMatrix
    if (!sources.has(obj)) sources.set(obj, attr.array)
    const list = sources.get(obj),
      at = 16 * i
    const was = list.slice(at, at + 16)
    list[at + 13] += hidden ? -BELOW : BELOW
    if (!late.has(obj)) late.set(obj, [])
    late.get(obj).push({ was, now: list[at + 13] })
    attr.needsUpdate = true
  }
  function correctCopies() {
    for (const [obj, list] of late) {
      const attr = obj.instanceMatrix,
        { array } = attr
      if (array === sources.get(obj)) continue
      for (const { was, now } of list)
        for (let at = 0; at < 16 * obj.count; at += 16) {
          if (array[at + 12] !== was[12] || array[at + 14] !== was[14]) continue
          if (Math.abs(array[at + 13] - was[13]) > 0.01 || array[at] !== was[0] || array[at + 5] !== was[5])
            continue
          array[at + 13] = now
        }
      attr.needsUpdate = true
      late.delete(obj)
    }
  }
  const { onBeforeRender } = scene
  scene.onBeforeRender = function (...args) {
    onBeforeRender.apply(this, args)
    if (late.size) correctCopies()
  }

  // The near trees come from lists that the campus writes again and again.
  const lists = scene.children.filter((o) => o.isInstancedMesh && grows(o.name)),
    versions = new Map(),
    felled = new Set()
  function hideTrees() {
    if (!felled.size) return
    for (const obj of lists) {
      const attr = obj.instanceMatrix
      if (versions.get(obj) === attr.version) continue
      const { array } = attr
      for (let at = 0; at < 16 * obj.count; at += 16)
        if (array[at + 13] > -BELOW / 2 && felled.has(root(array[at + 12], array[at + 14])))
          array[at + 13] -= BELOW
      attr.needsUpdate = true
      versions.set(obj, attr.version)
    }
  }

  // Draw one copy of a shape with its own transform. The shapes stay shared,
  // because the campus has only one copy of them on the graphics chip.
  function lift({ obj, i }) {
    let copy
    if (i < 0) {
      copy = new T.Mesh(obj.geometry, obj.material)
      copy.matrix.copy(obj.matrixWorld)
      copy.matrixAutoUpdate = false
    } else {
      let { geometry } = obj
      const own = Object.entries(geometry.attributes).filter(([, a]) => a.isInstancedBufferAttribute)
      if (own.length) {
        geometry = new T.BufferGeometry()
        geometry.setIndex(obj.geometry.index)
        for (const [name, a] of Object.entries(obj.geometry.attributes)) geometry.setAttribute(name, a)
        for (const [name, a] of own) {
          const n = a.itemSize
          geometry.setAttribute(
            name,
            new T.InstancedBufferAttribute(a.array.slice(i * n, (i + 1) * n), n, a.normalized),
          )
        }
        geometry.boundingSphere = obj.geometry.boundingSphere
        geometry.boundingBox = obj.geometry.boundingBox
      }
      copy = new T.InstancedMesh(geometry, obj.material, 1)
      obj.getMatrixAt(i, matrix)
      copy.setMatrixAt(0, matrix.premultiply(obj.matrixWorld))
      if (obj.instanceColor)
        copy.instanceColor = new T.InstancedBufferAttribute(
          obj.instanceColor.array.slice(3 * i, 3 * i + 3),
          3,
        )
    }
    copy.castShadow = obj.castShadow
    copy.receiveShadow = obj.receiveShadow
    copy.customDepthMaterial = obj.customDepthMaterial
    copy.frustumCulled = false
    return copy
  }

  const moving = [],
    back = new T.Matrix4(),
    turn = new T.Matrix4(),
    axis = new T.Vector3()
  function knock(item, s) {
    if (item.body) return
    const { x, z } = item,
      id = root(x, z)
    let pieces
    if (item.tree) {
      pieces = (copies.get(id) ?? []).slice()
      const live = []
      for (const obj of lists)
        for (let i = 0; i < obj.count; i++)
          if (
            obj.visible &&
            root(obj.instanceMatrix.array[16 * i + 12], obj.instanceMatrix.array[16 * i + 14]) === id
          )
            live.push({ obj, i })
      item.pieces = pieces
      item.holder = holderOf([...pieces.filter(({ obj }) => obj.userData.billboard), ...live])
      felled.add(id)
      versions.clear()
    } else {
      item.pieces = item.parts
      item.holder = holderOf(item.parts)
    }
    for (const piece of item.pieces) shift(piece, true)
    const p = s.point,
      dx = x - p.x,
      dz = z - p.z,
      speed = Math.abs(s.speed)
    const side = dx * Math.cos(p.angle) - dz * Math.sin(p.angle)
    const heading = p.angle + (s.speed < 0 ? Math.PI : 0)
    if (item.tree || item.height > HIGH) {
      // A tall object falls away from the shuttle, and slides a little.
      item.body = {
        x,
        z,
        age: 0,
        tall: true,
        heading: heading + Math.max(-0.7, Math.min(0.7, side * 0.35)),
        lean: 0,
        spin: 0.7 + speed * 0.045,
        slide: speed * 0.3,
      }
      if (!(s.impactDelay > 0)) {
        s.speed *= 0.95
        s.impactDelay = 0.12
      }
    } else item.body = launch(s, { x, z, angle: 0 }, { side: side || 0.1, direct: 0.5 }, true)
    item.ground = relief(x, z)
    moving.push(item)
    pose(item)
    hit(item)
  }
  function holderOf(pieces) {
    const holder = new T.Group()
    holder.matrixAutoUpdate = false
    for (const piece of pieces) holder.add(lift(piece))
    scene.add(holder)
    return holder
  }
  function pose({ holder, body, x, z, ground, thick = 0 }) {
    const { matrix: m } = holder
    back.makeTranslation(-x, -ground, -z)
    if (body.tall) {
      axis.set(Math.cos(body.heading), 0, -Math.sin(body.heading))
      turn.makeRotationAxis(axis, body.lean)
      m.makeTranslation(body.x, relief(body.x, body.z), body.z)
    } else {
      const roll = body.tilt * Math.min(body.age, 0.87)
      turn.makeRotationFromEuler(new T.Euler(0, body.angle, roll, 'YXZ'))
      m.makeTranslation(
        body.x,
        relief(body.x, body.z) + body.y + (Math.abs(Math.sin(roll)) * thick) / 2,
        body.z,
      )
    }
    m.multiply(turn).multiply(back)
    holder.matrixWorldNeedsUpdate = true
  }
  function stand(item) {
    scene.remove(item.holder)
    for (const o of item.holder.children) if (o.isInstancedMesh) o.dispose()
    for (const piece of item.pieces) shift(piece, false)
    if (item.tree) felled.delete(root(item.x, item.z))
    versions.clear()
    item.body = item.holder = item.pieces = null
  }
  function step(s, dt) {
    for (let n = moving.length - 1; n >= 0; n--) {
      const item = moving[n],
        { body } = item
      if (body.age > 2 && Math.hypot(item.x - s.point.x, item.z - s.point.z) > AWAY) {
        stand(item)
        moving.splice(n, 1)
        continue
      }
      if (body.age > 3) continue
      if (body.tall) {
        body.age += dt
        const flat = 1.5
        if (body.lean < flat) {
          body.spin += 6 * Math.sin(body.lean + 0.1) * dt
          body.lean = Math.min(flat, body.lean + body.spin * dt)
        }
        body.slide *= Math.exp(-2.6 * dt)
        body.x += Math.sin(body.heading) * body.slide * dt
        body.z += Math.cos(body.heading) * body.slide * dt
      } else advance(body, dt)
      pose(item)
    }
  }
  function reset() {
    for (const item of moving) stand(item)
    moving.length = 0
  }

  const passCars = () => true
  // The levels at which a person can stand, for each square of 20 cm. A shuttle
  // that looks for a way out asks for the same places many times.
  const known = new Map()
  function levels(x, z) {
    const id = Math.round(x * 5) * 1e5 + Math.round(z * 5)
    let list = known.get(id)
    if (list) return list
    list = []
    for (let up = 0; up <= 1.2; up += 0.2) {
      const level = base.floor(x, z, up, undefined, passCars)
      if (level !== null && !list.includes(level)) list.push(level)
    }
    if (known.size > 20000) known.clear()
    known.set(id, list)
    return list
  }
  // The level of the floor for the shuttle, or null for a solid object. With
  // `push`, the shuttle knocks the loose objects at this place.
  function floor(x, z, previous = 0, car, push) {
    let y = base.floor(x, z, previous, car, push)
    if (garageAt(x, z)) return y
    if (y === null) {
      if (building(x, z) || lakes.some((ring) => inside(ring, x, z))) return null
      // Roll over a curb, a hedge, a low wall or some steps.
      y = levels(x, z).find((level) => Math.abs(level - previous) <= 1.3) ?? 0
    }
    const here = near(x, z)
    if (!here) return y
    const ground = relief(x, z),
      feet = ground + y
    for (const wall of here.walls) if (wall.top > y + HIGH && touches(wall, x, z, BUMPER)) return null
    for (const part of here.low) {
      if (part.group?.body || part.low > feet + 2 || part.top < feet + 0.15 || !touches(part, x, z, BUMPER))
        continue
      if (part.wide > LARGE) {
        if (part.firm && part.top - ground > HIGH) return null
      } else if (push?.loose) {
        const group = groupOf(part)
        if (!group.stays) push.loose(group)
      }
    }
    for (const tree of here.trees)
      if (push?.loose && !tree.body && Math.hypot(tree.x - x, tree.z - z) < tree.r + BUMPER) push.loose(tree)
    return y
  }
  return { floor, knock, step, reset, hideTrees, parts, trees, groupOf, building }
}
