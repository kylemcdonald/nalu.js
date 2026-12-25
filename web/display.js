// Presentation is optional. Only use a canvas path that confirms the
// requested dynamic range. The HEVC master remains independent of these
// APIs and can play from a regular HTTP connection.
export async function extendedDisplay(gl, output, lost) {
  const input = gl.canvas
  const previous = gl.drawingBufferColorSpace
  let native = false
  if (previous) {
    try {
      gl.drawingBufferColorSpace = 'rec2100-hlg'
      native = gl.drawingBufferColorSpace === 'rec2100-hlg'
    } catch {
      /* Unsupported colour space */
    }
    gl.drawingBufferColorSpace = previous
  }
  if (!native && !navigator.gpu) return null
  const { hlgOutput } = await import('./hdr.js')
  if (native) {
    const convert = hlgOutput(gl)
    return {
      present: convert,
      enable(on) {
        gl.drawingBufferColorSpace = on ? 'rec2100-hlg' : previous
        input.configureHighDynamicRange?.({ mode: on ? 'extended' : 'default' })
      },
    }
  }
  // WebGPU presentation for secure contexts. Import the HLG codes without
  // an implicit gamut transform, apply the HLG system gamma and present in
  // extended sRGB, where diffuse white is 1.0 and highlights can exceed 1.
  const adapter = await navigator.gpu.requestAdapter()
  if (!adapter) return null
  const device = await adapter.requestDevice()
  const ctx = output.getContext('webgpu')
  if (!ctx || !ctx.getConfiguration) {
    device.destroy()
    return null
  }
  const format = 'rgba16float'
  ctx.configure({ device, format, toneMapping: { mode: 'extended' }, alphaMode: 'opaque' })
  if (ctx.getConfiguration()?.toneMapping?.mode !== 'extended') {
    ctx.unconfigure()
    device.destroy()
    return null
  }
  const module = device.createShaderModule({
    code: `
    @group(0) @binding(0) var hlg: texture_2d<f32>;
    @vertex fn vertex(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {
      let uv=vec2f(f32((i<<1u)&2u),f32(i&2u));
      return vec4f(2.*uv-1.,0.,1.);
    }
    @fragment fn fragment(@builtin(position) p:vec4f)->@location(0) vec4f {
      let v=textureLoad(hlg,vec2i(p.xy),0).rgb;
      let scene=select(v*v/3.,(exp((v-.55991073)/.17883277)+.28466892)/12.,v>vec3f(.5));
      let display=scene*pow(dot(scene,vec3f(.2627,.678,.0593)),.2)/.203;
      let rgb=mat3x3f(vec3f(1.66049,-.12455,-.01815),vec3f(-.58764,1.1329,-.10058),vec3f(-.07285,-.00835,1.11873))*display;
      let signal=select(12.92*rgb,1.055*pow(max(vec3f(0.),rgb),vec3f(1./2.4))-.055,rgb>vec3f(.0031308));
      return vec4f(max(signal,vec3f(0.)),1.);
    }`,
  })
  const pipeline = await device.createRenderPipelineAsync({
    layout: 'auto',
    vertex: { module, entryPoint: 'vertex' },
    fragment: { module, entryPoint: 'fragment', targets: [{ format }] },
  })
  const convert = hlgOutput(gl)
  let codes, group
  device.lost.then(lost)
  return {
    enable(on) {
      output.hidden = !on
    },
    present(tex, w, h) {
      convert(tex, w, h)
      if (!codes || output.width !== w || output.height !== h) {
        output.width = w
        output.height = h
        codes?.destroy()
        codes = device.createTexture({
          size: [w, h],
          format: 'rgba8unorm',
          usage:
            GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
        })
        group = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: codes.createView() }],
        })
      }
      device.queue.copyExternalImageToTexture({ source: input }, { texture: codes }, [w, h])
      const encoder = device.createCommandEncoder()
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: ctx.getCurrentTexture().createView(),
            loadOp: 'clear',
            storeOp: 'store',
          },
        ],
      })
      pass.setPipeline(pipeline)
      pass.setBindGroup(0, group)
      pass.draw(3)
      pass.end()
      device.queue.submit([encoder.finish()])
    },
  }
}
