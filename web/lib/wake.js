import { rate } from './bow.js'
import contours from './hulls.json' with { type: 'json' }
import { skiffSlices } from './yamaha.js'

// Reduce each half of the thin-ship source distribution to its centre of
// pressure. Weight the change in immersed breadth along each slice, not
// the breadth itself. A square transom includes a step down to zero.
export function pressureSources({ from, to, sides, draft }, propeller = 0) {
  const widths = sides.map(row => row.map(([lo, hi]) => (hi - lo) / 2))
  const beam = Math.max(...widths[0])
  const dz = (to - from) / (widths[0].length - 1)
  const ends = [0, 0], weights = [0, 0]
  widths.forEach((row, j) => {
    const depth = (j + 0.5) * draft / widths.length
    const attenuation = Math.exp(-depth / (0.45 * beam))
    for (let i = 0; i <= row.length; i++) {
      const flux = (row[i - 1] ?? 0) - (row[i] ?? 0)
      const end = flux > 0 ? 0 : 1
      const weight = Math.abs(flux) * attenuation
      ends[end] += weight * Math.max(from, Math.min(to, from + (i - 0.5) * dz))
      weights[end] += weight
    }
  })
  const [bow, stern] = ends.map((sum, i) => sum / weights[i])
  const at = z => widths[0][Math.round((z - from) / dz)]
  return {
    waterline: [beam, to - from, draft, propeller],
    pressure: [bow, stern, at(bow), at(stern)],
  }
}

export const doryWake = pressureSources(contours[0][0])
export const skiffWake = pressureSources(skiffSlices(), -3.83)

// Leave the grid fixed in the water around the centre of each course.
// Store signed elevation, air, recrossable waves and fresh turbulence.
const size = 1024
export const wakeSpan = 128

export function hullWaves(gl, map, target, program, draw, mipmap) {
  const packets = program('rollers', 'packets')
  const contact = program('contact')
  const crossing = program('crossing')
  const pose = target(1, 1, [map(1, 1)])
  const patch = target(size, size, [map(size, size)])
  const result = target(size, size, [map(size, size, gl.RGBA16F, true)])
  const wakeStep = [wakeSpan / size, wakeSpan / size]
  // Three emission times between successive hull readings. Each contributes
  // two pairs of divergent waves, two transverse waves, two sheets of
  // entrained air off the flanks and the wash down the middle.
  const emissions = { strips: 12 * rate * 3 * 9, count: 4 }
  return () => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, patch.fb)
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0])
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    draw(packets, patch, {}, emissions)
    gl.disable(gl.BLEND)
    draw(crossing, pose, { wavePatch: patch.tex })
    draw(contact, result, { wavePatch: patch.tex, wakeStep })
    mipmap(result.tex)
    return { wakeMap: result.tex, hullPose: pose.tex }
  }
}
