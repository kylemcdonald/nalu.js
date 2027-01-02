// What the water remembers of its breaking crests, without a memory: the waves of the last seconds
// are worked out again at fixed moments, each only once while time runs on. After a jump all of
// them are, so any time gives the same picture.
import { N, epochOf } from './spectrum.js'

export const MOMENTS = 40

export function foamPast(gl, gpu, program, draw, swap) {
  const moment = program('foam', '', ['MOMENT']), gather = program('foam')
  const past = gpu.create('Texture'), t = gl.TEXTURE_2D_ARRAY
  gl.bindTexture(t, past)
  gl.texParameteri(t, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.texParameteri(t, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texStorage3D(t, 1, gl.R16F, N, N, MOMENTS)
  const layers = Array.from({ length: MOMENTS }, (_, i) => {
    const fb = gpu.create('Framebuffer')
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, past, 0, i)
    return { fb, w: N, h: N }
  })
  const band = swap.map((s) => ({ ...s, h: N })), held = []
  let sea
  // Works out the moments that are missing. `time` runs on through the epochs of the waves.
  function remember(time, key, { capStep, moments, crestFocus }, { evolve, fft, crest, crestScale }) {
    if (sea !== key) held.length = 0
    sea = key
    const last = Math.floor(time / capStep)
    for (let k = last - moments + 1; k <= last; k++) {
      const slot = ((k % moments) + moments) % moments
      if (held[slot] === k) continue
      const { epoch, within } = epochOf(k * capStep)
      draw(evolve, band[0], { epoch, seedTime: within })
      let index = 0
      const step = (shader, props) => {
        draw(shader, band[1 - index], { ...props, inputMap: swap[index].tex })
        index = 1 - index
      }
      for (const vertical of [0, 1]) for (let stride = 2; stride <= N; stride *= 2) step(fft, { stride, vertical })
      if (crestFocus > 0) step(crest, { crestScale })
      draw(moment, layers[slot], { inputMap: swap[index].tex })
      held[slot] = k
    }
    return { past, newest: ((last % moments) + moments) % moments, sinceNewest: time - last * capStep }
  }
  return { remember, gather }
}
