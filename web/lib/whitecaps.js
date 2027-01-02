// How much of the sea breaks in a wind, and where its foam comes from (froth.glsl).
import { N, bandTiles } from './spectrum.js'

// Share of the sea under whitecaps in a wind of so many metres per second, measured from
// ships (Callaghan et al. 2008). Below 7 knots no crest breaks.
export const whitecapCover = (wind) =>
  wind < 10.2 ? 3.18e-5 * Math.max(0, wind - 3.7) ** 3 : Math.min(0.25, 4.82e-6 * (wind + 1.98) ** 3)

// How strongly a band of waves presses the surface together, as a root mean square.
function press(data, c, tile) {
  const first = 4 * N * N * c, step = tile / N, unit = (2 * Math.PI) / tile
  let all = 0
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const n = first + 4 * (i + N * j), e = data[n] * data[n] + data[n + 1] * data[n + 1]
      if (!e) continue
      // The maps only hold part of the slope of their finest waves.
      const k = Math.hypot(i >= N / 2 ? i - N : i, j >= N / 2 ? j - N : j) * unit
      all += 0.5 * e * (Math.sin(Math.min(1.6, k * step)) / step) ** 2
    }
  return Math.sqrt(all)
}
export const pressing = (data, p) => [0, 2].map((c) => press(data, c, bandTiles(p)[c]))

// How many standard deviations a crest has to stand out to belong to this share of the sea.
function rarity(share) {
  // Hastings' formula for the tail of the normal distribution (Abramowitz & Stegun 26.2.23).
  const q = Math.sqrt(-2 * Math.log(Math.min(0.4, share)))
  return q - (2.515517 + 0.802853 * q + 0.010328 * q * q) / (1 + 1.432788 * q + 0.189269 * q * q + 0.001308 * q ** 3)
}
// crest.glsl draws the water together at the crests, up to the point where it would fold. That
// is where waves break, so it counts for how hard `z` standard deviations press.
function sharpened(rms, focus, z) {
  const x = Math.min(1, Math.max(0, (0.75 * z * rms - 0.18) / 0.2))
  return rms * (1 + 0.5 * focus * (1 - x * x * (3 - 2 * x)))
}
const calm = { capCover: 0, capLimit: 1, capSpread: 1, capSpan: 0, capAge: 0, capGrain: 1, capRun: [0, 0], capRunLong: 0, capStreak: 0 }
// What the shaders need to know. `pressed` is the result of pressing() for this sea.
export function whitecapState(p, pressed) {
  const cover = Math.min(0.5, (p.whitecaps ?? 1) * whitecapCover(p.windSpeed ?? 0))
  if (!(cover > 0)) return calm
  // The share of crests that break now. Their trails add to it, the more of them the more. This
  // is fitted to how white the sea then is from above, for waves of 4 to 100 m.
  const rare = rarity(0.32 * cover ** 0.65)
  const spread = Math.hypot((p.chop ?? 0) * sharpened(pressed[0], p.crestFocus ?? 0, rare), sharpened(pressed[1], p.swellSharp ?? 0, rare))
  if (!(spread > 0.01)) return calm
  // Breaking crests run a little slower than the dominant waves (Gemmrich et al. 2008).
  const speed = (length) => 0.8 * Math.sqrt((9.81 * length) / (2 * Math.PI))
  const heading = (p.direction * Math.PI) / 180 + 0.274, run = speed(p.peak)
  // A look that took in a whole wave would always find a crest. Foam of larger breakers lasts longer.
  const span = (0.4 * p.peak) / run
  return {
    capCover: cover,
    capLimit: spread * rare,
    capSpread: spread,
    // One look back along the trail, how much harder a crest had to break for each second since,
    // and how finely the trail is torn.
    capSpan: span,
    capAge: (0.3 * spread) / span,
    capGrain: Math.min(0.6, 1 / (0.14 * p.peak)),
    capRun: [run * Math.sin(heading), run * Math.cos(heading)],
    capRunLong: speed(p.wavelength),
    capStreak: Math.min(1, Math.max(0, (p.windSpeed - 13) / 12)) * Math.min(1, p.whitecaps ?? 1),
  }
}
