import { garageAt, relief } from '@fiu/virtual-campus/navigation'
import * as T from 'three'
import { breathe } from './prepare.js'

// Keep the shuttle in view. The camera goes lower or closer when a building is
// in the line of sight. Trees in the line of sight become transparent.
//
// The line of sight needs the walls and ceilings as a coarse grid. Each byte is
// one square of the ground. Each bit is one layer above it.
const CELL = 0.5,
  LAYER = 0.8,
  WIDE = 3600,
  DEEP = 2600
const plant = ({ name, userData: u }) => /^(Royal palm|Shade tree)/.test(name) || u.trunk || u.reach

// Call this before the campus frees its shapes.
export async function sightMap(scene) {
  const grid = new Uint8Array(WIDE * DEEP)
  function mark(x, y, z) {
    const layer = Math.floor((y - relief(x, z)) / LAYER) - 1
    const i = Math.floor(x / CELL),
      j = Math.floor(z / CELL)
    if (layer >= 0 && layer < 8 && i >= 0 && j >= 0 && i < WIDE && j < DEEP) grid[j * WIDE + i] |= 1 << layer
  }
  const step = 0.4,
    top = 8 * LAYER + LAYER
  // An upright box needs one pass over its floor.
  function upright({ elements: e }, { min, max }) {
    const long = (max.x - min.x) * Math.hypot(e[0], e[2]),
      deep = (max.z - min.z) * Math.hypot(e[8], e[10])
    const n = Math.ceil(long / step),
      m = Math.ceil(deep / step)
    const low = e[13] + Math.min(min.y * e[5], max.y * e[5]),
      high = e[13] + Math.max(min.y * e[5], max.y * e[5])
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= m; j++) {
        const u = min.x + ((max.x - min.x) * i) / n,
          v = min.z + ((max.z - min.z) * j) / m
        const x = e[12] + e[0] * u + e[8] * v,
          z = e[14] + e[2] * u + e[10] * v
        if (garageAt(x, z)) continue
        for (let y = low; y < high; y += LAYER) {
          if (y - relief(x, z) > top) break
          mark(x, y, z)
        }
        mark(x, high, z)
      }
  }
  const [a, b, c] = [new T.Vector3(), new T.Vector3(), new T.Vector3()]
  function triangle() {
    const x = (a.x + b.x + c.x) / 3,
      z = (a.z + b.z + c.z) / 3,
      ground = relief(x, z)
    const low = Math.min(a.y, b.y, c.y) - ground,
      high = Math.max(a.y, b.y, c.y) - ground
    if (high < LAYER || low > top || garageAt(x, z)) return
    // Take points on lines from the corner `a` to the opposite side.
    const n = Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c)) / step),
      side = b.distanceTo(c)
    if (n > 500) return
    for (let i = 0; i <= n; i++) {
      const s = i / (n || 1)
      // Skip a line that is fully above the grid.
      if (a.y + (Math.min(b.y, c.y) - a.y) * s - ground > top + 1) continue
      const m = Math.ceil((side * s) / step) || 1
      for (let j = 0; j <= m; j++) {
        const t = (s * j) / m,
          r = s - t
        mark(
          a.x + (b.x - a.x) * r + (c.x - a.x) * t,
          a.y + (b.y - a.y) * r + (c.y - a.y) * t,
          a.z + (b.z - a.z) * r + (c.z - a.z) * t,
        )
      }
    }
  }
  const matrix = new T.Matrix4(),
    box = new T.Box3(),
    size = new T.Vector3()
  function corner(v, { geometry: { index, attributes } }, i) {
    v.fromBufferAttribute(attributes.position, index ? index.array[i] : i).applyMatrix4(matrix)
  }
  let rested = performance.now()
  const meshes = []
  scene.updateMatrixWorld()
  scene.traverseVisible((o) => {
    if (!o.isMesh || o.isBatchedMesh || Array.isArray(o.material)) return
    const { moves, ground, distant, lodRange } = o.userData
    const { transparent, alphaTest } = o.material
    if (moves || ground || distant || lodRange || transparent || alphaTest || plant(o)) return
    if (!o.name.startsWith('D23')) meshes.push(o)
  })
  for (const obj of meshes) {
    const { index, attributes, boundingBox } = obj.geometry,
      { position } = attributes
    if (!boundingBox) obj.geometry.computeBoundingBox()
    const count = index ? index.count : position.count
    for (let n = 0; n < (obj.isInstancedMesh ? obj.count : 1); n++) {
      matrix.copy(obj.matrixWorld)
      if (obj.isInstancedMesh) {
        obj.getMatrixAt(n, matrix)
        matrix.premultiply(obj.matrixWorld)
      }
      box.copy(obj.geometry.boundingBox).applyMatrix4(matrix).getSize(size)
      const ground = relief((box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2)
      if (size.x < 40 && size.z < 40 && (box.max.y - ground < LAYER || box.min.y - ground > top)) continue
      // A post or a sign does not hide the shuttle.
      const [, middle, longest] = [size.x, size.y, size.z].sort((p, q) => p - q)
      if (middle < 0.5 || (longest < 3.5 && box.max.y - ground < 3.5)) continue
      const e = matrix.elements
      if (
        obj.geometry.type === 'BoxGeometry' &&
        Math.abs(e[1]) + Math.abs(e[9]) + Math.abs(e[4]) + Math.abs(e[6]) < 0.01
      ) {
        upright(matrix, obj.geometry.boundingBox)
        continue
      }
      for (let i = 0; i < count; i += 3) {
        if (i % 3000 === 0 && performance.now() - rested > 40) {
          await breathe()
          rested = performance.now()
        }
        corner(a, obj, i)
        corner(b, obj, i + 1)
        corner(c, obj, i + 2)
        triangle()
      }
    }
  }

  const solid = (x, h, z) => {
    const layer = Math.floor(h / LAYER) - 1,
      i = Math.floor(x / CELL),
      j = Math.floor(z / CELL)
    return layer >= 0 && layer < 8 && i >= 0 && i < WIDE && (grid[j * WIDE + i] >> layer) & 1
  }
  // Can a camera at this distance behind the shuttle, and at this height, see it?
  function sees(x, z, angle, back, height) {
    const dx = Math.sin(angle),
      dz = Math.cos(angle)
    for (let d = 1.2; ; d += 0.35) {
      const far = Math.min(d, back),
        h = 1.5 + (height - 1.5) * (far / back)
      for (const side of [0, 0.4, -0.4])
        if (solid(x - dx * far + dz * side, h, z - dz * far - dx * side)) return false
      if (d >= back) return true
    }
  }
  // The best camera place: first go lower, and then go closer.
  function place(x, z, angle, back, height) {
    for (const share of [1, 0.8, 0.64, 0.5, 0.4])
      for (let h = height; ; h = Math.max(1.9, h - 0.4)) {
        if (sees(x, z, angle, back * share, h)) return { back: back * share, height: h }
        if (h <= 1.9) break
      }
    return { back: back * 0.4, height: Math.min(height, 1.9) }
  }
  return { place, sees, solid }
}

// The place of the shuttle as the camera sees it. Zero has no effect.
const shuttle = { value: new T.Vector3() }
export function lookThrough(camera, x, y, z) {
  shuttle.value.set(x, y, z).applyMatrix4(camera.matrixWorldInverse)
}
// Call this before the first draw. Skip a part of the pixels: then the trees
// need no sort and no second pass, and layers of leaves do not add up.
export function fadeTrees(scene) {
  const done = new Set()
  scene.traverse((o) => {
    const { material } = o
    if (!o.isMesh || Array.isArray(material) || done.has(material) || material.transparent) return
    // The palms of some sites are flat leaves that show both sides.
    const leaf = material.isMeshLambertMaterial && material.alphaTest && material.side === T.DoubleSide
    if (!plant(o) && !leaf) return
    done.add(material)
    const compile = material.onBeforeCompile,
      name = material.customProgramCacheKey.bind(material)()
    material.customProgramCacheKey = () => name + '-look-through'
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer)
      shader.uniforms.shuttle = shuttle
      const end = shader.vertexShader.lastIndexOf('}')
      shader.vertexShader =
        'varying vec3 seen;\n' + shader.vertexShader.slice(0, end) + 'seen = mvPosition.xyz;\n}'
      shader.fragmentShader =
        'varying vec3 seen;\nuniform vec3 shuttle;\n' +
        shader.fragmentShader.replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
  if (shuttle.z < 0.) {
    vec2 off = seen.xy / seen.z - shuttle.xy / shuttle.z;
    float inFront = 1. - smoothstep(1., 4., shuttle.z - seen.z);
    float fade = (1. - smoothstep(.2, .42, length(off))) * inFront;
    // Leaves around the camera would cover the whole picture.
    fade = .9 * max(fade, 1. - smoothstep(4., 9., -seen.z));
    if (fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584)))) < fade) discard;
  }`,
        )
    }
    material.needsUpdate = true
  })
}
