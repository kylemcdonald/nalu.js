import { createOcean, createScene, sceneNames, compass, boatAt, setBoatSpeed } from './lib/nalu.js'
import { buildOptions, fieldOfView, focalMax, focalMin, focusText, knots, updateRange } from './controls.js'
import { buildSky, buildRecording } from './sky-panel.js'
import { freeCamera } from './free.js'
import { icon } from './icons.js'

const $ = (name) => document.getElementById(name)
const stage = $('stage'), panel = $('panel'), options = $('options')
const tabs = [...panel.querySelectorAll('nav button')]
const scenes = [...document.querySelectorAll('[data-scene]')]
const quality = $('quality')
const query = new URLSearchParams(location.search)
const requested = query.get('shot')?.toLowerCase()
const shot = sceneNames.includes(requested) ? requested : query.has('swells') ? 'daytime' : 'boats'
// What each boat does when it is chosen. The yacht holds a course as close to the wind as her sails are set.
const trips = {
  speedboat: { motorBoat: true, capeDory: false, motorSpeed: 25 * 1852 / 3600, course: null },
  sailboat: { motorBoat: false, capeDory: true, motorSpeed: 8 * 1852 / 3600, course: 34 },
}
const board = (scene, boat) => Object.assign(scene, trips[boat])
const preset = name => {
  const scene = { ...createScene(name), rate: 1, showBoat: true, cloudShadows: 1 }
  return name === 'boats' ? board(scene, 'speedboat') : scene
}
const states = new Map(sceneNames.map((name) => [name, preset(name)]))
if (requested === 'sailing' || query.get('boat') === 'sailboat') board(states.get('boats'), 'sailboat')
// Keep the whole hull in the initial view on a portrait phone, including
// broadside turns. Once the user zooms, leave their lens alone.
const boatFocal = states.get('boats').focal
const fitBoat = () => Math.max(focalMin, boatFocal * Math.min(1, innerWidth / innerHeight))
let fitted = fitBoat()
states.get('boats').focal = fitted
let scene = states.get(shot)
let tab = 0, ocean, zoomTimeout, markTimeout
let time = 0, last = 0, dirty = true, paused = query.has('paused')
let frames = 0, elapsed = 0, limit = 2160
const following = () => scene.showBoat && scene.followBoat
const invalidate = () => { dirty = true }
const flight = freeCamera(stage, invalidate, zoom)
if ([...quality.options].some((o) => o.value === query.get('quality'))) quality.value = query.get('quality')
if (query.get('swells') === 'parallel')
  Object.assign(scene, { swellOnly: true, swellSpread: 0, swellHeading: 18, wavelength: 9, swell: 0.056 })

function updateUrl() {
  const url = new URL(location.href)
  url.searchParams.set('shot', scene.name)
  if (scene.name === 'boats') url.searchParams.set('boat', scene.motorBoat ? 'speedboat' : 'sailboat')
  else url.searchParams.delete('boat')
  url.searchParams.delete('swells')
  if (+quality.value) url.searchParams.set('quality', quality.value)
  else url.searchParams.delete('quality')
  history.replaceState(null, '', url)
}
function selectScene(name, reset = false) {
  endPick()
  if (reset) {
    states.set(name, preset(name))
    if (name === 'boats') states.get(name).focal = fitted
  }
  const boats = name === 'boats'
  tabs[3].hidden = !boats
  if (boats) tab = 3
  else if (tab === 3) tab = 0
  scene = states.get(name)
  flight.start(scene.camera, scene.focal)
  time = last = 0
  scene.throttle.length = 0
  cameraHint()
  $('fovReadout').hidden = true
  for (const el of scenes) el.setAttribute('aria-pressed', el.dataset.scene === name)
  if (!panel.hidden) showPanel(true)
  invalidate()
  if (boats && scene.showBoat) ocean?.prepare(scene).then(invalidate).catch(console.error)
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
  const action = following() ? 'orbit' : 'look'
  $('help').firstElementChild.textContent = 'Drag to ' + action + ' · Scroll to zoom'
  $('touchHelp').textContent = 'Drag to ' + action + ' · Pinch to zoom · Slide two fingers to move'
}

function changeOption(key, value) {
  if (key === 'boat') {
    const from = boatAt(time, scene)
    board(scene, value)
    // Start at the first point of the new course, with a wake as if the boat had been under way
    // for a while. The sea and sky carry on, and a free camera keeps its place beside the boat.
    scene.throttle = [{ speed: scene.motorSpeed, time, distance: 0 }]
    if (!following()) {
      const to = boatAt(time, scene)
      scene.camera.pos = scene.camera.pos.map((x, i) => x + to[i] - from[i])
    }
    updateRange($('opt-motorSpeed'), scene.motorSpeed, knots(scene.motorSpeed))
    updateUrl()
  }
  if (key === 'followBoat' || (key === 'showBoat' && scene.followBoat)) {
    if (following()) {
      // Reacquire the boat from a free camera, even if it has gone out of sight.
      scene.camera = createScene('boats').camera
    } else {
      const at = boatAt(time, scene)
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
    buildOptions(options, tab, scene, changeOption, pickFocus,
      (speed) => setBoatSpeed(scene, time, speed))
    if (tab === 2) buildRecording(options, scene, invalidate)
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
  const boats = states.get('boats')
  if (boats.focal === fitted) {
    boats.focal = fitBoat()
    if (scene === boats && !panel.hidden && tab === 2)
      updateRange($('opt-focal'), boats.focal, fieldOfView(boats.focal))
  }
  fitted = fitBoat()
  invalidate()
}
document.onvisibilitychange = () => { last = 0 }

function tick(now) {
  const dt = last ? now - last : 0
  last = now
  flight.advance(dt, scene.focal, following())
  if (!paused && scene.rate) {
    time += dt * 0.001 * scene.rate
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
    const settings = scene.showBoat ? scene : { ...scene, capeDory: false, motorBoat: false }
    const pose = ocean.render(time, settings, { width, height })
    scene.camera.water = pose.water
    $('altitude').textContent = (pose.height - pose.water).toFixed(1) + ' m above water · ' +
      compass(pose.spin * 180 / Math.PI - pose.north) +
      (settings.capeDory || settings.motorBoat ? ' · ' + knots(pose.yacht[3]) : '')
    dirty = pose.settling
    $('loading').hidden = true
  }
  requestAnimationFrame(tick)
}
async function init() {
  selectScene(scene.name)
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
