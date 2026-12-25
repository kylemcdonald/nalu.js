import { bands, lengths, timing } from './guide-model.js'

const $ = (id) => document.getElementById(id)
const teal = '#006b66',
  ink = '#173d45',
  mute = '#64797a'
const signed = (x, n) => (x > 0 ? '+' : '') + x.toFixed(n)

function context(canvas) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  const ratio = Math.min(devicePixelRatio || 1, 2)
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, w, h)
  ctx.font = '12px ui-monospace, monospace'
  ctx.lineJoin = 'round'
  return { w, h, ctx }
}

function line(c, x1, y1, x2, y2, color, dash = false) {
  c.beginPath()
  c.setLineDash(dash ? [4, 4] : [])
  c.strokeStyle = color
  c.lineWidth = 1
  c.moveTo(x1, y1)
  c.lineTo(x2, y2)
  c.stroke()
  c.setLineDash([])
}
function point(c, x, y, color) {
  c.fillStyle = color
  c.strokeStyle = 'white'
  c.lineWidth = 2
  c.beginPath()
  c.arc(x, y, 4.8, 0, Math.PI * 2)
  c.fill()
  c.stroke()
}

export function profile(row, fraction, view, heightRange, angles) {
  const canvas = $('trace')
  const { w, h, ctx: c } = context(canvas)
  const count = row.length / 4,
    index = Math.min(count - 1, Math.floor(count * fraction)) * 4
  const elevation = row[index],
    slope = row[index + 1],
    brightness = row[index + 2],
    extra = row[index + 3]
  const cm = heightRange >= 0.01
  const units = cm ? ' cm' : ' mm'
  const unit = cm ? 100 : 1000
  $('elevation').textContent = signed(elevation * unit, cm && heightRange > 0.1 ? 1 : 2) + units
  $('tilt').textContent = slope.toFixed(1) + '°'
  $('level').textContent = Math.round(brightness * 255) + ' / 255'
  $('extraName').textContent =
    view === 3 ? 'Compression' : view === 5 ? 'Filter size' : view === 6 ? 'Mirrored share' : 'Fresnel'
  $('extra').textContent =
    view === 3
      ? signed(extra * 100, 1) + '%'
      : view === 5
        ? extra < 0.01
          ? (extra * 1000).toFixed(2) + ' mm'
          : (extra * 100).toFixed(1) + ' cm'
        : (extra * 100).toFixed(1) + '%'

  // Keep the vertical scale steady as the water moves. Expand if a crest
  // exceeds the estimated range. Horizontal distance is in image pixels.
  let limit = heightRange
  for (let i = 0; i < row.length; i += 4) limit = Math.max(limit, Math.abs(row[i]))
  const zero = (h - 14) / 2,
    y = (v) => zero - ((zero - 7) * v) / limit
  const x = fraction * w
  const path = new Path2D()
  for (let i = 0; i < count; i++) path.lineTo(((i + 0.5) * w) / count, y(row[i * 4]))
  const area = new Path2D(path)
  area.lineTo(w, h - 14)
  area.lineTo(0, h - 14)
  area.closePath()
  const grad = c.createLinearGradient(0, 0, 0, h)
  grad.addColorStop(0, '#52aca080')
  grad.addColorStop(1, '#52aca005')
  c.fillStyle = grad
  c.fill(area)
  line(c, 0, zero, w, zero, '#87a19e', true)
  c.strokeStyle = teal
  c.lineWidth = 1.45
  c.stroke(path)
  // Average the samples covered by each column of the brightness strip
  // so the plot itself doesn't introduce false fine detail at 2160p.
  for (let i = 0; i < w; i++) {
    const start = Math.floor((count * i) / w)
    const end = Math.max(start + 1, Math.floor((count * (i + 1)) / w))
    let sum = 0
    for (let j = start; j < end; j++) sum += row[4 * j + 2]
    const value = Math.round((255 * sum) / (end - start))
    c.fillStyle = 'rgb(' + value + ',' + value + ',' + value + ')'
    c.fillRect(i, h - 10, 1.1, 10)
  }
  c.fillStyle = mute
  c.textAlign = 'left'
  c.fillText('±' + Number((limit * unit).toPrecision(3)) + units, 2, 12)
  line(c, x, 0, x, h - 10, ink)
  line(c, x, h - 10, x, h, '#fff')
  point(c, x, y(elevation), teal)
  if (angles) fresnelPlot(angles, index, view === 6 ? row : null)
}

function reflectance(mu) {
  const eta = 1.333
  const t = Math.sqrt(1 - (1 - mu * mu) / (eta * eta))
  return 0.5 * (((mu - eta * t) / (mu + eta * t)) ** 2 + ((eta * mu - t) / (eta * mu + t)) ** 2)
}
function fresnelPlot(angles, index, weights) {
  const { w, h, ctx: c } = context($('fresnelPlot'))
  const angle = (i) => (2 * Math.acos(angles[i + 3])) / Math.PI
  const a = angle(index),
    value = reflectance(angles[index + 3])
  const gold = '#ac600d'
  const x = (t) => 4 + (w - 9) * t,
    y = (v) => h - 24 - (h - 38) * Math.max(0, Math.min(v, 1))
  line(c, 4, y(0), w - 4, y(0), '#9fb5b2')
  c.fillStyle = mute
  c.fillText('Normal  0°', 3, h - 5)
  c.textAlign = 'right'
  c.fillText('Grazing  90°', w - 3, h - 5)
  c.textAlign = 'left'
  c.fillText('Incidence   ' + (a * 90).toFixed(1) + '°', 3, 15)
  c.fillStyle = teal
  c.fillText('Fresnel     ' + (value * 100).toFixed(1) + '%', 3, 34)
  if (weights) {
    c.fillStyle = gold
    c.fillText('Mirrored    ' + (weights[index + 3] * 100).toFixed(1) + '%', 3, 53)
    c.globalAlpha = 0.32
    for (let i = 0; i < weights.length; i += 4) c.fillRect(x(angle(i)) - 1, y(weights[i + 3]) - 1, 2.1, 2.1)
    c.globalAlpha = 1
  }
  c.beginPath()
  for (let j = 0; j <= 250; j++) c.lineTo(x(j / 250), y(reflectance(Math.cos((j * Math.PI) / 500))))
  c.strokeStyle = teal
  c.lineWidth = 2
  c.stroke()
  line(c, x(a), y(0), x(a), y(1), mute, true)
  point(c, x(a), y(value), teal)
  if (weights) point(c, x(a), y(weights[index + 3]), gold)
}

export function motion(time, mask, base) {
  const i = Math.log2(mask)
  const { w, h, ctx: c } = context($('ideal'))
  const center = h * 0.5,
    amplitude = h * 0.32,
    period = timing(lengths(base)[i]).period
  const wave = (t) => center - amplitude * Math.cos(Math.PI * 2 * (2 * t - time / period))
  line(c, 0, center, w, center, '#9fb5b2', true)
  line(c, w * 0.5, 0, w * 0.5, h, '#9fb5b2', true)
  c.beginPath()
  for (let j = 0; j <= w; j++) c.lineTo(j, wave(j / w))
  c.lineWidth = 2
  c.strokeStyle = bands[i].color
  c.stroke()
  point(c, w * 0.5, wave(0.5), bands[i].color)
  const peak = (time % period) / period
  point(c, (w * peak) / 2, center - amplitude, ink)
  point(c, (w * (1 + peak)) / 2, center - amplitude, ink)
}
