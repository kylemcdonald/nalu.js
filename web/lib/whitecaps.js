// How much of the sea breaks in a wind, and where its foam comes from (froth.glsl).
import { N, bandTiles } from './spectrum.js'
import { MOMENTS } from './foam.js'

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
const calm = { capCover: 0, capLimit: 1, capLip: 1, capSpread: 1, capSwell: 0, capAge: 0, capDecay: 1, capStep: 1, moments: 0, capGrain: 1, capRun: [0, 0], capRunLong: 0, capStreak: 0 }
// What the shaders need to know. `pressed` is the result of pressing() for this sea.
export function whitecapState(p, pressed) {
  const cover = Math.min(0.5, (p.whitecaps ?? 1) * whitecapCover(p.windSpeed ?? 0))
  if (!(cover > 0)) return calm
  // The share of the water on which a crest breaks hard enough at any one time to leave foam,
  // fitted to how white the sea then is from above, for waves of 1 to 100 m.
  const rare = rarity(0.045 * pressed.length ** 0.25 * cover)
  const spread = Math.hypot(pressedBy(pressed.wind, p.crestFocus ?? 0, p.chop ?? 0, rare), pressedBy(pressed.swell, p.swellSharp ?? 0, 1, rare))
  if (!(spread > 0.01)) return calm
  const speed = (length) => Math.sqrt((9.81 * length) / (2 * Math.PI))
  // Breaking crests run a little slower than their waves (Gemmrich et al. 2008).
  const heading = (p.direction * Math.PI) / 180 + 0.274, run = 0.8 * speed(pressed.length)
  // Once a crest has passed, its foam shrinks to a third in about 4 s (Monahan et al. 1982;
  // Randolph et al. 2017), in 1.4 to 4.8 s from sea to sea (Callaghan et al. 2012), and that of
  // larger breakers lasts longer. Here it takes 1.4 s for waves of 5 m, 2.1 s for 18 m, 3.1 s for 60 m.
  const period = pressed.length / speed(pressed.length), decay = Math.min(6, 3.1 + period)
  // Moments have to lie close enough that a crest only runs on from one to the next. Short waves
  // rise and sink again so soon that their foam is followed for less long instead.
  const life = 2.4 * decay, step = Math.max(period / 9, Math.min(period / 8, life / (MOMENTS - 1))), moments = Math.min(MOMENTS, 1 + Math.ceil(life / step))
  return {
    capCover: cover,
    capLimit: spread * rare,
    // A crest turns white a little before it breaks hard enough to leave lasting foam.
    capLip: spread * (rare - 0.35),
    capSpread: spread,
    capSwell: pressed.swell,
    // Crests break the less often the harder, e times for each `spread / rare` more. With a steady
    // loss of strength the area of the foam thus falls by the same share every second. Most of
    // the loss is left to the holes and the draining in froth.glsl.
    capAge: spread / (6 * rare * decay),
    capDecay: decay,
    capStep: step,
    moments,
    // How finely foam is torn.
    capGrain: Math.min(2, 1 / (0.16 * pressed.length)),
    capRun: [run * Math.sin(heading), run * Math.cos(heading)],
    capRunLong: speed(p.wavelength),
    capStreak: Math.min(1, Math.max(0, (p.windSpeed - 13) / 12)) * Math.min(1, p.whitecaps ?? 1),
  }
}
