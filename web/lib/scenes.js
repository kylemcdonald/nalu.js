import { weather, calibration } from './calibration.js'
import { skyDefaults } from './sky-presets.js'
import { setSky } from './sky-place.js'

export const sceneNames = Object.freeze([...Object.keys(calibration), 'speedboat'])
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
  if (name === 'speedboat') {
    const day = preset('daytime')
    return {
      ...day, name, motorBoat: true, followBoat: true,
      camera: { pos: [-0.72, -14.1], yaw: 0, pitch: -0.43, height: 7.8 },
      focal: 672, focus: 16, lensBlur: 0.62, swell: 0.021, wavelength: 18, swellSharp: 0.53,
      waves: 0.085, peak: 2.16, tail: 0.059, drift: 0.08,
      bodyColor: [0.00125, 0.018, 0.0175], breaking: 1, foam: 1,
      sim: { ...day.sim, sunAzimuth: 136, sunElevation: 49 },
    }
  }
  const { height, sim, mirror, ...water } = calibration[name]
  return {
    name,
    camera: { pos: [0, 0], yaw: 0, pitch: pitch[name], height },
    swellOnly: false, drift: 0,
    trainSlope: 0, trainHeading: -73, trainLength: 12.9, trainSpread: 0.54, trainWidth: 0.39,
    capeDory: name === 'sailing', motorBoat: false, motorSpeed: 11.5, throttle: [], followBoat: false,
    heel: 6, immersion: 0.235, foam: 1.06,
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

// Retain previous throttle settings so changing speed leaves the old wake
// travelling on its original course. Each entry marks the end of a run.
function motorRun({ motorSpeed, throttle }, seconds) {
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

export function setMotorSpeed(scene, seconds, speed) {
  if (!Number.isFinite(seconds) || !Number.isFinite(speed) || speed < 0)
    throw new RangeError('Expected time in seconds and a nonnegative speed in m/s')
  const run = motorRun(scene, seconds)
  const history = scene.throttle
  while (history.length && history.at(-1).time > seconds) history.pop()
  if (history.at(-1)?.time !== seconds) history.push(run)
  scene.motorSpeed = speed
}

// Figure eight. The boat slows through each turn and planes across the
// intersection. Differentiate the course so heading and speed agree even
// at the crossing. Negative times also describe a real stretch of wake.
export function speedboatAt(seconds, scene) {
  const { speed, distance } = motorRun(scene, seconds)
  const scale = 1 / Math.hypot(30, 19)
  const a = 2.57 + distance * scale
  const dx = -30 * Math.cos(a), dz = 19 * Math.cos(2 * a)
  return [-30 * Math.sin(a), 9.5 * Math.sin(2 * a), Math.atan2(dx, dz), speed * scale * Math.hypot(dx, dz)]
}
