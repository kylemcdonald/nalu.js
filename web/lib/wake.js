import { yachtAt } from './scenes.js'

export const N = 512,
  STEP = [0.08, 0.125], // metres: across, along
  AHEAD = 12 // metres of the map in front of the middle of the boat
export const wakeSize = [N * STEP[0], N * STEP[1], AHEAD]

export function hullWaves(gl, map, target, program, draw, mipmap) {
  const field = map(N, N, gl.RGBA16F)
  const wash = program('wash'), contact = program('contact')
  const patch = target(N, N, [map(N, N, gl.RG16F)])
  const result = target(N, N, [map(N, N, gl.RGBA16F, true)])
  // The yacht travels at a constant speed. One wake serves its entire course.
  let task, rejectTask, computation, ready = false
  function stop() {
    task?.terminate()
    task = rejectTask = null
  }
  function prepare() {
    computation ??= new Promise((resolve, reject) => {
      rejectTask = reject
      task = new Worker(new URL('wake-worker.js', import.meta.url), { type: 'module' })
      task.onmessage = ({ data }) => {
        if (!task) return
        if (data.error) return reject(new Error(data.error))
        gl.bindTexture(gl.TEXTURE_2D, field)
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RGBA, gl.FLOAT, data)
        ready = true
        resolve()
      }
      task.onerror = task.onmessageerror = (e) => reject(new Error(e.message || 'Wake worker failed'))
      task.postMessage(yachtAt(0)[3])
    }).finally(stop)
    return computation
  }
  return {
    prepare,
    dispose() {
      rejectTask?.(new Error('Ocean disposed'))
      stop()
    },
    get settling() { return !!task },
    update(bowState) {
      if (!computation) prepare().catch((e) => console.error('No wake', e.message))
      draw(wash, patch, { bowState, wakeField: field, wakeSize, steady: ready })
      draw(contact, result, { wavePatch: patch.tex, wakeStep: STEP })
      mipmap(result.tex)
      return result.tex
    },
  }
}
