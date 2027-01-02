// Rain and lightning. Like everything here they follow from the time alone.
// Evenly spread numbers from 0 to 1 that differ for every whole number n.
function chance(n, k) {
  let h = Math.imul(n ^ Math.imul(k + 1, 0x9e3779b1), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32
}

// What rain takes from a beam of light, per kilometre, by how many millimetres fall in an hour
// (Carbonneau and Wisely 1998: 1.076 R^(2/3) dB/km).
export const rainFog = (rain) => 0.2478 * Math.max(0, rain) ** (2 / 3)

// Every size of box that holds drops, and the time after which they fall the same way again.
export const RAIN_BOXES = [8, 24], RAIN_SPAN = 48, RAIN_AGAIN = 4096
const SMALLEST = [1.1, 1.7] // millimetres; finer drops only make the air grey
const DROPS = 9000 // in each box, in a downpour

// What the shaders need to know of the rain. `height` is that of the eye, in metres.
export function rainState(p, height, pos) {
  const top = p.sim.low ? 1000 * p.sim.lowBase : p.sim.sheet ? 1000 * p.sim.sheetHeight : 2000
  // None falls on an eye above the clouds.
  const rain = Math.min(150, Math.max(0, p.rain ?? 0)) * Math.min(1, Math.max(0, (top - height) / (0.3 * top)))
  if (!(rain > 0)) return { rain: 0, rainFog: 0 }
  const rate = 4.1 * rain ** -0.21 // drops of D mm grow rarer as exp(-rate D) (Marshall and Palmer 1948)
  const heading = (p.direction * Math.PI) / 180, wind = p.windSpeed ?? 0
  return {
    rain,
    rainRate: rate,
    rainFog: rainFog(rain),
    // Near the sea the wind is weaker than at the ten metres it is measured at.
    rainWind: [0.8 * wind * Math.sin(heading), 0.8 * wind * Math.cos(heading)],
    rainEye: pos.map((x) => x - RAIN_SPAN * Math.floor(x / RAIN_SPAN)),
    rainRough: 0.0019 * rain ** 0.56, // slope variance of the rings (after Craeye et al. 1997)
    rainDrops: Math.round(DROPS * Math.min(1, rain / 40) ** 0.6),
    rainSmallest: SMALLEST,
  }
}

// Spray that a gale tears off the crests. Puffs of it belong to places that run along with the
// breaking waves, on two grids around the eye: a fine one and a wide one.
export const SPRAY_GRIDS = [0.9, 2.4], SPRAY_WIDE = 96 // metres between places, and places to a side
export function sprayState(p, t, pos, yaw, cover) {
  const wind = p.windSpeed ?? 0, strength = Math.max(0, p.spray ?? 1) * Math.min(1, Math.max(0, (wind - 11) / 12))
  if (!(strength > 0 && cover > 0)) return null
  const heading = (p.direction * Math.PI) / 180, run = 0.8 * Math.sqrt((9.81 * p.peak) / (2 * Math.PI))
  const along = [Math.sin(heading), Math.cos(heading)], ahead = [Math.sin(yaw), Math.cos(yaw)]
  return {
    sprayStrong: Math.min(1.5, strength),
    sprayRun: along.map((x) => run * x),
    sprayWind: along.map((x) => 0.75 * wind * x),
    grids: SPRAY_GRIDS.map((sprayCell) => {
      // Worked out here, where numbers hold long times and distances.
      const eye = pos.map((x, i) => (x - run * along[i] * t) / sprayCell)
      const corner = eye.map((x, i) => Math.floor(x + (0.42 * ahead[i] - 0.5) * SPRAY_WIDE))
      return { sprayCell, sprayFrom: corner.map((x, i) => x - eye[i]), sprayCorner: corner.map((x) => x - 4096 * Math.floor(x / 4096)) }
    }),
  }
}

// Sheet lightning in distant clouds: soft, and never more than two pulses in any second.
// `rate` is flashes per minute. Most come from one storm cell, `heading` degrees from +z. Returns
// how bright it is now, and where: a bearing in radians and the sine of the height over the horizon.
export const MOST_FLASHES = 12
export function lightningAt(t, rate, heading = 0) {
  const none = { strength: 0, bearing: 0, rise: 0.2 }
  rate = Math.min(MOST_FLASHES, rate ?? 0)
  if (!(rate > 0)) return none
  const every = 60 / rate, n = Math.floor(t / every), now = t - n * every
  const first = 0.1 + 0.6 * every * chance(n, 0), ago = now - first
  const pulse = (ago) => (ago <= 0 ? 0 : 2.08 * (1 - Math.exp(-ago / 0.05)) ** 2 * Math.exp(-ago / 0.22)) // 1 at its height
  // Every other one flares up once more.
  const again = chance(n, 1) < 0.5 ? (0.45 + 0.4 * chance(n, 2)) * pulse(ago - 0.5 - 0.4 * chance(n, 3)) : 0
  const strength = (0.6 + 0.4 * chance(n, 4)) * (pulse(ago) + again)
  // One in five flashes far from the cell.
  const aside = chance(n, 5) < 0.2 ? 2 * Math.PI * chance(n, 7) : 0.35 * (chance(n, 7) + chance(n, 8) - 1)
  return strength > 0.002 ? { strength, bearing: (heading * Math.PI) / 180 + aside, rise: 0.06 + 0.3 * chance(n, 6) } : none
}
// Someone who asked their system for less motion never sees it flash, whatever the page asks for.
let calm
export const flashesAllowed = () => !(calm ??= globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') ?? { matches: false }).matches
