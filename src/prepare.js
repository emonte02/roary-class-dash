import * as T from 'three'

// Let the loading screen move between two steps of the work. A page in the
// background gets no frames, so use a timer.
export const breathe = () => new Promise((resolve) => setTimeout(resolve))

export function countTextures(scene) {
  const found = new Set()
  scene.traverse(({ material }) => {
    for (const mat of [material].flat())
      for (const value of Object.values(mat ?? {})) if (value?.isTexture) found.add(value)
  })
  return found.size
}

// The first draw of an object copies its shape to the graphics chip, and the
// first draw with a material completes its program. Each can stop a frame, and
// a fast shuttle reaches new objects all the time. Draw everything once behind
// the loading screen. `extras` are objects that the game shows later.
export async function drawOnce(renderer, scene, extras, progress) {
  const layer = 30,
    lens = new T.PerspectiveCamera()
  lens.layers.set(layer)
  const restore = []
  function set(object, key, value) {
    const old = object[key]
    restore.push(() => (object[key] = old))
    object[key] = value
  }
  const meshes = new Set()
  const add = (o) => (o.isMesh || o.isSprite || o.isPoints || o.isLine) && meshes.add(o)
  function visit(o) {
    if (o.isLOD) {
      set(o, 'autoUpdate', false)
      for (const { object } of o.levels) set(object, 'visible', true)
    }
    if (!o.visible) return
    add(o)
    o.children.forEach(visit)
  }
  const { onBeforeRender, onAfterRender } = scene
  try {
    for (const root of extras) {
      if (!root.parent) {
        scene.add(root)
        restore.push(() => scene.remove(root))
      }
      for (let o = root; o && o !== scene; o = o.parent) set(o, 'visible', true)
      root.traverse((o) => {
        set(o, 'visible', true)
        add(o)
      })
    }
    visit(scene)
    scene.traverse((o) => {
      if (!o.isLight) return
      set(o.layers, 'mask', o.layers.mask | (1 << layer))
    })
    const all = [...meshes]
    for (let start = 0; start < all.length;) {
      const group = [],
        began = performance.now()
      // Short steps keep the progress bar alive on a slow phone.
      while (start < all.length && group.length < 24) group.push(all[start++])
      const undo = group.map((o) => ({
        o,
        mask: o.layers.mask,
        culled: o.frustumCulled,
        count: o.count,
        geometry: o.geometry,
        sphere: o.boundingSphere,
      }))
      // The visibility pass of the campus would reject what this lens cannot
      // see. Turn it off only during the draw, not between the steps.
      scene.onBeforeRender = scene.onAfterRender = () => {}
      try {
        for (const o of group) {
          o.layers.enable(layer)
          o.frustumCulled = false
          // One plant is sufficient. The full list of places still goes to the chip.
          if (o.isInstancedMesh) o.count = Math.min(1, o.instanceMatrix.count)
        }
        renderer.shadowMap.needsUpdate = true
        renderer.render(scene, lens)
        const distant = undo.filter(({ geometry }) => geometry?.userData.farLeaf)
        if (distant.length) {
          for (const { o, geometry } of distant) o.geometry = geometry.userData.farLeaf
          renderer.render(scene, lens)
        }
      } finally {
        Object.assign(scene, { onBeforeRender, onAfterRender })
        for (const { o, mask, culled, count, geometry, sphere } of undo) {
          o.layers.mask = mask
          o.frustumCulled = culled
          o.geometry = geometry
          if (o.isInstancedMesh) {
            o.count = count
            // The sorting of transparent plants uses the bounds of the first real frame.
            o.boundingSphere = sphere
          }
        }
      }
      progress(start / all.length)
      if (performance.now() - began > 8 || start % 120 === 0) await breathe()
    }
    // Wait until the chip has done the work, or the first frames wait for it.
    const gl = renderer.getContext()
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
  } finally {
    for (const undo of restore.reverse()) undo()
  }
}

// Use fewer pixels if most frames come late, for example on a warm phone. Give
// the pixels back if they are not the cause.
export function steadyPicture(apply) {
  const LATE = 22,
    FRAMES = 90
  let scale = 1,
    count = 0,
    total = 0,
    late = 0,
    slow = 0,
    before = 0,
    done = false
  return (milliseconds) => {
    // A pause or a different tab is not a slow frame.
    if (done || milliseconds > 250) return
    count++
    total += milliseconds
    if (milliseconds > LATE) late++
    if (count < FRAMES) return
    const mean = total / count,
      share = late / count
    count = total = late = 0
    if (before) {
      if (mean > 0.97 * before) {
        done = true
        apply((scale /= 0.85))
      }
      before = 0
      return
    }
    slow = share > 0.2 ? slow + 1 : 0
    if (slow < 2 || scale < 0.65) return
    slow = 0
    before = mean
    apply((scale *= 0.85))
  }
}
