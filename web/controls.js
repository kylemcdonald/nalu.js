import { icon } from './icons.js'
import { flashesAllowed } from './lib/nalu.js'

const pct = (x) => Math.round(x * 100) + '%'
const deg = (x) => +x.toFixed(1) + '°'
const angle = (radians) => deg(Math.round((radians * 180) / Math.PI))
const radiansPerTick = {
  swellSpread: Math.PI / 180,
  trainSpread: Math.PI / 180,
  spread: Math.PI / 180,
  rippleSpread: Math.PI / 180,
  crossing: Math.PI / 360,
}
const waterSections = { swellOnly: 'Swells', waves: 'Surface waves', ripples: 'Ripples', windSpeed: 'Wind', rain: 'Rain' }
const meters = (x) => +x.toFixed(2) + ' m'
export const knots = speed => (speed * 3600 / 1852).toFixed(1) + ' kn'
export const focalMin = 330, focalMax = 2300
export const fieldOfView = (focal) => ((2 * Math.atan(480 / focal) * 180) / Math.PI).toFixed(1) + '°'
// A logarithmic scale gives the near end of the lens finer control.
export const focusText = (x) => (x === 0 ? '∞' : x.toFixed(x < 10 ? 2 : 1) + ' m')
export const focusTick = (x) =>
  x === 0 ? 1000 : Math.min(999, Math.round((1000 * Math.log(x * 10)) / Math.log(3000)))
export const focusDistance = (v) => (v === 1000 ? 0 : +(0.1 * 3000 ** (v / 1000)).toFixed(2))
const hints = {
  swellOnly: 'Hide waves and ripples. Set swell spread to 0° for parallel swells.',
  followBoat: 'Drag to orbit. Turn off to fly freely over the wake.',
}
const fields = [
  [
    ['swellOnly', 'Swells only', 'switch'],
    ['swell', 'Swell strength', 0, 0.13, 0.001, pctSlope],
    ['wavelength', 'Swell length', 4, 40, 0.5, meters],
    ['swellWidth', 'Length variation', 0.1, 0.6, 0.01, (x) => '×' + Math.exp(x).toFixed(2)],
    ['swellSharp', 'Swell sharpness', 0, 1.5, 0.01, (x) => x.toFixed(2)],
    ['swellHeading', 'Swell direction', -180, 180, 1, deg],
    ['swellSpread', 'Swell spread', 0, 60, 1, angle],
    ['waves', 'Surface waves', 0, 0.14, 0.001, pctSlope],
    ['swellDrift', 'Swell transport', 0, 1.25, 0.01, pct],
    ['peak', 'Dominant wavelength', 0.3, 5, 0.01, meters],
    ['direction', 'Wave direction', -180, 180, 1, deg],
    ['spread', 'Wave spread', 0, 138, 1, angle],
    ['crossing', 'Crossing angle', 0, 180, 1, (x) => angle(2 * x)],
    ['crestFocus', 'Crest focusing', 0, 1.5, 0.01, pct],
    ['chop', 'Crest sharpness', 0, 2, 0.01, (x) => x.toFixed(2)],
    ['crestAir', 'Air in crests', 0, 1, 0.01, pct],
    ['trainSlope', 'Cross sea', 0, 0.06, 0.001, pctSlope],
    ['trainLength', 'Cross sea length', 6, 60, 0.1, meters],
    ['trainHeading', 'Cross sea direction', -180, 180, 1, deg],
    ['trainSpread', 'Cross sea spread', 0, 65, 1, angle],
    ['trainWidth', 'Length variation', 0.1, 0.8, 0.01, (x) => '×' + Math.exp(x).toFixed(2)],
    ['ripples', 'Fine ripples', 0, 0.14, 0.001, pctSlope],
    ['rippleLength', 'Ripple wavelength', 0.05, 0.6, 0.01, (x) => Math.round(x * 100) + ' cm'],
    ['rippleSpread', 'Ripple spread', 17, 180, 1, angle],
    ['rippleFocus', 'Ripple crest focusing', 0, 1.5, 0.01, pct],
    ['rippleChop', 'Ripple sharpness', 0, 2, 0.01, (x) => x.toFixed(2)],
    ['tail', 'Short-wave tail', 0, 0.2, 0.001, pctSlope],
    ['tailTilt', 'Tail tilt', -1, 1.5, 0.01, (x) => x.toFixed(2)],
    ['tailCut', 'Tail ends at', 0.01, 0.3, 0.005, (x) => Math.round(x * 100) + ' cm'],
    ['capillaryStrength', 'Capillary waves', 0, 0.09, 0.001, pctSlope],
    ['advection', 'Ripple drift', -0.5, 1, 0.01, pct],
    ['rippleStrain', 'Ripple compression', 0, 3.2, 0.01, (x) => x.toFixed(2)],
    ['windSpeed', 'Wind speed', 0, 30, 0.1, knots],
    ['whitecaps', 'Whitecaps', 0, 2, 0.01, pct],
    ['spray', 'Spray', 0, 2, 0.01, pct],
    ['rain', 'Rain', 0, 60, 0.5, (x) => x.toFixed(x < 10 ? 1 : 0) + ' mm/h'],
    ['lightning', 'Lightning', 0, 12, 0.5, (x) => x.toFixed(1) + ' /min'],
  ],
  null, // Sky controls are built by sky-panel.js.
  [
    ['focal', 'Field of view at 16∶9', focalMin, focalMax, 1, fieldOfView],
    ['lensBlur', 'Lens softness', 0, 2, 0.01, pct],
    ['aperture', 'Defocus', 0, 1.8, 0.01, pct],
    ['focus', 'Focus distance', 0, 1000, 1, focusText],
    ['blur', 'Motion blur', 0, 2, 0.01, (x) => Math.round(x * 180) + '°'],
    ['vignette', 'Vignette', 0, 2, 0.01, pct],
    ['rate', 'Simulation speed', 0, 1, 0.01, (x) => x.toFixed(2) + '×'],
  ],
  [
    ['showBoat', 'Show boat', 'switch'],
    ['followBoat', 'Follow boat', 'switch'],
    ['motorSpeed', 'Top speed', 0, 15, 0.1, knots],
    ['foam', 'Wake foam', 0, 2, 0.01, pct],
    ['foamLifetime', 'Foam persistence', 0, 8, 0.1, (x) => x.toFixed(1) + ' s'],
    ['wakeTurbulence', 'Wake turbulence', 0, 2, 0.01, pct],
    ['wakeWidth', 'Wake width', 0.5, 1.8, 0.01, pct],
    ['wakeHeight', 'Wave height', 0, 2, 0.01, pct],
    ['breaking', 'Breaking', 0, 2, 0.01, pct],
    ['immersion', 'Hull immersion', 0, 0.43, 0.005, (x) => Math.round(x * 100) + ' cm'],
    ['heel', 'Heel', -15, 20, 0.5, deg],
  ],
]
function boatPicker(p, onChange) {
  const row = document.createElement('div')
  row.className = 'boatPicker'
  row.setAttribute('role', 'group')
  row.setAttribute('aria-label', 'Boat type')
  const name = document.createElement('strong')
  row.append(name)
  const models = [
    ['sailboat', 'Sailboat', 'sail', 'Cape Dory 27'],
    ['speedboat', 'Speedboat', 'motor', 'Yamaha 23 · Enduro 40'],
  ]
  function update() {
    for (const button of row.querySelectorAll('button')) {
      const selected = (button.dataset.boat === 'speedboat') === p.motorBoat
      button.setAttribute('aria-pressed', selected)
      if (selected) name.textContent = button.title
    }
  }
  for (const [type, label, symbol, model] of models) {
    const button = document.createElement('button')
    button.dataset.boat = type
    button.title = model
    button.setAttribute('aria-label', label)
    button.innerHTML = icon(symbol)
    button.onclick = () => {
      onChange('boat', type)
      update()
    }
    row.append(button)
  }
  update()
  return row
}
function pctSlope(x) {
  return (x * 100).toFixed(1) + '%'
}
export function fillBar(el) {
  el.style.setProperty('--value', (100 * (el.value - el.min)) / (el.max - el.min) + '%')
}
export function updateRange(input, value, text) {
  input.value = value
  input.setAttribute('aria-valuetext', text)
  input.closest('label').querySelector('output').value = text
  fillBar(input)
}
export function buildOptions(container, tab, p, onChange, pickFocus, changeSpeed) {
  container.replaceChildren()
  let section
  const shortWaves = [], hull = []
  if (tab === 3) container.append(boatPicker(p, onChange))
  function updateBands() {
    for (const slider of shortWaves) slider.disabled = p.swellOnly
    for (const slider of hull) slider.disabled = !p.showBoat
  }
  for (const [key, label, range, max, step, display] of fields[tab]) {
    if (tab === 0 && waterSections[key]) {
      section = waterSections[key]
      const heading = document.createElement('h3')
      heading.textContent = section
      container.append(heading)
    }
    const group = document.createElement('label')
    const wrapper = document.createElement('span')
    wrapper.className = 'row'
    wrapper.textContent = label
    const input = document.createElement('input')
    input.id = 'opt-' + key
    if (['Surface waves', 'Ripples', 'Wind'].includes(section)) shortWaves.push(input)
    if (tab === 3 && key !== 'showBoat') hull.push(input)
    if (key === 'motorSpeed') input.title = 'On the figure eight, the boat reaches this speed at the crossing and slows through turns.'
    if (key === 'foamLifetime') input.title = 'How slowly bubbles fade after a crest passes. At zero, only fresh foam remains.'
    if (key === 'wakeTurbulence')
      input.title = 'Controls the choppy surface and fine bumps in the foam. Set to 0% to see the underlying crests.'
    if (key === 'swellSpread')
      input.title = 'At 0° all swell components travel in exactly the same direction.'
    if (key === 'swellWidth')
      input.title = 'Multiply or divide the central length by this factor for one standard deviation.'
    if (key === 'crestAir') input.title = 'Bubbles under steep crests. They light up when the sun stands behind the wave.'
    if (key === 'swellSharp') input.title = 'Narrows the crests of the swell and flattens its troughs.'
    if (key === 'lensBlur')
      input.title = 'Blurs the whole picture. 0% is the render as drawn, 100% applies the full lens filter.'
    if (key === 'vignette') input.title = 'Darkening towards the corners. 100% uses the preset falloff.'
    if (key === 'swellDrift')
      input.title = 'How much the swell’s horizontal motion carries the shorter waves.'
    if (key === 'trainSlope')
      input.title = 'A second wave system crossing the primary swell. Set to zero to isolate the other waves.'
    if (key === 'windSpeed')
      input.title = 'Breaks the crests into foam, from 7 knots up. The waves keep their own height.'
    if (key === 'whitecaps') input.title = 'Foam on breaking crests, as a share of what ships have measured in such a wind.'
    if (key === 'spray') input.title = 'Torn off breaking crests, from a wind of 21 knots up.'
    if (key === 'rain') input.title = 'Drizzle is below 2 mm an hour, heavy rain above 8 and a downpour above 30.'
    if (key === 'lightning') {
      input.title = flashesAllowed() ? 'Soft flashes inside distant clouds.' : 'Off, because your system asks for reduced motion.'
      input.disabled = !flashesAllowed()
    }
    if (key === 'crossing') input.title = 'Angle between the two groups of wind waves.'
    if (key === 'spread') input.title = 'Spread around each wind-wave direction. Shorter waves scatter more.'
    if (key === 'rippleSpread') input.title = 'Spread of the ripples around the wave direction. At 180° they travel equally in all directions.'
    group.append(wrapper)
    if (range === 'switch') {
      input.type = 'checkbox'
      input.setAttribute('aria-label', label)
      input.setAttribute('role', 'switch')
      input.checked = p[key]
      group.className = 'switchOption'
      wrapper.append(input)
      if (hints[key]) {
        const hint = document.createElement('small')
        hint.textContent = hints[key]
        group.append(hint)
      }
      input.onchange = () => {
        p[key] = input.checked
        updateBands()
        onChange(key)
      }
      container.append(group)
      continue
    }
    const val = document.createElement('output')
    function show() {
      fillBar(input)
      val.value = display(p[key])
      input.setAttribute('aria-valuetext', val.value)
    }
    Object.assign(input, { type: 'range', min: range, max, step })
    wrapper.append(val)
    group.append(input)
    if (key === 'focal') input.style.direction = 'rtl'
    const scale = radiansPerTick[key] ?? 1
    input.value = key === 'focus' ? focusTick(p[key]) : p[key] / scale
    show()
    input.oninput = () => {
      if (key === 'motorSpeed') changeSpeed(+input.value)
      else p[key] = key === 'focus' ? focusDistance(+input.value) : +input.value * scale
      show()
      onChange()
    }
    if (key === 'focus') {
      const pick = document.createElement('button')
      pick.id = 'pickFocus'
      pick.textContent = 'Pick focus'
      pick.title = 'Select a point in the scene, or press G for the center'
      pick.onclick = pickFocus
      const control = document.createElement('div')
      control.className = 'focusControl'
      control.append(group, pick)
      container.append(control)
    } else container.append(group)
  }
  updateBands()
  container.scrollTop = 0
}
