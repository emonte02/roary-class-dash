import * as T from 'three'
import { createCampus } from '@fiu/virtual-campus'
import { relief } from '@fiu/virtual-campus/navigation'
import { stops, pickups, ringRadius } from '../src/shuttle.js'
import { checkDropoffs, checkRing } from './dropoffs.js'

// A covered walk can be open at ground level. Check the space above the
// entire ring against the placed meshes, including individual bridge spans.
function checkCover(scene) {
  const volumes = stops.map(({ code, x, z }) => {
    const y = relief(x, z)
    const box = new T.Box3(
      new T.Vector3(x - ringRadius, y + 1.9, z - ringRadius),
      new T.Vector3(x + ringRadius, y + 25, z + ringRadius),
    )
    return { code, box }
  })
  const matrix = new T.Matrix4()
  const bounds = new T.Box3()
  const triangle = new T.Triangle()
  scene.updateMatrixWorld(true)
  scene.traverse((mesh) => {
    if (!mesh.isMesh || mesh.userData.ground || mesh.userData.billboard || mesh.userData.distant) return
    const geometry = mesh.geometry
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i++) {
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(i, matrix)
        matrix.premultiply(mesh.matrixWorld)
      } else matrix.copy(mesh.matrixWorld)
      bounds.copy(geometry.boundingBox).applyMatrix4(matrix)
      // Exclude thin details such as light poles at the curb.
      if (bounds.max.x - bounds.min.x < 1.5 || bounds.max.z - bounds.min.z < 1.5) continue
      for (const { code, box } of volumes) {
        if (!box.intersectsBox(bounds)) continue
        const {
          index,
          attributes: { position },
        } = geometry
        const vertex = (v, j) =>
          v.fromBufferAttribute(position, index ? index.getX(j) : j).applyMatrix4(matrix)
        for (let j = 0; j < (index || position).count; j += 3) {
          vertex(triangle.a, j)
          vertex(triangle.b, j + 1)
          vertex(triangle.c, j + 2)
          if (box.intersectsTriangle(triangle)) throw Error(code + ' has a structure over its drop-off ring')
        }
      }
    }
  })
}

export function check() {
  const scene = new T.Scene()
  const renderer = new T.WebGLRenderer()
  const { walk } = createCampus({ scene, camera: new T.PerspectiveCamera(), renderer, parkedVehicles: true })
  checkDropoffs(walk)
  checkCover(scene)
  for (const pickup of pickups) checkRing(walk, pickup, 'Pickup ' + pickup.id)
  renderer.dispose()
  return stops.length
}
