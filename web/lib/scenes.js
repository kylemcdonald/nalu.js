import { weather, calibration } from './calibration.js'
import { skyDefaults } from './sky-presets.js'
import { setSky } from './sky-place.js'

export const sceneNames = Object.freeze(Object.keys(calibration))
export const skyNames = Object.freeze({
  noon: 'Noon cirrus',
  afternoon: 'Sun through ice',
  overcast: 'Overcast',
  deck: 'Broken deck',
  trades: 'Fair weather',
  dusk: 'Sunset',
})

const pitch = { daytime: -0.009, sunset: -0.082, cloudy: -0.124, sailing: -0.06 }
const neutral = { lowGain: 1, lowTint: [1, 1, 1], midGain: 1, midTint: [1, 1, 1], zenithTint: [1, 1, 1] }
function preset(name) {
  const { height, sim, mirror, ...water } = calibration[name]
  return {
    name,
    camera: { pos: [0, 0], yaw: 0, pitch: pitch[name], height },
    swellOnly: false, drift: 0,
    trainSlope: 0, trainHeading: -73, trainLength: 12.9, trainSpread: 0.54, trainWidth: 0.39,
    capeDory: name === 'sailing', heel: 6, immersion: 0.235, foam: 1.06,
    wakeWidth: 1, wakeHeight: 1, breaking: 0.82,
    exposure: 1, glow: 1, blur: 0, lensBlur: 0, vignette: 1, displayHlg: 0,
    debugView: 0, debugRange: 0.25,
    ...water,
    bodyColor: mirror.bodyColor ?? water.bodyColor,
    baseRoughness2: mirror.baseRoughness2 ?? water.baseRoughness2,
    mirror,
    sim: { ...skyDefaults, ...weather[sim.sky], ...sim },
  }
}
export const presets = Object.fromEntries(sceneNames.map((name) => [name, preset(name)]))

// Every caller owns its arrays, camera and sky, including the cloud layer offsets.
export function createScene(name = 'daytime') {
  if (!Object.hasOwn(presets, name)) throw new RangeError('Unknown ocean scene: ' + name)
  return structuredClone(presets[name])
}

export function setWeather(scene, sky) {
  if (!Object.hasOwn(weather, sky)) throw new RangeError('Unknown sky: ' + sky)
  const base = presets[scene.name], { place, day, hour, north } = scene.sim
  const { exposure, response, falloff } = base.sim
  const own = sky === base.sim.sky
  scene.sim = structuredClone(own ? base.sim : { ...skyDefaults, ...weather[sky], sky, exposure, response, falloff })
  scene.mirror = structuredClone(own ? base.mirror : neutral)
  scene.glint = own ? base.glint : Math.max(base.glint, 0.6)
  // Respect a clock the caller explicitly set, including its world orientation.
  Object.assign(scene.sim, { place, day })
  if (hour != null) {
    scene.sim.north = north
    setSky(scene.sim, 'hour', hour)
  }
}

// Circle in world space. The same position function drives the model and
// the past wave samples at each hull station, independently of the eye.
const radius = 24, velocity = 1.585
export function yachtAt(seconds) {
  const a = seconds * velocity / radius - 0.18
  return [radius * Math.sin(a), 48 - radius * Math.cos(a), Math.PI / 2 - a, velocity]
}
// Lateral displacement from the current tangent at four distances astern.
export const trail = [5, 10, 20, 40].map((d) => radius * (Math.cos(d / radius) - 1))
