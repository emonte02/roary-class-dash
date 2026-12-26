import { drawFiu } from './fiu.js'
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const navy = 0x092756,
  yellow = 0xffbb04,
  blue = 0x074fda,
  glass = 0x244763,
  white = 0xfff8eb,
  black = 0x111929
const mats = new Map(),
  textures = new Map()
const cube = new T.BoxGeometry(),
  ball = new T.SphereGeometry(1, 12, 8)
// Keep the twelve-sided silhouette and cap normals for every post and
// tire. A fan from the rim removes two triangles per flat end without
// changing the CylinderGeometry used for collision.
function cappedPipe() {
  const geo = new T.CylinderGeometry(1, 1, 1, 12)
  const [side, top, bottom] = geo.groups
  const original = geo.index.array
  const indices = Array.from(original.subarray(side.start, side.start + side.count))
  for (const cap of [top, bottom]) {
    const start = indices.length
    const rim = original[cap.start + (cap === top ? 0 : 1)]
    // Use each original perimeter edge in winding order, skipping
    // the two incident on the new fan origin.
    for (let i = cap.start + 3; i < cap.start + cap.count - 3; i += 3)
      indices.push(rim, original[i], original[i + 1])
    cap.start = start
    cap.count = indices.length - start
  }
  return geo.setIndex(indices)
}
const pipe = cappedPipe()
export const labelPanel = new T.PlaneGeometry()
const basic = new T.MeshLambertMaterial({ vertexColors: true })
export function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  parent.add(g)
  g.position.set(x, y, z)
  return g
}
export function mesh(parent, geo, c, x, y, z, w = 1, h = 1, d = 1) {
  if (typeof c === 'number' && !mats.has(c)) mats.set(c, new T.MeshLambertMaterial({ color: c }))
  const m = new T.Mesh(geo, mats.get(c) || c)
  m.scale.set(w, h, d)
  m.position.set(x, y, z)
  parent.add(m)
  return m
}
export const box = (p, c, ...a) => mesh(p, cube, c, ...a)
export const oval = (p, c, ...a) => mesh(p, ball, c, ...a)
export const cyl = (p, c, x, y, z, r, h) => mesh(p, pipe, c, x, y, z, r, h, r)
export function rounded(p, c, x, y, z, w, h, d, r = 0.1) {
  return mesh(p, new RoundedBoxGeometry(w, h, d, 2, r), c, x, y, z)
}
export function label(p, str, x, y, z, w, h, angle = 0, bg = '#092756', fg = '#ffffff', family = 'Arial') {
  const key = [str, bg, fg, family, w / h].join(';')
  if (!textures.has(key)) {
    const canvas = document.createElement('canvas')
    const detail = h < 0.8 ? 0.5 : 1
    canvas.width = Math.round(Math.min(1024, (170 * w) / h) * detail)
    canvas.height = 170 * detail
    const g = canvas.getContext('2d')
    g.scale(1, detail)
    if (bg) {
      g.fillStyle = bg
      g.fillRect(0, 0, canvas.width, 170)
    }
    if (str === 'FIU' || String(str).startsWith('FIU ')) {
      // Transparent panels inherit the contrast of the requested lettering.
      const dark = bg ? new T.Color(bg).getHSL({}).l < 0.4 : new T.Color(fg).getHSL({}).l > 0.35
      g.scale(detail, 1)
      const width = canvas.width / detail
      if (str === 'FIU') drawFiu(g, width / 2, 85, width * 0.92, 150, dark)
      else {
        drawFiu(g, width * 0.2, 85, width * 0.34, 150, dark)
        g.fillStyle = fg
        g.font = '900 115px ' + family
        g.textBaseline = 'middle'
        g.textAlign = 'left'
        g.fillText(str.slice(4), width * 0.41, 91, width * 0.56)
      }
    } else {
      g.font = '900 125px ' + family
      g.textBaseline = 'middle'
      g.textAlign = 'center'
      g.fillStyle = fg
      g.fillText(str, canvas.width / 2, 93, canvas.width * 0.92)
    }
    const tex = new T.CanvasTexture(canvas)
    tex.colorSpace = T.SRGBColorSpace
    tex.anisotropy = 4
    textures.set(key, new T.MeshBasicMaterial({ map: tex, alphaTest: 0.4 }))
  }
  const m = mesh(p, labelPanel, textures.get(key), x, y, z, w, h, 1)
  m.rotation.y = angle
  return m
}
export function combine(p, material = basic) {
  const items = []
  p.updateWorldMatrix(true, true)
  p.traverse((o) => {
    if (o.isMesh && !o.material.map && !o.material.transparent) items.push(o)
  })
  if (items.length) return mergeParts(p, items, p.matrixWorld.clone().invert(), material)
}
function mergeParts(p, items, inv, material) {
  const parts = items.map((o) => {
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
    geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld))
    const colors = new Float32Array(geo.attributes.position.count * 3)
    for (let i = 0; i < colors.length; i += 3) o.material.color.toArray(colors, i)
    geo.setAttribute('color', new T.BufferAttribute(colors, 3))
    return geo
  })
  const merged = new T.Mesh(mergeGeometries(parts), material)
  p.add(merged)
  for (const o of items) o.removeFromParent()
  return merged
}
export function roary(p, driver) {
  const r = group(p),
    fur = 0xce853b,
    tan = 0xffd894
  oval(r, navy, 0, 0.81, 0, 0.39, 0.48, 0.29)
  label(r, 'FIU', 0, 0.86, 0.285, 0.5, 0.225, 0, null, '#fff4c8')
  label(r, '12', 0, 0.88, -0.29, 0.38, 0.41, Math.PI, null)
  oval(r, fur, 0, 1.56, 0, 0.53, 0.55, 0.48)
  oval(r, tan, 0, 1.35, 0.27, 0.39, 0.34, 0.3)
  oval(r, black, 0, 1.35, 0.51, 0.27, 0.18, 0.07)
  oval(r, 0xfb6664, 0, 1.25, 0.55, 0.15, 0.07, 0.04)
  if (!driver) p.arms = []
  for (const s of [-1, 1]) {
    oval(r, fur, 0.36 * s, 1.92, 0, 0.19, 0.2, 0.1)
    oval(r, tan, 0.36 * s, 1.93, 0.05, 0.13, 0.14, 0.08)
    oval(r, white, 0.21 * s, 1.69, 0.402, 0.118, 0.128, 0.055)
    oval(r, black, 0.19 * s, 1.68, 0.45, 0.069, 0.078, 0.04)
    oval(r, white, 0.175 * s, 1.7, 0.48, 0.018, 0.02, 0.02)
    oval(r, white, 0.16 * s, 1.4, 0.575, 0.035, 0.086, 0.033)
    oval(r, tan, 0.123 * s, 1.535, 0.509, 0.18, 0.134, 0.132)
    if (driver) {
      oval(r, navy, s * 0.36, 0.96, 0.045, 0.16, 0.175, 0.2)
      oval(r, fur, s * 0.385, 0.85, 0.24, 0.13, 0.13, 0.22)
    } else {
      const arm = group(p, s * 0.36, 1, 0)
      oval(arm, navy, 0, -0.06, 0, 0.16, 0.185, 0.165)
      oval(arm, yellow, 0, -0.16, 0, 0.148, 0.045, 0.151)
      oval(arm, fur, s * 0.045, -0.28, 0.05, 0.115, 0.195, 0.125).rotation.x = -0.37
      oval(arm, tan, s * 0.047, -0.39, 0.14, 0.122, 0.125, 0.13)
      combine(arm)
      p.arms.push(arm)
    }
  }
  oval(r, black, 0, 1.606, 0.623, 0.13, 0.077, 0.06)
  if (!driver) {
    oval(r, navy, 0, 0.47, 0, 0.34, 0.19, 0.27)
    const legs = []
    for (const s of [-1, 1]) {
      const leg = group(p, s * 0.177, 0.45, 0)
      oval(leg, fur, 0, -0.16, 0, 0.125, 0.22, 0.14)
      oval(leg, white, 0, -0.35, 0.05, 0.16, 0.11, 0.22)
      combine(leg)
      legs.push(leg)
    }
    p.legs = legs
    oval(r, fur, 0, 0.53, -0.39, 0.07, 0.07, 0.38).rotation.x = 0.3
  }
  combine(r)
  return r
}
// Cross-sections describe a tapered sill, shoulder and rolled belt line.
// Lofting through each profile avoids vertical, square-ended body panels.
function loft(rings) {
  const points = [],
    indices = [],
    uv = []
  for (const [z, w, b, t] of rings) {
    const h = t - b
    for (const [x, y] of [
      [-0.8, 0],
      [-0.96, 0.16],
      [-1, 0.55],
      [-0.96, 0.82],
      [-0.86, 0.96],
      [-0.6, 1],
      [0.6, 1],
      [0.86, 0.96],
      [0.96, 0.82],
      [1, 0.55],
      [0.96, 0.16],
      [0.8, 0],
    ]) {
      points.push(x * w, b + h * y, z)
      uv.push(x, z)
    }
  }
  for (let j = 0; j < rings.length - 1; j++)
    for (let i = 0; i < 12; i++) {
      const a = 12 * j + i,
        b = 12 * j + ((i + 1) % 12)
      indices.push(a, a + 12, b, b, a + 12, b + 12)
    }
  const last = 12 * (rings.length - 1)
  for (let i = 1; i <= 10; i++) indices.push(0, i, i + 1, last, last + i + 1, last + i)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}
const shell = loft([
  [-2.16, 0.81, 0.42, 0.85],
  [-2.05, 0.96, 0.31, 0.98],
  [-1.68, 1.01, 0.24, 1.01],
  [-0.8, 1, 0.23, 1.05],
  [0.8, 1, 0.23, 1.01],
  [1.56, 0.99, 0.26, 0.97],
  [1.98, 0.93, 0.3, 0.86],
  [2.16, 0.74, 0.39, 0.75],
])
const cabin = loft([
  [-1.69, 0.8, 0.85, 0.98],
  [-1.07, 0.86, 0.88, 1.43],
  [-0.77, 0.87, 0.88, 1.55],
  [0.34, 0.876, 0.9, 1.54],
  [0.63, 0.87, 0.91, 1.39],
  [1.24, 0.82, 0.92, 0.99],
])
const cabRoof = loft([
  [-1.06, 0.66, 1.42, 1.48],
  [-0.72, 0.76, 1.48, 1.6],
  [0.31, 0.76, 1.48, 1.59],
  [0.53, 0.68, 1.425, 1.48],
])
const hubcap = new T.CircleGeometry(0.238, 12)

export function sedan(parent, color, x = 0, z = 0, angle = 0) {
  const p = group(parent, x, 0, z)
  p.rotation.y = angle
  mesh(p, shell, color, 0, 0, 0)
  mesh(p, cabin, 0x22384c, 0, 0, 0)
  mesh(p, cabRoof, color, 0, 0, 0)
  box(p, 0xc2cfca, 0, 0.64, -2.17, 0.53, 0.19, 0.04)
  box(p, black, 0, 0.56, 2.12, 0.95, 0.24, 0.085)
  for (const s of [-1, 1]) {
    box(p, color, s * 0.856, 1.25, -0.29, 0.055, 0.54, 0.078)
    box(p, 0xff3125, 0.64 * s, 0.741, -2.16, 0.44, 0.14, 0.056)
    box(p, 0xfcfaff, 0.64 * s, 0.696, 2.154, 0.39, 0.127, 0.034)
    for (const f of [-1, 1]) {
      cyl(p, black, s * 0.96, 0.4, 1.36 * f, 0.398, 0.228).rotation.z = 1.571
      mesh(p, hubcap, 0xb5bec6, s * 1.078, 0.4, 1.36 * f).rotation.y = s * (Math.PI / 2)
    }
  }
  return p
}
