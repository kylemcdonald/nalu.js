// The adjustable parts of the sky, shared by the demo and the guide.
// [key, label, min, max, unit, digits, curve]; curve 'log' spreads small values out.
export const groups = {
  'Sun & air': [
    ['Sun', [
      ['sunElevation', 'Sun height', -60, 90, '°', 1],
      ['sunAzimuth', 'Sun bearing', -180, 180, '°', 0],
    ]],
    ['Air', [
      ['haze', 'Haze', 0.002, 1, '', 3, 'log', 'Optical depth of the salt and dust in the air'],
      ['hazeForward', 'Haze glow around the sun', 0.4, 0.92, '', 2],
      ['hazeColour', 'Haze color', 0, 2.2, '', 2, , 'High: fine particles and blue haze. Low: coarse and white'],
      ['hazeHeight', 'Haze depth', 0.3, 4, 'km', 2, 'log'],
      ['ozone', 'Ozone', 0, 2, '×', 2, , 'Keeps twilight blue overhead'],
    ]],
  ],
  'Night': [
    ['night', 'Night sky', [
      ['stars', 'Stars', 0, 3, '×', 2],
      ['milky', 'Milky Way', 0, 4, '×', 2],
    ]],
  ],
  'High ice': [
    ['ice', 'Cirrus', [
      ['iceDepth', 'Thickness of streaks', 0.01, 1.5, '', 3, 'log'],
      ['iceVeil', 'Thickness of veil', 0.001, 0.8, '', 3, 'log'],
      ['iceCover', 'Cover', 0, 1.2, '', 2],
      ['icePatch', 'Patchiness', 0.1, 1.4, '', 2],
      ['iceContrast', 'Contrast', 0.6, 2.6, '', 2],
      ['iceFine', 'Fine threads', 0, 1, '', 2],
    ]],
    ['Wind shear', [
      ['iceHeading', 'Streak direction', -180, 180, '°', 0],
      ['iceTrail', 'Trail length', 2, 30, 'km', 1, 'log'],
      ['iceBend', 'Bend', 0, 2.4, '', 2],
      ['iceWind', 'Drift speed', 0, 60, 'm/s', 0],
      ['iceWindTo', 'Drift toward', -180, 180, '°', 0],
    ]],
    ['Crystals', [
      ['iceForward', 'Glow around the sun', 0.7, 0.985, '', 3],
      ['iceHalo', '22° halo', 0, 1.5, '', 2],
      ['contrails', 'Contrails', 0, 2, '×', 2],
    ]],
  ],
  'Clouds': [
    ['low', 'Low clouds', [
      ['lowCover', 'Cover', 0.05, 1.4, '', 2],
      ['lowBase', 'Base height', 0.3, 4, 'km', 2, 'log'],
      ['lowThick', 'Depth', 0.1, 3, 'km', 2, 'log'],
      ['lowDense', 'Density', 4, 120, '/km', 0, 'log'],
      ['lowCell', 'Cell size', 0.12, 4, 'km', 2, 'log'],
      ['lowTower', 'Towering', 0, 1, '', 2, , 'Low: a flat deck. High: separate towers'],
      ['lowSoft', 'Softness', 0.1, 1.3, '', 2],
      ['lowFray', 'Fraying', 0, 1.2, '', 2, , 'How far noise eats into the edges'],
      ['lowWisp', 'Wispiness', -0.6, 1, '', 2, , 'Low: round billows. High: torn vapour'],
      ['lowLife', 'Life of a cell', 4, 90, 'min', 0, 'log', 'How quickly clouds grow and fade. Speed up time to see it'],
      ['lowBillow', 'Billow size', 0.2, 4, 'km', 2, 'log'],
      ['lowPatch', 'Clumping', 0, 1, '', 2],
      ['lowPatchSize', 'Clump size', 2, 50, 'km', 0, 'log'],
      ['lowWind', 'Wind', 0, 30, 'm/s', 1],
      ['lowWindTo', 'Wind toward', -180, 180, '°', 0],
    ]],
    ['Edge of the deck', [
      ['edgeAt', 'Distance to edge', -90, 90, 'km', 0],
      ['edgeBearing', 'Bearing of edge', -180, 180, '°', 0],
      ['edgeWave', 'Raggedness', 0.3, 25, 'km', 1, 'log'],
      ['lowReach', 'Reach of deck', 5, 200, 'km', 0, 'log'],
    ]],
    ['sheet', 'Overcast sheet', [
      ['sheetDepth', 'Thickness', 1, 90, '', 1, 'log', 'Optical depth. The sun disappears near 10'],
      ['sheetVary', 'Unevenness', 0, 1.6, '', 2],
      ['sheetSize', 'Size of folds', 0.8, 25, 'km', 1, 'log'],
      ['sheetBreak', 'Breaks', 0, 1, '', 2],
      ['sheetHeight', 'Height', 1.5, 7, 'km', 1],
    ]],
    ['Shade', [
      ['shafts', 'Shade in the air', 0, 1, '×', 2, , 'How much the clouds darken the air beneath them'],
    ]],
  ],
  'Camera': [
    ['Recording', [
      ['response', 'Camera', [[4, 'Plain, neutral'], [1, 'Sony, HLG'], [2, 'Sony, Rec.709 look'], [3, 'Drone']]],
      ['exposure', 'Exposure', -11, 5, 'stops', 2],
      ['follow', 'Follow the light', 0, 1, '×', 2, , 'Opens the lens as the sky darkens when you move the sun'],
      ['warmth', 'White balance', -1.4, 1.4, '', 2],
      ['tint', 'Tint', -0.8, 0.8, '', 2],
      ['blueHue', 'Hue of blue', -0.2, 0.3, '', 2, , 'Violet to the left, cyan to the right'],
      ['colour', 'Saturation', 0, 2, '×', 2],
      ['falloff', 'Dark corners', 0, 0.5, '', 2],
    ]],
    ['Lens', [
      ['glare', 'Glare from the sun', 1e-6, 0.03, '', 5, 'log'],
      ['glareWidth', 'Glare core', 0.003, 0.2, '', 3, 'log'],
    ]],
    ['Placeholder sea', [
      ['seaRough', 'Roughness', 0.04, 0.35, '', 2],
      ['seaWaves', 'Waves', 0, 2, '×', 2],
    ]],
  ],
}
export function range(spec) {
  const [, , lo, hi, , , curve] = spec
  return {
    toSlider: (v) => (curve === 'log' ? Math.log(Math.max(v, lo) / lo) / Math.log(hi / lo) : (v - lo) / (hi - lo)),
    toValue: (u) => (curve === 'log' ? lo * (hi / lo) ** u : lo + u * (hi - lo)),
  }
}
export const label = ([, , , , unit, digits], v) => {
  const n = digits > 3 && Math.abs(v) < 0.001 && v ? v.toExponential(1) : Number(v).toFixed(digits)
  return n.replace('-', '−') + (unit === '°' || unit === '×' ? unit : unit && ' ' + unit)
}
// Build one slider row. `get` and `set` reach the value being edited.
export function slider(spec, get, set) {
  const row = document.createElement('label')
  row.className = 'slide'
  const top = document.createElement('span'),
    name = document.createElement('span'),
    out = document.createElement('output'),
    input = document.createElement('input')
  name.textContent = spec[1]
  if (spec[7]) row.title = spec[7]
  top.append(name, out)
  Object.assign(input, { type: 'range', min: 0, max: 1, step: 0.0005 })
  input.setAttribute('aria-label', spec[1])
  const { toSlider, toValue } = range(spec)
  const show = () => {
    const v = get()
    out.textContent = label(spec, v)
    input.value = toSlider(v)
    input.style.setProperty('--at', 100 * input.value + '%')
    input.setAttribute('aria-valuetext', out.textContent)
  }
  input.oninput = () => {
    set(toValue(+input.value))
    out.textContent = label(spec, get())
    input.style.setProperty('--at', 100 * input.value + '%')
  }
  row.append(top, input)
  row.show = show
  show()
  return row
}
