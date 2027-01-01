import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { relief } from '@fiu/virtual-campus/navigation'
import { looseObjects } from '../src/props.js'
import { driveCart } from '../src/shuttle.js'

// An open road south of the start. A building begins at `wall`.
const X = 1464,
  Z = 520,
  ground = relief(X, Z + 14)
async function street(add, wall = Infinity) {
  const scene = new T.Scene()
  add(scene)
  const inside = (z) => z > wall
  const base = {
    floor: (x, z) => (inside(z) ? null : 0),
    cameraDistance: ({ z }) => (inside(z - 0.25) ? 0 : 0.26),
  }
  const hits = []
  const loose = await looseObjects(scene, base, (item) => hits.push(item))
  const s = { point: { x: X, z: Z, y: 0, angle: 0 }, turn: 0, speed: 20 }
  const push = () => true
  push.loose = (item) => loose.knock(item, s)
  let stops = 0,
    high = 0
  for (let i = 0; i < 90; i++) {
    driveCart(s, 1 / 60, 0, false, true, loose, () => stops++, push)
    loose.step(s, 1 / 60)
    high = Math.max(high, hits[0]?.body.y ?? 0)
  }
  return { scene, loose, hits, stops, s, high }
}
function post(scene, height, wide = 0.2, count = 1) {
  const mesh = new T.InstancedMesh(new T.BoxGeometry(wide, height, 0.2), new T.MeshBasicMaterial(), count)
  for (let i = 0; i < count; i++)
    mesh.setMatrixAt(i, new T.Matrix4().makeTranslation(X + 20 * i, ground + height / 2, Z + 14))
  scene.add(mesh)
  return mesh
}
const level = (mesh, i = 0) => mesh.instanceMatrix.array[16 * i + 13]

test('the shuttle throws a lamp post into the air and drives on', async () => {
  let mesh
  const { hits, stops, s, loose, scene, high } = await street((scene) => (mesh = post(scene, 6, 0.2, 2)))
  assert.equal(hits.length, 1)
  assert.equal(stops, 0)
  assert.ok(s.point.z > Z + 30 && s.speed > 20)
  // The original is below the ground. The other copy did not move.
  assert.ok(level(mesh) < -900 && Math.abs(level(mesh, 1) - ground - 3) < 0.01)
  // The middle of the post goes far above the roof of the shuttle. It turns
  // backward, and then it lies on the ground.
  assert.ok(high > 7 && hits[0].body.lean < -1)
  for (let i = 0; i < 300; i++) loose.step(s, 1 / 60)
  const { body } = hits[0]
  assert.ok(body.still && body.y < 0.2)
  assert.equal(scene.children.length, 2)
  loose.reset()
  assert.ok(Math.abs(level(mesh) - ground - 3) < 0.01)
  assert.equal(scene.children.length, 1)
})
test('a bench flies as one object, and a curb does not move', async () => {
  const bench = await street((scene) => {
    post(scene, 0.9, 1.8)
    const back = post(scene, 1.1, 1.8)
    back.position.z = 0.2
  })
  assert.equal(bench.hits.length, 1)
  assert.equal(bench.hits[0].parts.length, 2)
  assert.equal(bench.stops, 0)
  const curb = await street((scene) => post(scene, 0.25, 4))
  assert.equal(curb.hits.length + curb.stops, 0)
})
test('buildings and long, tall walls are solid', async () => {
  const building = await street(() => {}, Z + 14)
  assert.ok(building.stops > 0 && building.s.point.z < Z + 14)
  const wall = await street((scene) => post(scene, 3, 12))
  assert.ok(wall.stops > 0 && wall.hits.length === 0)
})
test('a pillar at the front of a building stays, but it does not stop the shuttle', async () => {
  let mesh
  const { hits, s } = await street((scene) => (mesh = post(scene, 5)), Z + 14.4)
  assert.equal(hits.length, 0)
  assert.ok(level(mesh) > 0 && s.point.z > Z + 5)
})
