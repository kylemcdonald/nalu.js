import { N, bandTiles, microTile, microPeak, angularFrequency, spectrum } from './lib/spectrum.js'

export const bands = [
  { name: 'Swells', key: 'swell', index: 2, color: '#13766c' },
  { name: 'Wind waves', key: 'waves', index: 0, color: '#527fc5' },
  { name: 'Ripples', key: 'ripples', index: 1, color: '#cc822b' },
  { name: 'Fine ripples', key: 'capillaryStrength', index: 3, color: '#9c638c' },
]
export const lengths = (p) => [p.wavelength, p.peak, p.rippleLength, microPeak]
export const distance = (m) =>
  m >= 1
    ? Number(m.toFixed(2)) + ' m'
    : m >= 0.01
      ? Number((100 * m).toFixed(1)) + ' cm'
      : Number((1000 * m).toPrecision(2)) + ' mm'
export function timing(lambda) {
  const k = (2 * Math.PI) / lambda,
    omega = angularFrequency(k)
  return { period: (2 * Math.PI) / omega, speed: omega / k }
}

// Use the same complex amplitudes as the rendering pass. A cosine with
// amplitude a contributes a²/2 to the phase-averaged height variance.
export function measure(p) {
  const data = spectrum(p)
  const tiles = [...bandTiles(p), microTile]
  const transforms = [-0.274, 0.49 - 0.274, (p.swellHeading * Math.PI) / 180, -0.92 - 0.274]
  return bands.map(({ index }) => {
    const angle = transforms[index],
      rose = new Float64Array(36)
    let height = 0,
      slope = 0
    for (let row = 0; row < N; row++)
      for (let col = 0; col < N; col++) {
        const offset = 4 * (col + row * N + index * N * N)
        if (!data[offset] && !data[offset + 1]) continue
        const x = col < N / 2 ? col : col - N,
          z = row < N / 2 ? row : row - N
        const h = 0.5 * (data[offset] ** 2 + data[offset + 1] ** 2)
        const power = h * (x * x + z * z) * ((2 * Math.PI) / tiles[index]) ** 2
        height += h
        slope += power
        const a = Math.atan2(x, z) + angle
        rose[(Math.round((18 * a) / Math.PI) + 72) % 36] += power
      }
    return { height, slope, rose }
  })
}

export function surface(base, slug, state) {
  const p = { ...base, ...state.edits, fineDrift: 0.68 }
  if (slug === 'crests') {
    if (state.linear) p.chop = p.crestFocus = 0
    if (!state.coupled)
      p.strainGain = p.waveStrain = p.rippleStrain = p.swellDrift = p.advection = p.fineDrift = 0
  }
  if (slug === 'shading') {
    p.bodyColor = p.bodyColor.map((v) => v * state.body)
  }
  if (slug === 'filter') p.rawSlopes = state.raw
  for (const [i, b] of bands.entries()) if (!(state.mask & (1 << i))) p[b.key] = 0
  // The short-wave tail belongs to the wind waves and the ripples, a part each.
  p.tailBands = (state.mask >> 1) & 3
  // Only the camera chapter looks through the lens.
  const camera =
    slug === 'camera'
      ? { throughLens: true }
      : { throughLens: false, lensBlur: 0, blur: 0, aperture: 0, glint: 0, glow: 0 }
  // The projection is stationary. Exclude the horizon, shutter, optical
  // blur and direct highlights so comparisons are all on the same surface.
  const focal = base.dusk ? 2110 : 1070
  const fly = { pitch: -Math.atan(281 / focal), yaw: 0, pos: [0, 0], height: 2.65, focal }
  return {
    ...p,
    camera: fly,
    focal,
    ...camera,
    rawSlopes: !!p.rawSlopes,
    fieldView: state.view,
    splitAt: state.split ? state.divider : 0,
  }
}

export function study(chapter) {
  const edits = chapter.slug === 'direction' ? { swellSpread: 0, swellHeading: 24, swell: 0.055 } : {}
  return {
    edits,
    mask: { direction: 1, motion: 2, crests: 2 }[chapter.slug] ?? 15,
    view: chapter.view ?? 0,
    split: !!chapter.split,
    divider: 0.51,
    linear: false,
    coupled: true,
    raw: false,
    body: 1,
    resolution: 0,
  }
}

export function heightScale(stats, mask) {
  // Give isolated centimetre and millimetre bands a usable color scale.
  const variance = stats.reduce((sum, v, i) => sum + (mask & (1 << i) ? v.height : 0), 0)
  const limit = Math.max(0.0001, 2.7 * Math.sqrt(variance))
  const step = 10 ** Math.floor(Math.log10(limit))
  return Math.ceil(limit / step) * step
}
