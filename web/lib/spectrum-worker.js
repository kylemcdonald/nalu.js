import { spectrum, bandTiles } from './spectrum.js'
import { quadrature } from './bow.js'
import { strongest } from './surface.js'

self.onmessage = ({ data }) => {
  const modes = spectrum(data)
  const probes = data.capeDory || data.motorBoat ? quadrature(modes, bandTiles(data)) : null
  const waves = strongest(modes, data)
  const parts = [modes, ...(probes ? [probes] : []), ...waves.map((band) => band.list)]
  self.postMessage({ modes, probes, waves }, parts.map((part) => part.buffer))
  self.close()
}
