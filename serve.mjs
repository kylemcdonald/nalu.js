import http from 'node:http'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
const types = {
  html: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  glsl: 'text/plain',
  json: 'application/json',
  mp4: 'video/mp4',
  glb: 'model/gltf-binary',
  svg: 'image/svg+xml',
  jpg: 'image/jpeg',
  png: 'image/png',
}
http
  .createServer((req, res) => {
    const name = req.url.split('?')[0].slice(1) || 'index.html'
    if (!/^(?:lib\/)?[\w-]+\.\w+$/.test(name)) return res.writeHead(404).end()
    const file = fileURLToPath(new URL('./web/' + name, import.meta.url))
    const size = fs.statSync(file, { throwIfNoEntry: false })?.size
    if (!size) return res.writeHead(404).end()
    const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '')
    const start = m ? Number(m[1]) : 0,
      end = m && m[2] ? Math.min(+m[2], size - 1) : size - 1
    if (start > end) return res.writeHead(416, { 'Content-Range': 'bytes */' + size }).end()
    res.setHeader('Content-Type', types[name.split('.').pop()] || 'application/octet-stream')
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('Accept-Ranges', 'bytes')
    if (m) res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`)
    res.writeHead(m ? 206 : 200, { 'Content-Length': end - start + 1 })
    if (req.method === 'HEAD') return res.end()
    const stream = fs.createReadStream(file, { start, end })
    res.on('close', () => stream.destroy())
    stream.on('error', () => res.destroy())
    stream.pipe(res)
  })
  .listen(Number(process.env.PORT) || 8791, '0.0.0.0')
