// The simulation clock can be paused while the camera keeps moving.
// It flies like a camera drone: it takes a moment to gather speed and glides to a stop.
const GATHER = 420, // ms to reach most of a new speed
  GLIDE = 650, // and to lose it again
  TURN = 170 // ms over which a turn of the mouse plays out
const LOWEST = 0.3 // metres kept above the waves
// Wheel, trackpad pinch and Safari gestures all adjust the same lens.
export function zoomControls(stage, zoom) {
  const capture = { passive: false }
  let scale = 0
  stage.addEventListener('wheel', (e) => {
    e.preventDefault()
    if (scale) return
    const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1)
    zoom(Math.exp(-(e.ctrlKey ? 0.01 : 0.0015) * pixels))
  }, capture)
  stage.addEventListener('gesturestart', (e) => {
    if (matchMedia('(pointer: coarse)').matches) return
    e.preventDefault()
    scale = e.scale || 1
  }, capture)
  stage.addEventListener('gesturechange', (e) => {
    if (!scale) return
    e.preventDefault()
    if (e.scale > 0) {
      zoom(e.scale / scale)
      scale = e.scale
    }
  }, capture)
  stage.addEventListener('gestureend', (e) => {
    if (scale) e.preventDefault()
    scale = 0
  }, capture)
  window.addEventListener('blur', () => { scale = 0 })
}

export function freeCamera(stage, onChange, zoom) {
  zoomControls(stage, zoom)
  const held = new Set()
  // Fingers or mouse buttons down on the stage, by pointer id.
  const points = new Map()
  let active, last, dragged = false
  const speed = [0, 0, 0], // metres per ms: x, up, z
    turn = [0, 0] // radians still to turn: yaw, pitch
  const rest = () => {
    speed.fill(0)
    turn.fill(0)
  }
  const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyQ', 'ShiftLeft', 'ShiftRight']
  const reset = () => {
    held.clear()
    points.clear()
    rest()
  }
  function start(camera, focal) {
    camera.focal = focal
    reset()
    active = camera
  }
  function keydown(e) {
    if (!active || !keys.includes(e.code)) return false
    held.add(e.code)
    return true
  }
  window.addEventListener('keyup', (e) => held.delete(e.code))
  window.addEventListener('blur', reset)
  // Pointer movement adds to a turn that plays out over the next frames, all of it.
  function rotate(x, y) {
    const k = 540 / (innerHeight * active.focal)
    turn[0] += x * k
    turn[1] -= y * k
    onChange()
  }
  // Two fingers slide horizontally and vertically while their spacing controls zoom.
  const pair = () => {
    const [a, b] = [...points.values()]
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) }
  }
  function shift(right, up) {
    // A push: gliding to a stop from here covers the distance the fingers moved.
    const k = (0.03 * Math.max(1, active.height / 16)) / GLIDE
    const c = Math.cos(active.yaw),
      s = Math.sin(active.yaw)
    speed[0] += k * right * c
    speed[2] += k * -right * s
    speed[1] += up * k
    onChange()
  }
  stage.addEventListener('pointerdown', (e) => {
    if (!active || e.button !== 0 || e.shiftKey || stage.classList.contains('picking')) return
    if (points.size >= 2) return
    points.set(e.pointerId, { x: e.clientX, y: e.clientY })
    dragged = points.size > 1
    last = points.size === 2 ? pair() : null
  })
  window.addEventListener('pointermove', (e) => {
    const point = points.get(e.pointerId)
    if (!active || !point) return
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) return lift(e)
    const dx = e.clientX - point.x,
      dy = e.clientY - point.y
    point.x = e.clientX
    point.y = e.clientY
    if (dx || dy) dragged = true
    if (points.size === 2) {
      const now = pair()
      shift(now.x - last.x, last.y - now.y)
      if (last.d && now.d) zoom(now.d / last.d)
      last = now
    } else rotate(dx, dy)
  })
  const lift = (e) => points.delete(e.pointerId)
  window.addEventListener('pointerup', lift)
  window.addEventListener('pointercancel', lift)
  function advance(dt, focal, orbit = false) {
    if (!active) return
    active.focal = focal
    dt = Math.min(dt, 80)
    const forward = Number(held.has('KeyW')) - Number(held.has('KeyS'))
    const right = Number(held.has('KeyD')) - Number(held.has('KeyA'))
    const up = Number(held.has('KeyE')) - Number(held.has('KeyQ'))
    const flying = forward || right || up
    const top =
      (0.003 * Math.max(1, active.height / 32) * (held.has('ShiftLeft') || held.has('ShiftRight') ? 4 : 1)) /
      Math.max(1, Math.hypot(forward, right, up))
    const c = Math.cos(active.yaw),
      s = Math.sin(active.yaw)
    const wanted = [top * (forward * s + right * c), top * up, top * (forward * c - right * s)]
    // The exact course of a speed that closes on another, so it is the same at any frame rate.
    const tau = flying ? GATHER : GLIDE,
      left = Math.exp(-dt / tau)
    const step = wanted.map((v, i) => v * dt + (speed[i] - v) * tau * (1 - left))
    wanted.forEach((v, i) => (speed[i] = v + (speed[i] - v) * left))
    const part = 1 - Math.exp(-dt / TURN),
      yaw = turn[0] * part,
      pitch = turn[1] * part
    turn[0] -= yaw
    turn[1] -= pitch
    let moved = Math.hypot(...step) > 1e-5 || Math.abs(yaw) + Math.abs(pitch) > 1e-6
    if (!moved && !flying) rest()
    active.pos[0] += step[0]
    active.pos[1] += step[2]
    const tilt = Math.max(-1.55, Math.min(orbit ? 0 : 1.55, active.pitch + pitch))
    if (orbit && (yaw || pitch)) {
      // The eye is an offset from the moving hull. Turn it about the
      // gunwale with the lens, keeping the framing the user chose.
      const [x, z] = active.pos
      const right = x * c - z * s, ahead = x * s + z * c
      const up = active.height - 0.4, delta = tilt - active.pitch
      const along = ahead * Math.cos(delta) - up * Math.sin(delta)
      active.height = 0.4 + up * Math.cos(delta) + ahead * Math.sin(delta)
      const a = active.yaw + yaw
      active.pos[0] = right * Math.cos(a) + along * Math.sin(a)
      active.pos[1] = along * Math.cos(a) - right * Math.sin(a)
    }
    active.yaw = (active.yaw + yaw) % (2 * Math.PI)
    active.pitch = tilt
    active.height = Math.min(1400, active.height + step[1])
    // A wave that comes up under the camera lifts it.
    const floor = (active.water ?? 0.35) + LOWEST
    if (active.height < floor) {
      active.height += (floor - active.height) * (1 - Math.exp(-dt / 90))
      speed[1] = Math.max(0, speed[1])
      moved = true
    }
    if (moved) onChange()
  }
  return { start, advance, keydown, get dragged() { return dragged } }
}
