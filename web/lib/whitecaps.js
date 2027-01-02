// How much of the sea breaks in a wind, and where its foam comes from (froth.glsl).
import { N, bandTiles } from './spectrum.js'

// Share of the sea under whitecaps in a wind of so many metres per second, measured from
// ships (Callaghan et al. 2008). Below 7 knots no crest breaks.
export const whitecapCover = (wind) =>
  wind < 10.2 ? 3.18e-5 * Math.max(0, wind - 3.7) ** 3 : Math.min(0.25, 4.82e-6 * (wind + 1.98) ** 3)

// How strongly a band of waves presses the surface together, as a root mean square, and the mean
// length of the waves that do. Short waves press more than their height lets expect.
function press(data, c, tile) {
  const first = 4 * N * N * c, step = tile / N, unit = (2 * Math.PI) / tile
  let all = 0, turns = 0
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const n = first + 4 * (i + N * j), e = data[n] * data[n] + data[n + 1] * data[n + 1]
      if (!e) continue
      // The maps only hold part of the slope of their finest waves.
      const k = Math.hypot(i >= N / 2 ? i - N : i, j >= N / 2 ? j - N : j) * unit
      const part = 0.5 * e * (Math.sin(Math.min(1.6, k * step)) / step) ** 2
      all += part
      turns += part * k
    }
  return { rms: Math.sqrt(all), length: all > 0 ? (2 * Math.PI * all) / turns : 0 }
}
export function pressing(data, p) {
  const [wind, swell] = [0, 2].map((c) => press(data, c, bandTiles(p)[c]))
  return { wind: wind.rms, swell: swell.rms, length: wind.length || p.peak }
}

// How many standard deviations a crest has to stand out to belong to this share of the sea.
function rarity(share) {
  // Hastings' formula for the tail of the normal distribution (Abramowitz & Stegun 26.2.23).
  const q = Math.sqrt(-2 * Math.log(Math.min(0.4, share)))
  return q - (2.515517 + 0.802853 * q + 0.010328 * q * q) / (1 + 1.432788 * q + 0.189269 * q * q + 0.001308 * q ** 3)
}
// How hard waves press the water together where it is pressed `z` standard deviations. crest.glsl
// draws it together at the crests. The closer it is pressed, the less is left to press. Fitted to
// the maps of twelve seas, within 5 % for the strongest 3 % to 0.03 % of the water.
const pressedBy = (rms, focus, chop, z) => chop * rms * (1 + 0.31 * focus - 0.21 * chop * Math.min(0.5, z * rms))
const calm = { capCover: 0, capLimit: 1, capSpread: 1, capSpan: 0, capAge: 0, capGrain: 1, capRun: [0, 0], capRunLong: 0, capStreak: 0 }
// What the shaders need to know. `pressed` is the result of pressing() for this sea.
export function whitecapState(p, pressed) {
  const cover = Math.min(0.5, (p.whitecaps ?? 1) * whitecapCover(p.windSpeed ?? 0))
  if (!(cover > 0)) return calm
  // The share of the crests and trails that counts as white, fitted to how white the sea then is
  // from above, for waves of 2 to 100 m.
  const rare = rarity((1.4 * cover) / (1 + 11 * cover))
  const spread = Math.hypot(pressedBy(pressed.wind, p.crestFocus ?? 0, p.chop ?? 0, rare), pressedBy(pressed.swell, p.swellSharp ?? 0, 1, rare))
  if (!(spread > 0.01)) return calm
  // Breaking crests run a little slower than their waves (Gemmrich et al. 2008).
  const speed = (length) => 0.8 * Math.sqrt((9.81 * length) / (2 * Math.PI))
  const heading = (p.direction * Math.PI) / 180 + 0.274, run = speed(pressed.length)
  // A look that took in a whole wave would always find a crest. Foam of larger breakers lasts longer.
  const span = (0.45 * pressed.length) / run
  return {
    capCover: cover,
    capLimit: spread * rare,
    capSpread: spread,
    // One look back along the trail, how much harder a crest had to break for each second since,
    // and how finely the trail is torn.
    capSpan: span,
    capAge: (0.9 * spread) / span,
    capGrain: Math.min(0.6, 1 / (0.16 * pressed.length)),
    capRun: [run * Math.sin(heading), run * Math.cos(heading)],
    capRunLong: speed(p.wavelength),
    capStreak: Math.min(1, Math.max(0, (p.windSpeed - 13) / 12)) * Math.min(1, p.whitecaps ?? 1),
  }
}
