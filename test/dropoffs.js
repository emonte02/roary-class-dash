import { extent, onStreet, garageAt } from '@fiu/virtual-campus/navigation'
import { cartFloor, shift, stops, ringRadius } from '../src/shuttle.js'

// Flood from the starting lane on a metre grid. Leave a metre on either
// side so a narrow gap cannot connect a parking island to the road network.
function connectedRoads(map) {
  const width = Math.ceil(extent[0])
  const id = (x, z) => Math.round(z) * width + Math.round(x)
  const seen = new Uint8Array(width * Math.ceil(extent[1]))
  const { point } = shift(() => 0)
  const queue = [id(point.x, point.z)]
  const open = (x, z) => onStreet(x, z) && !garageAt(x, z) && map.floor(x, z) === 0
  const offsets = [1, -1, width, -width]
  seen[queue[0]] = 2
  for (let i = 0; i < queue.length; i++) {
    for (const offset of offsets) {
      const j = queue[i] + offset
      if (seen[j]) continue
      seen[j] = 1
      const x = j % width
      const z = Math.floor(j / width)
      if (open(x, z) && open(x - 1, z) && open(x + 1, z) && open(x, z - 1) && open(x, z + 1)) {
        seen[j] = 2
        queue.push(j)
      }
    }
  }
  return (x, z) => seen[id(x, z)] === 2
}

// Look for a lane parallel to the curb, close enough to deliver from the road.
// Include the bumpers when checking ten metres of approach and departure.
export function checkDropoffs(map) {
  const connected = connectedRoads(map)
  function throughLane({ x, z }, angle) {
    const dx = Math.sin(angle)
    const dz = Math.cos(angle)
    if (onStreet(x - 2 * dz, z + 2 * dx)) return false
    for (let offset = 1.5; offset <= ringRadius - 2; offset += 0.5) {
      const u = x + offset * dz
      const v = z - offset * dx
      if (!connected(u, v)) continue
      let clear = true
      for (let d = -13; d <= 13; d += 0.5) {
        const a = u + d * dx
        const b = v + d * dz
        if (
          !onStreet(a + 1.2 * dz, b - 1.2 * dx) ||
          !onStreet(a - 1.2 * dz, b + 1.2 * dx) ||
          !onStreet(a, b) ||
          garageAt(a, b) ||
          (Math.abs(d) <= 10 && cartFloor(map, a, b, angle, 0) !== 0)
        ) {
          clear = false
          break
        }
      }
      if (clear) return true
    }
    return false
  }
  const headings = Array.from({ length: 32 }, (_, i) => (i * Math.PI) / 16)
  for (const stop of stops) {
    const { code, x, z } = stop
    if (!onStreet(x, z) || garageAt(x, z) || !headings.some((angle) => throughLane(stop, angle)))
      throw Error(code + ' needs a drive-through lane at the curb')
    checkRing(map, stop, code + ' drop-off')
  }
}

export function checkRing(map, { x, z }, label) {
  for (let a = -ringRadius; a <= ringRadius; a += 0.5)
    for (let b = -ringRadius; b <= ringRadius; b += 0.5)
      if (a * a + b * b <= ringRadius ** 2 && map.floor(x + a, z + b) !== 0)
        throw Error(label + ' ring is obstructed')
}
