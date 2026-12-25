import { rate } from './bow.js'

// The 60 m course and twelve seconds of outward travel fit in this
// world-space patch. Keep its texels stationary as the boat turns.
const size = 1024, span = 128
export const motorWakeSize = [span, span, span / 2]

export function planingWaves(gl, map, target, program, draw, mipmap) {
  const packets = program('rollers', 'packets')
  const contact = program('contact', '', ['PLANING'])
  const crossing = program('crossing')
  const pose = target(1, 1, [map(1, 1)])
  const patch = target(size, size, [map(size, size)])
  const result = target(size, size, [map(size, size, gl.RGBA16F, true)])
  const wakeStep = [span / size, span / size]
  // Three emission times between successive hull readings. Each contributes
  // two bow waves, two stern waves and one turbulent propeller stream.
  const emissions = { strips: 12 * rate * 3 * 5, count: 4 }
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
