// The flight of an object that the shuttle hits. The bumper strikes the foot of
// the object, so the object goes up, turns backward and passes over the roof.
// The height `y` is the middle of the object above the ground.
const GRAVITY = 24

export function fling(s, { x, z, height, thick = 0.8 }) {
  const p = s.point,
    speed = Math.abs(s.speed),
    heading = p.angle + (s.speed < 0 ? Math.PI : 0)
  const dx = Math.sin(heading),
    dz = Math.cos(heading)
  // Objects in a row must not fly in the same way.
  const vary = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1
  const offset = (x - p.x) * dz - (z - p.z) * dx
  const side = (offset < 0 ? -1 : 1) * (1.5 + 3.5 * vary) + offset * 1.5,
    forward = speed * (0.72 + 0.3 * vary)
  if (!(s.impactDelay > 0)) {
    s.speed *= height > 2.2 ? 0.97 : 0.985
    s.impactDelay = 0.1
  }
  return {
    x,
    z,
    y: height / 2,
    half: height / 2,
    thick: thick / 2,
    vx: forward * dx + side * dz,
    vz: forward * dz - side * dx,
    vy: 8 + speed * (0.38 + 0.12 * vary),
    heading: heading + side * 0.06,
    lean: 0,
    // A long object turns more slowly.
    spin: -(2 + speed * 0.22) / (1 + height * 0.16),
    age: 0,
    still: false,
  }
}

export function fly(body, dt) {
  body.age += dt
  body.x += body.vx * dt
  body.z += body.vz * dt
  body.vy -= GRAVITY * dt
  body.y += body.vy * dt
  body.lean += body.spin * dt
  const reach = () => Math.abs(Math.cos(body.lean)) * body.half + Math.abs(Math.sin(body.lean)) * body.thick
  if (body.y > reach() || body.age < 0.1) return
  // On the ground, the object bounces and then falls onto its long side.
  if (body.vy < -6) {
    body.vy *= -0.38
    body.spin *= 0.6
    body.vx *= 0.7
    body.vz *= 0.7
  } else {
    body.vy = 0
    const flat = body.half > body.thick ? Math.PI / 2 : 0
    const rest = Math.round((body.lean - flat) / Math.PI) * Math.PI + flat
    const ease = 1 - Math.exp(-7 * dt),
      drag = Math.exp(-4 * dt)
    body.lean += (rest - body.lean) * ease
    body.spin = 0
    body.vx *= drag
    body.vz *= drag
    body.still = Math.abs(rest - body.lean) < 0.01 && Math.hypot(body.vx, body.vz) < 0.1
  }
  body.y = reach()
}
