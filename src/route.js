import { CatmullRomCurve3, Vector3 } from 'three'
import { floorAt, fitsGarage } from '@fiu/virtual-campus/navigation'
// Use the same bay objects as the campus collision and parked-car meshes.
import { lotSpaces } from '@fiu/virtual-campus/navigation'
export { lotSpaces }
export const clamp = (v, min, max) => Math.max(min, Math.min(v, max))
const cells = new Map()
const key = (x, z) => Math.floor(x / 12) * 1000 + Math.floor(z / 12)
for (const bay of lotSpaces) {
  const id = key(bay.x, bay.z)
  if (!cells.has(id)) cells.set(id, [])
  cells.get(id).push(bay)
}
export function nearby(x, z, open, radius) {
  let best = null,
    d = radius
  for (let u = -1; u <= 1; u++)
    for (let v = -1; v <= 1; v++) {
      const group = cells.get(key(x, z) + 1000 * u + v)
      if (!group) continue
      for (const bay of group) {
        // Reserved bays keep their visual occupancy and collision checks.
        if (open !== bay.open || (open && bay.use)) continue
        const dist = Math.hypot(x - bay.x, z - bay.z)
        if (dist < d) {
          d = dist
          best = bay
        }
      }
    }
  return best
}
export function drivable(x, z) {
  return floorAt(x, z) !== null
}
export function route(points) {
  const curve = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)))
  curve.arcLengthDivisions = 900
  const length = curve.getLength()
  return {
    length,
    sample(m, side = 0) {
      const t = clamp(m / length, 0, 1)
      const p = curve.getPointAt(t),
        f = curve.getTangentAt(t)
      const inside = (offset) => drivable(p.x - f.z * offset, p.z + f.x * offset)
      const angle = Math.atan2(f.x, f.z)
      const fits = (offset) => {
        const x = p.x - f.z * offset,
          z = p.z + f.x * offset
        return fitsGarage(x, z, angle, floorAt(x, z))
      }
      const direction = Math.sign(side)
      while (
        Math.abs(side) > 0.1 &&
        !(inside(side) && inside(side + direction * 1.15) && inside(side - direction * 1.15) && fits(side))
      )
        side -= direction * 0.1
      if (!inside(side) || !fits(side)) side = 0
      const x = p.x - f.z * side,
        z = p.z + f.x * side
      return { x, y: 0, z, angle: Math.atan2(f.x, f.z) }
    },
  }
}
