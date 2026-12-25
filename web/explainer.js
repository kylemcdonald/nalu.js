import { createOcean, createScene } from './lib/nalu.js'
const presets = [createScene('daytime'), createScene('sunset')]
import { chapters } from './guide-text.js'
import { study, measure, surface, heightScale } from './guide-model.js'
import { controls, drawRoses } from './guide-controls.js'
import { profile, motion } from './guide-plots.js'

const $ = (id) => document.getElementById(id)
const clamp = (v, a, b) => Math.max(a, Math.min(v, b))
const args = new URLSearchParams(location.search)
const icon = (name) => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>'
const canvas = $('sea'),
  screen = $('screen')
const store = new Map()
let id = args.get('preset') === 'sunset' ? 1 : 0
let step = Math.max(
  0,
  chapters.findIndex((c) => c.slug === args.get('step')),
)
let time = clamp(Number(args.get('t') || 4.8) || 0, 0, 30)
let playing = !args.has('paused') && !matchMedia('(prefers-reduced-motion: reduce)').matches
let x = 0.375,
  y = 0.575,
  sim,
  state,
  stats,
  range,
  row,
  colorRow,
  last = 0,
  lastRead = -Infinity
let dirty = true,
  needSpectrum = false,
  needRow = true
const key = () => step + '-' + id
function progress(el) {
  el.style.setProperty('--progress', ((el.value - el.min) / (el.max - el.min)) * 100 + '%')
}
function play(value) {
  playing = value
  if (value && time >= 30) time = 0
  $('play').innerHTML = icon(value ? 'stop' : 'start')
  $('play').setAttribute('aria-label', value ? 'Pause' : 'Play')
  last = 0
  dirty = true
  needRow = true
}
function seek(t) {
  time = clamp(t, 0, 30)
  play(false)
}
function refreshScale() {
  range = heightScale(stats, state.mask)
  const h =
    range >= 0.01
      ? Number((range * 100).toPrecision(3)) + ' cm'
      : Number((range * 1000).toPrecision(3)) + ' mm'
  const scales = [
    ['', '', 'The line shows height. The strip underneath shows brightness along the same row.'],
    [
      '−' + h,
      '+' + h,
      'Height relative to mean water level. Dark blue is low, yellow is high. The scale adapts to the active bands.',
    ],
    [
      '0°',
      '20°',
      'Shading normal tilt from vertical. Dark patches are nearly level. Yellow marks tilts of 20° or more.',
    ],
    [
      '−50%',
      '+50%',
      'Horizontal area change in the wind waves. Blue spreads apart and yellow squeezes together.',
    ],
    [
      '0%',
      '100%',
      'Smooth-interface Fresnel reflectance. Yellow reflects a larger fraction of incoming light.',
    ],
    [
      '1 mm',
      '1 m',
      'Estimated texture footprint before bias, on a logarithmic scale. Yellow covers a wider patch.',
    ],
    [
      '0%',
      '100%',
      'Share of the light that is mirrored sky. Dark patches show the color of the water body.',
    ],
  ]
  const [lo, hi, legend] = scales[state.view]
  $('min').textContent = lo
  $('max').textContent = hi
  $('legend').textContent = legend
  $('key').hidden = state.view === 0
}
function syncView() {
  $('view').value = state.view
  $('compare').setAttribute('aria-pressed', state.split)
  $('leftLabel').hidden = $('divider').hidden = !state.split
  $('splitter').value = state.divider * 100
  screen.style.setProperty('--split', state.divider * 100 + '%')
  refreshScale()
  dirty = needRow = true
}
function place(px, py) {
  x = clamp(px, 0, 1)
  y = clamp(py, 0, 1)
  screen.style.setProperty('--x', x * 100 + '%')
  screen.style.setProperty('--y', y * 100 + '%')
  needRow = true
}
function change(rebuild = false) {
  if (rebuild) needSpectrum = true
  else refreshScale()
  dirty = needRow = true
}

let codeVersion = 0
async function showCode() {
  if (!$('code').open) return
  const version = ++codeVersion
  $('sources').textContent = 'Reading the current source…'
  try {
    const excerpts = await Promise.all(
      chapters[step].code.map(async ([file, start, end]) => {
        const response = await fetch('lib/' + file)
        if (!response.ok) throw Error(file)
        const lines = (await response.text()).split('\n')
        const first = lines.findIndex((line) => line.includes(start))
        const final = lines.findIndex((line, i) => i >= first && line.includes(end))
        if (first < 0 || final < 0) throw Error('Excerpt in ' + file + ' changed')
        const el = document.createElement('section')
        const label = document.createElement('h4'),
          link = document.createElement('a')
        link.href = 'lib/' + file
        link.target = '_blank'
        link.rel = 'noopener'
        link.textContent = file + ' · ' + (first + 1) + (first !== final ? '–' + (final + 1) : '')
        label.append(link)
        const pre = document.createElement('pre')
        pre.textContent = lines.slice(first, final + 1).join('\n')
        el.append(label, pre)
        return el
      }),
    )
    if (version === codeVersion) $('sources').replaceChildren(...excerpts)
  } catch (error) {
    if (version === codeVersion) $('sources').textContent = error.message
  }
}
$('code').ontoggle = showCode

chapters.forEach((c, i) => {
  const btn = document.createElement('button')
  btn.innerHTML = '<span>0' + (i + 1) + '</span>' + c.label
  btn.onclick = () => open(i)
  $('chapters').append(btn)
})
function open(index, reset = false) {
  step = index
  const c = chapters[step]
  if (reset || !store.has(key())) store.set(key(), study(c))
  state = store.get(key())
  screen.style.aspectRatio = state.size ? state.size.join(' / ') : ''
  $('preset').value = id
  Array.from($('chapters').children).forEach((b, i) => {
    if (i === step) b.setAttribute('aria-current', 'step')
    else b.removeAttribute('aria-current')
  })
  stats = measure({ ...presets[id], ...state.edits })
  needSpectrum = false
  $('index').textContent = '0' + (step + 1) + ' / 0' + chapters.length + '     ·     ' + c.label
  $('topic').textContent = c.title
  $('intro').textContent = c.intro
  $('task').innerHTML = '<strong>Try this.</strong> ' + c.task
  $('pager').innerHTML =
    '<button id="back">' +
    icon('arrow') +
    'Previous</button><button id="next">' +
    (chapters[step + 1]?.label || 'Back to layers') +
    icon('arrow') +
    '</button>'
  $('back').disabled = step === 0
  $('back').onclick = () => open(step - 1)
  $('next').onclick = () => open((step + 1) % chapters.length)
  $('detailTitle').textContent = 'Under the surface   /   ' + c.label
  $('notesGrid').innerHTML = c.notes
    .map(([title, body]) => '<section><h3>' + title + '</h3>' + body + '</section>')
    .join('')
  controls(c.slug, state, presets[id], stats, change)
  showCode()
  syncView()
  if (scrollY > $('chapters').offsetTop) $('chapters').scrollIntoView()
}

$('resetChapter').onclick = () => open(step, true)
$('play').onclick = () => play(!playing)
$('timeline').oninput = (e) => seek(+e.target.value)
$('previous').onclick = () => seek(time - 1 / 24)
$('forward').onclick = () => seek(time + 1 / 24)
$('view').onchange = (e) => {
  state.view = +e.target.value
  if (!state.view) state.split = false
  syncView()
}
$('compare').onclick = () => {
  if (!state.view) state.view = 1
  state.split = !state.split
  syncView()
}
$('splitter').oninput = (e) => {
  state.divider = +e.target.value / 100
  screen.style.setProperty('--split', e.target.value + '%')
  dirty = true
}
$('preset').onchange = (e) => {
  id = +e.target.value
  open(step)
}
$('expand').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await $('viewer').requestFullscreen()
  } catch {
    $('viewer').classList.toggle('wide')
    change()
  }
}
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (e.key === 'Escape') $('viewer').classList.remove('wide')
  if (e.target.matches('select,input,summary,button:focus-visible')) return
  if (e.code === 'Space') {
    e.preventDefault()
    play(!playing)
  }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault()
    seek(time + (e.key === 'ArrowRight' ? 1 : -1) / 24)
  }
})
for (const el of [canvas, $('marker'), $('trace')]) {
  function pick(e) {
    const trace = el === $('trace')
    const r = (trace ? el : canvas).getBoundingClientRect()
    place((e.clientX - r.left) / r.width, trace ? y : (e.clientY - r.top) / r.height)
  }
  el.onpointerdown = (e) => {
    el.setPointerCapture(e.pointerId)
    play(false)
    pick(e)
  }
  el.onpointermove = (e) => {
    if (el.hasPointerCapture(e.pointerId)) pick(e)
  }
}
$('marker').onkeydown = (e) => {
  const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key]
  if (!move) return
  e.preventDefault()
  e.stopPropagation()
  play(false)
  const n = e.shiftKey ? 10 : 1
  place(x + (n * move[0]) / canvas.width, y + (n * move[1]) / canvas.height)
}

// Snapshot the active experiment. The recipient gets a paused frame and the
// same probe, even if the person who copied the URL was watching it run.
function restore() {
  try {
    if (!args.has('setup')) return
    const data = JSON.parse(args.get('setup'))
    const slug = chapters[step].slug,
      s = study(chapters[step])
    if (!Number.isInteger(data.mask) || data.mask < 0 || data.mask > 15) return
    if (slug === 'motion' && ![1, 2, 4, 8].includes(data.mask)) return
    if (!Number.isInteger(data.view) || data.view < 0 || data.view > 6) return
    s.mask = data.mask
    s.view = data.view
    for (const key of ['split', 'linear', 'coupled', 'raw'])
      if (typeof data[key] === 'boolean') s[key] = data[key]
    if ([0, 540, 1080, 2160].includes(data.resolution)) s.resolution = data.resolution
    const size = data.size
    if (
      Array.isArray(size) &&
      size.length === 2 &&
      size.every(Number.isInteger) &&
      size[1] >= 540 &&
      size[1] <= 2160 &&
      size[0] <= 4096 &&
      size[0] >= size[1] &&
      size[0] <= size[1] * 2.2
    )
      s.size = size
    if (Number.isFinite(data.body)) s.body = clamp(data.body, 0, 4)
    if (Number.isFinite(data.divider)) s.divider = clamp(data.divider, 0.06, 0.94)
    const limits = {
      swellHeading: [-180, 180],
      direction: [-180, 180],
      swellSpread: [0, Math.PI / 3],
      spread: [0, 2.41],
      crossing: [0, Math.PI / 2],
      chop: [0, 2],
      crestFocus: [0, 1.5],
      baseRoughness2: [0.00005, 0.03],
      fogReach: [0, 0.5],
      softness: [-2, 2],
      lensBlur: [0, 2],
      aperture: [0, 1.8],
      focus: [0, 300],
      blur: [0, 2],
      glow: [0, 3],
      vignette: [0, 2],
      exposure: [0.4, 1.65],
    }
    for (const [k, bounds] of Object.entries(limits)) {
      if (Number.isFinite(data.edits?.[k])) s.edits[k] = clamp(data.edits[k], ...bounds)
    }
    if (Number.isFinite(data.x) && Number.isFinite(data.y)) place(data.x, data.y)
    if ([0.1, 0.25, 0.5, 1].includes(data.rate)) $('rate').value = data.rate
    store.set(key(), s)
  } catch {
    /* Ignore malformed shared settings. */
  }
}
let messageTimer
$('share').onclick = async () => {
  const link = new URL(location.href)
  link.search = new URLSearchParams({
    step: chapters[step].slug,
    preset: id ? 'sunset' : 'daytime',
    t: String(time),
    paused: '1',
    setup: JSON.stringify({ ...state, x, y, size: [canvas.width, canvas.height], rate: +$('rate').value }),
  })
  const message = $('shareResult')
  clearTimeout(messageTimer)
  message.replaceChildren()
  try {
    await navigator.clipboard.writeText(link.href)
  } catch {
    const field = document.createElement('input')
    field.value = link.href
    field.readOnly = true
    message.textContent = 'Copy the link to this setup'
    message.append(field)
    field.select()
    if (!document.execCommand('copy')) {
      field.onblur = () => message.replaceChildren()
      return
    }
  }
  message.textContent = 'Link copied with settings and paused frame'
  messageTimer = setTimeout(() => message.replaceChildren(), 2700)
}

function draw() {
  const p = surface(presets[id], chapters[step].slug, state)
  if (needSpectrum) {
    stats = measure({ ...presets[id], ...state.edits })
    drawRoses(stats)
    refreshScale()
    needSpectrum = false
  }
  const ratio = canvas.clientWidth / Math.max(canvas.clientHeight, 1)
  const requested =
    state.resolution || Math.min(1080, Math.max(540, Math.round(canvas.clientHeight * devicePixelRatio)))
  const fixed = state.size && !document.fullscreenElement && !$('viewer').classList.contains('wide')
  const h = fixed ? state.size[1] : Math.min(requested, Math.floor(4096 / ratio))
  const w = fixed ? state.size[0] : Math.max(1, Math.round(h * ratio))
  if (!row || row.length !== w * 4) {
    row = new Float32Array(w * 4)
    colorRow = new Float32Array(w * 4)
  }
  sim.render(time, { ...p, heightRange: range }, { width: w, height: h })
  if ($('resolution'))
    $('resolution').textContent =
      'Drawing ' +
      w +
      ' × ' +
      h +
      ' pixels, displayed at ' +
      canvas.clientWidth +
      ' × ' +
      canvas.clientHeight +
      '.'
  $('viewInfo').textContent =
    (id ? 'Sunset' : 'Daytime') + '  /  ' + w + ' × ' + h + (chapters[step].slug === 'camera' ? '\nFixed view  ·  Through the lens' : '\nFixed view  ·  Water shader output')
  $('timeline').value = time
  progress($('timeline'))
  $('time').textContent = time.toFixed(2) + ' s'
  if (chapters[step].slug === 'motion') motion(time, state.mask, presets[id])
  dirty = false
}
function tick(now) {
  if (playing && last) {
    time += Math.min(0.1, (now - last) / 1000) * Number($('rate').value)
    if (time >= 30) seek(30)
    dirty = true
  }
  last = now
  if (dirty) draw()
  // Read only a single row. Skipping readbacks between samples leaves the
  // interactive viewport free to run at the display refresh rate.
  if (needRow || (playing && now - lastRead >= 66)) {
    const angles = $('fresnelPlot') ? colorRow : null
    sim.readSection(Math.min(canvas.height - 1, Math.floor(y * canvas.height)), row, angles)
    profile(row, x, state.view, range, angles)
    needRow = false
    lastRead = now
  }
}
function loop(now) {
  try {
    tick(now)
    $('progress').hidden = true
    requestAnimationFrame(loop)
  } catch (e) {
    fail(e)
  }
}
function fail(e) {
  console.error(e)
  $('progress').textContent = 'The live surface could not start. ' + e.message
  $('progress').hidden = false
}
restore()
place(x, y)
open(step)
play(playing)
new ResizeObserver(() => {
  dirty = needRow = true
}).observe(canvas)
document.addEventListener('visibilitychange', () => {
  last = 0
})
canvas.onwebglcontextlost = (e) => {
  e.preventDefault()
  fail(new Error('Graphics context lost. Reload the page to resume.'))
}
createOcean(canvas, { inspect: true })
  .then((renderer) => {
    sim = renderer
    requestAnimationFrame(loop)
  })
  .catch(fail)
