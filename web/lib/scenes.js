import { weather as measured, calibration } from './calibration.js'
import { skyDefaults } from './sky-presets.js'
import { setSky } from './sky-place.js'

// Keep the analyzer's Sailing calibration intact for both hulls.
export const sceneNames = Object.freeze(['daytime', 'sunset', 'cloudy', 'boats', 'backlit', 'storm'])
export const skyNames = Object.freeze({
  noon: 'Noon cirrus',
  afternoon: 'Sun through ice',
  overcast: 'Overcast',
  deck: 'Broken deck',
  trades: 'Fair weather',
  dusk: 'Sunset',
  storm: 'Storm',
})
// Torn low clouds under a thick, uneven sheet. No recording was matched for this one.
const weather = {
  ...measured,
  storm: {
    air: true, ice: false, sheet: true, low: true,
    sunElevation: 17, sunAzimuth: 32, haze: 0.22, hazeForward: 0.7,
    sheetDepth: 22, sheetVary: 1.5, sheetSize: 4.5, sheetBreak: 0.33, sheetHeight: 2.6, sheetWind: 14, sheetWindTo: -95,
    lowBase: 0.5, lowThick: 0.8, lowCover: 0.8, lowCell: 2.2, lowTower: 0.7, lowDense: 30, lowSoft: 0.7, lowFray: 1.1,
    lowBillow: 1.4, lowWisp: 0.6, lowPatch: 0.8, lowPatchSize: 14, lowWind: 17, lowWindTo: -95, lowLife: 18,
  },
}

const pitch = { daytime: -0.009, sunset: -0.082, cloudy: -0.124, boats: -0.35, backlit: 0.08, storm: 0.01 }
const neutral = { lowGain: 1, lowTint: [1, 1, 1], midGain: 1, midTint: [1, 1, 1], zenithTint: [1, 1, 1] }
function preset(name) {
  if (name === 'backlit') return backlit()
  if (name === 'storm') return storm()
  const boats = name === 'boats'
  const { height, sim, mirror, ...water } = calibration[boats ? 'sailing' : name]
  return {
    name,
    camera: { pos: [0, boats ? -22 : 0], yaw: 0, pitch: pitch[name], height: boats ? 13.2 : height },
    swellOnly: false, drift: 0,
    trainSlope: 0, trainHeading: -73, trainLength: 12.9, trainSpread: 0.54, trainWidth: 0.39,
    capeDory: boats, motorBoat: false, motorSpeed: 3.6, throttle: [], course: null, followBoat: boats,
    heel: 0, immersion: 0.235, foam: 1.06, foamLifetime: 3.2,
    wakeWidth: 1, wakeHeight: 1, wakeTurbulence: 1, breaking: 0.82,
    exposure: 1, glow: 1, blur: 0, lensBlur: 0, vignette: 1, displayHlg: 0,
    windSpeed: 0, whitecaps: 1, spray: 1, cloudShadows: 0, rain: 0, lightning: 0, lightningHeading: 0,
    crestAir: 0, lightReach: 70, debugView: 0, debugRange: 0.25,
    ...water,
    bodyColor: mirror.bodyColor ?? water.bodyColor,
    baseRoughness2: mirror.baseRoughness2 ?? water.baseRoughness2,
    mirror,
    sim: { ...skyDefaults, ...weather[sim.sky], ...sim },
  }
}
// A low sun behind a steep swell with bubbles in its crests. No film was measured for this one.
function backlit() {
  const scene = preset('boats')
  Object.assign(scene, {
    name: 'backlit', capeDory: false, followBoat: false,
    camera: { pos: [0, -22], yaw: -1.858, pitch: pitch.backlit, height: 1.1 }, focal: 845,
    swell: 0.13, wavelength: 12, swellWidth: 0.3, swellHeading: 43.3, swellSpread: 0.06, swellSharp: 0.95,
    waves: 0.097, peak: 3.62, crestFocus: 0.74, chop: 1.45, ripples: 0.07, capillaryStrength: 0.03,
    waveEpoch: scene.waveEpoch + 757, // starts as a set of high waves comes in
    bodyColor: [0.0002, 0.0085, 0.016], baseRoughness2: 0.002, crestAir: 0.7,
    lightReach: 150, // the waves stand higher than the horizon, so the far ones show
  })
  Object.assign(scene.sim, { haze: 0.03, glare: 0.0002, lowCover: 0.6, exposure: -4.8 })
  setSky(scene.sim, 'sunElevation', 7.2)
  return scene
}
// A gale of 41 knots with driving rain. The swell has come a longer way than the wind waves.
function storm() {
  const scene = preset('boats')
  return Object.assign(scene, {
    name: 'storm', capeDory: false, followBoat: false,
    camera: { pos: [0, 0], yaw: 0.2, pitch: pitch.storm, height: 8 }, focal: 620, stop: 1,
    swell: 0.1, wavelength: 130, swellWidth: 0.34, swellHeading: -58, swellSpread: 0.3, swellSharp: 0.5, swellDrift: 0.8,
    waves: 0.14, peak: 11, waveWidth: 0.9, direction: -95, spread: 0.5, crossing: 0.35, crestFocus: 0.7, chop: 1,
    ripples: 0.06, rippleLength: 0.25, tail: 0.06, tailTilt: 0.1, tailCut: 0.06, capillaryStrength: 0.04,
    tiles: [97, 4.8, 401], waveEpoch: 50, bodyColor: [0.0016, 0.011, 0.0125], baseRoughness2: 0.012, glint: 0.3,
    windSpeed: 21, rain: 6, lightning: 4, lightningHeading: 4, lightReach: 110, fogReach: 0.03,
    sim: {
      ...skyDefaults, ...weather.storm, sky: 'storm', response: 4,
      exposure: -3.5, warmth: -0.42, tint: -0.03, colour: 0.85,
    },
  })
}
export const presets = Object.fromEntries(sceneNames.map((name) => [name, preset(name)]))

// Every caller owns its arrays, camera and sky, including the cloud layer offsets.
export function createScene(name = 'daytime') {
  // Older bookmarks and callers select a hull in the same scene.
  if (name === 'sailing' || name === 'speedboat')
    return { ...createScene('boats'), capeDory: name === 'sailing', motorBoat: name === 'speedboat' }
  if (!Object.hasOwn(presets, name)) throw new RangeError('Unknown ocean scene: ' + name)
  return structuredClone(presets[name])
}

// A sky as a scene first shows it, before anything about it is changed.
export function plainSky(base, sky) {
  if (sky === base.sim.sky) return base.sim
  const { exposure, response, falloff } = base.sim
  return { ...skyDefaults, ...weather[sky], sky, exposure, response, falloff }
}

export function setWeather(scene, sky) {
  if (!Object.hasOwn(weather, sky)) throw new RangeError('Unknown sky: ' + sky)
  const base = presets[scene.name], { place, day, hour, north } = scene.sim
  const own = sky === base.sim.sky
  scene.sim = structuredClone(plainSky(base, sky))
  scene.mirror = structuredClone(own ? base.mirror : neutral)
  scene.glint = own ? base.glint : Math.max(base.glint, 0.6)
  // Respect a clock the caller explicitly set, including its world orientation.
  Object.assign(scene.sim, { place, day })
  if (hour != null) {
    scene.sim.north = north
    setSky(scene.sim, 'hour', hour)
  }
}

// Retain previous throttle settings so changing speed leaves the old wake
// travelling on its original course. Each entry marks the end of a run.
function boatRun({ motorSpeed, throttle }, seconds) {
  let speed = motorSpeed, time = 0, distance = 0
  for (let i = throttle.length - 1; i >= 0; i--) {
    const run = throttle[i]
    time = run.time
    distance = run.distance
    if (seconds >= time) break
    speed = run.speed
  }
  return { speed, time: seconds, distance: distance + (seconds - time) * speed }
}

export function setBoatSpeed(scene, seconds, speed) {
  if (!Number.isFinite(seconds) || !Number.isFinite(speed) || speed < 0)
    throw new RangeError('Expected time in seconds and a nonnegative speed in m/s')
  const run = boatRun(scene, seconds)
  const history = scene.throttle
  while (history.length && history.at(-1).time > seconds) history.pop()
  if (history.at(-1)?.time !== seconds) history.push(run)
  scene.motorSpeed = speed
}

// Both hulls run the same figure eight, starting at the crossing at full
// speed and easing through turns. Differentiate the course to get the
// tangent and speed. Negative times also describe a real stretch of wake.
// With a course in degrees from +z they hold that heading instead, and pass
// the same point at the same time.
export function boatAt(seconds, scene) {
  const { speed, distance } = boatRun(scene, seconds)
  if (Number.isFinite(scene.course)) {
    const heading = scene.course * Math.PI / 180
    return [distance * Math.sin(heading), distance * Math.cos(heading), heading, speed]
  }
  const scale = 1 / Math.hypot(30, 19)
  const a = Math.PI + distance * scale
  const dx = -30 * Math.cos(a), dz = 19 * Math.cos(2 * a)
  return [-30 * Math.sin(a), 9.5 * Math.sin(2 * a), Math.atan2(dx, dz), speed * scale * Math.hypot(dx, dz)]
}
