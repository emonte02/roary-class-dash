import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { relief } from '@fiu/virtual-campus/navigation'
import { fadeTrees, sightMap } from '../src/view.js'

const X = 1464,
  Z = 520
function block(scene, wide, high, deep, y, z, material = new T.MeshLambertMaterial()) {
  const mesh = new T.Mesh(new T.BoxGeometry(wide, high, deep), material)
  mesh.position.set(X, relief(X, Z) + y, z)
  scene.add(mesh)
  return mesh
}
test('the camera keeps its place on an open road', async () => {
  const sight = await sightMap(new T.Scene())
  assert.deepEqual(sight.place(X, Z, 0, 9, 3.4), { back: 9, height: 3.4 })
})
test('the camera goes below a roof, and comes closer only at a wall', async () => {
  const scene = new T.Scene()
  block(scene, 8, 0.3, 30, 3.2, Z - 5)
  const below = (await sightMap(scene)).place(X, Z, 0, 9, 3.4)
  assert.equal(below.back, 9)
  assert.ok(below.height > 1.8 && below.height < 3)
  block(scene, 8, 5, 0.3, 2.5, Z - 6)
  const wall = (await sightMap(scene)).place(X, Z, 0, 9, 3.4)
  assert.ok(wall.back < 6 && wall.back > 3)
})
test('glass, posts and trees do not move the camera', async () => {
  const scene = new T.Scene()
  block(scene, 8, 5, 0.1, 2.5, Z - 4, new T.MeshLambertMaterial({ transparent: true }))
  block(scene, 0.2, 6, 0.2, 3, Z - 5)
  block(scene, 1, 6, 1, 3, Z - 6).userData.trunk = 0.5
  assert.equal((await sightMap(scene)).place(X, Z, 0, 9, 3.4).back, 9)
})
test('the fade changes trees only', () => {
  const scene = new T.Scene()
  const tree = block(scene, 1, 6, 1, 3, Z),
    wall = block(scene, 1, 6, 1, 3, Z)
  tree.name = 'Shade tree 1'
  const before = wall.material.onBeforeCompile
  fadeTrees(scene)
  assert.equal(wall.material.onBeforeCompile, before)
  assert.match(tree.material.customProgramCacheKey(), /look-through/)
})
