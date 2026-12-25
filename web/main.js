import { createOcean, createScene, sceneNames, compass, speedboatAt, setMotorSpeed } from './lib/nalu.js'
import { buildOptions, fieldOfView, focalMax, focalMin, focusText, knots, updateRange } from './controls.js'
import { buildSky, buildRecording } from './sky-panel.js'
import { freeCamera } from './free.js'
import { frameTimer } from './frame-timer.js'
import { icon } from './icons.js'

const $ = (name) => document.getElementById(name)
const stage = $('stage'), panel = $('panel'), options = $('options')
const tabs = [...panel.querySelectorAll('nav button')]
const scenes = [...document.querySelectorAll('[data-scene]')]
const quality = $('quality'), frameTiming = $('frameTiming')
const query = new URLSearchParams(location.search)
const requested = query.get('shot')?.toLowerCase()
const states = new Map(sceneNames.map((name) => [name, createScene(name)]))
// Keep the whole hull in the initial view on a portrait phone, including
// broadside turns. Once the user zooms, leave their lens alone.
const boatFocal = states.get('speedboat').focal
const fitBoat = () => Math.max(focalMin, boatFocal * Math.min(1, innerWidth / innerHeight))
let fitted = fitBoat()
states.get('speedboat').focal = fitted
let scene = states.get(requested) ?? states.get('daytime')
let tab = 0, ocean, timing, zoomTimeout, markTimeout
let time = 0, last = 0, dirty = true, paused = query.has('paused')
let frames = 0, elapsed = 0, limit = 2160
const debug = { view: 0, range: 0.25, rate: 1 }
const invalidate = () => { dirty = true }
const flight = freeCamera(stage, invalidate, zoom)
if ([...quality.options].some((o) => o.value === query.get('quality'))) quality.value = query.get('quality')
if (query.get('swells') === 'parallel')
  Object.assign(scene, { swellOnly: true, swellSpread: 0, swellHeading: 18, wavelength: 9, swell: 0.056 })

function updateUrl() {
  const url = new URL(location.href)
  url.searchParams.set('shot', scene.name)
  url.searchParams.delete('swells')
  if (+quality.value) url.searchParams.set('quality', quality.value)
  else url.searchParams.delete('quality')
  history.replaceState(null, '', url)
}
function selectScene(name, reset = false) {
  endPick()
  if (reset) {
    states.set(name, createScene(name))
    if (name === 'speedboat') states.get(name).focal = fitted
  }
  scene = states.get(name)
  flight.start(scene.camera, scene.focal)
  time = last = 0
  scene.throttle.length = 0
  cameraHint()
  $('fovReadout').hidden = true
  for (const el of scenes) el.setAttribute('aria-pressed', el.dataset.scene === name)
  if (!panel.hidden) showPanel(true)
  invalidate()
  if (scene.capeDory || scene.motorBoat) ocean?.prepare(scene).then(invalidate).catch(console.error)
}
for (const button of scenes) button.onclick = () => {
  selectScene(button.dataset.scene)
  updateUrl()
}
$('reset').onclick = () => {
  selectScene(scene.name, true)
  updateUrl()
}
quality.onchange = () => {
  frames = elapsed = 0
  limit = 2160
  updateUrl()
  invalidate()
}

function zoom(factor) {
  if (!Number.isFinite(factor) || factor === 1) return
  scene.focal = Math.max(focalMin, Math.min(focalMax, scene.focal * factor))
  const text = fieldOfView(scene.focal)
  if (!panel.hidden && $('opt-focal')) updateRange($('opt-focal'), scene.focal, text)
  const output = $('fovReadout')
  output.value = 'Field of view ' + text
  output.hidden = false
  clearTimeout(zoomTimeout)
  zoomTimeout = setTimeout(() => (output.hidden = true), 1000)
  invalidate()
}
function endPick() {
  stage.classList.remove('picking')
  $('pickHint').hidden = $('focusMark').hidden = true
  clearTimeout(markTimeout)
}
function pickFocus() {
  showPanel(false)
  stage.classList.add('picking')
  $('pickHint').hidden = false
}
function focusOn(x, y) {
  if (!ocean) return
  scene.focus = ocean.focusAt(x, y)
  if (!scene.aperture) scene.aperture = 0.45
  endPick()
  if (!panel.hidden && tab === 2) showPanel(true)
  const mark = $('focusMark')
  mark.style.left = 100 * x + '%'
  mark.style.top = 100 * y + '%'
  mark.textContent = focusText(scene.focus)
  mark.hidden = false
  markTimeout = setTimeout(() => (mark.hidden = true), 1400)
  invalidate()
}

function cameraHint() {
  const action = scene.motorBoat && scene.followBoat ? 'orbit' : 'look'
  $('help').firstElementChild.textContent = 'Drag to ' + action + ' · Scroll to zoom'
  $('touchHelp').textContent = 'Drag to ' + action + ' · Pinch to zoom · Slide two fingers to move'
}

function changeOption(key) {
  if (key === 'followBoat' || (key === 'motorBoat' && scene.followBoat)) {
    if (scene.followBoat && scene.motorBoat) {
      // Reacquire the boat from a free camera, even if it has gone out of sight.
      scene.camera = createScene('speedboat').camera
    } else {
      const at = speedboatAt(time, scene)
      scene.camera.pos = scene.camera.pos.map((x, i) => x + at[i])
    }
    flight.start(scene.camera, scene.focal)
    cameraHint()
  }
  invalidate()
}

function showPanel(show) {
  endPick()
  panel.hidden = !show
  $('tune').setAttribute('aria-expanded', show)
  frameTiming.hidden = !show || tab !== 3
  timing?.clear()
  if (!show) return
  tabs.forEach((el, i) => el.setAttribute('aria-pressed', i === tab))
  $('guideLink').href = scene.name === 'sunset' ? 'explainer.html?preset=sunset' : 'explainer.html'
  if (tab === 1) {
    buildSky(options, scene, invalidate, () => {
      const scroll = options.scrollTop
      showPanel(true)
      options.scrollTop = scroll
      invalidate()
    })
  } else {
    buildOptions(options, tab, tab === 3 ? debug : scene, changeOption, pickFocus,
      (speed) => setMotorSpeed(scene, time, speed))
    if (tab === 2) buildRecording(options, scene, invalidate)
    if (tab === 3) {
      options.prepend(frameTiming)
      invalidate()
    }
  }
}
$('tune').onclick = () => showPanel(panel.hidden)
$('close').onclick = () => showPanel(false)
tabs.forEach((el, i) => {
  el.onclick = () => {
    tab = i
    showPanel(true)
    options.scrollTop = 0
  }
})

function toggleHud() {
  showPanel(false)
  $('hud').inert = document.body.classList.toggle('immersed')
}
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen()
    else toggleHud()
  } catch {
    toggleHud()
  }
}
document.onfullscreenchange = () => {
  $('screen').innerHTML = icon(document.fullscreenElement ? 'shrink' : 'expand')
}
$('screen').onclick = fullscreen
$('clean').onclick = toggleHud
stage.onclick = (e) => {
  if (stage.classList.contains('picking') || e.shiftKey) focusOn(e.clientX / innerWidth, e.clientY / innerHeight)
  else if (!flight.dragged && $('hud').inert) toggleHud()
  else if (!flight.dragged && !panel.hidden) showPanel(false)
}
document.onkeydown = (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey) return
  if (e.code === 'Escape') {
    if ($('hud').inert) toggleHud()
    else showPanel(false)
    return
  }
  if (e.target.matches('select') && e.code !== 'KeyR') return
  if (flight.keydown(e)) {
    e.preventDefault()
    return
  }
  if (e.repeat || (e.code === 'Space' && e.target.matches('button:focus-visible, input'))) return
  const actions = {
    Space: () => { paused = !paused },
    KeyH: toggleHud,
    KeyG: () => focusOn(0.5, 0.5),
    KeyF: fullscreen,
    KeyR: () => { if ($('hud').inert) toggleHud(); showPanel(panel.hidden) },
  }
  const action = actions[e.code] ?? (e.code.startsWith('Digit') && scenes[Number(e.key) - 1]?.onclick)
  if (action) {
    e.preventDefault()
    action()
  }
}
window.onresize = () => {
  const motor = states.get('speedboat')
  if (motor.focal === fitted) {
    motor.focal = fitBoat()
    if (scene === motor && !panel.hidden && tab === 2)
      updateRange($('opt-focal'), motor.focal, fieldOfView(motor.focal))
  }
  fitted = fitBoat()
  invalidate()
}
document.onvisibilitychange = () => { last = 0 }

function tick(now) {
  timing?.poll()
  const dt = last ? now - last : 0
  last = now
  flight.advance(dt, scene.focal, scene.motorBoat && scene.followBoat)
  if (!paused && debug.rate) {
    time += dt * 0.001 * debug.rate
    if (dt > 0 && dt < 500 && !+quality.value) {
      elapsed += dt
      if (++frames === 60) {
        if (elapsed / frames > 37 && limit > 540) limit = Math.max(540, Math.floor($('sea').height * 0.75))
        frames = elapsed = 0
      }
    }
    dirty = true
  }
  if (dirty) {
    const aspect = innerWidth / innerHeight
    const lines = +quality.value || Math.min(limit, innerHeight * devicePixelRatio)
    const height = Math.max(1, Math.floor(Math.min(lines, 4096 / aspect)))
    const width = Math.max(1, Math.round(height * aspect))
    const timed = !frameTiming.hidden
    if (timed) timing ??= frameTimer(ocean.gl, frameTiming, invalidate)
    const stage = timed ? timing.begin() : undefined
    const settings = { ...scene, debugView: debug.view, debugRange: debug.range }
    const pose = ocean.render(time, settings, { width, height, stage })
    if (timed) timing.end()
    scene.camera.water = pose.water
    $('altitude').textContent = (pose.height - pose.water).toFixed(1) + ' m above water · ' +
      compass(pose.spin * 180 / Math.PI - pose.north) +
      (scene.motorBoat ? ' · ' + knots(pose.yacht[3]) : '')
    dirty = pose.settling
    $('loading').hidden = true
  }
  requestAnimationFrame(tick)
}
async function init() {
  selectScene(scene.name)
  if (query.has('debug') || query.has('timing')) {
    $('costs').open = query.has('timing')
    tab = 3
    showPanel(true)
  }
  ocean = await createOcean($('sea'))
  if (scene.capeDory || scene.motorBoat) await ocean.prepare(scene)
  requestAnimationFrame(tick)
}
$('sea').onwebglcontextlost = (e) => {
  e.preventDefault()
  $('loading').textContent = 'Restoring graphics…'
  $('loading').hidden = false
}
$('sea').onwebglcontextrestored = () => location.reload()
init().catch((error) => {
  console.error(error)
  $('loading').textContent = error.message
})
