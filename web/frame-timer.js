// WebGL allows only one elapsed-time query at a time. In a breakdown
// the intervals are consecutive and partition the same frame. Never
// read back a result until the browser says the last interval is ready.
export function renderTimer(gl, receive, disjoint = () => {}) {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  const pending = []
  let frame, active, start
  function clear() {
    for (const batch of pending)
      for (const [, query] of batch) gl.deleteQuery(query)
    pending.length = 0
  }
  function stage(name) {
    if (!frame || name === frame.at(-1)?.[0]) return
    if (active) gl.endQuery(ext.TIME_ELAPSED_EXT)
    active = gl.createQuery()
    if (!active) {
      for (const [, query] of frame) gl.deleteQuery(query)
      frame = null
      return
    }
    gl.beginQuery(ext.TIME_ELAPSED_EXT, active)
    frame.push([name, active])
  }
  function begin(detailed = false) {
    if (ext && pending.length < 8) {
      frame = []
      stage(detailed ? 'Preparation' : 'Frame')
    }
    start = performance.now()
    return detailed && frame ? stage : undefined
  }
  function end() {
    const elapsed = performance.now() - start
    if (active) {
      gl.endQuery(ext.TIME_ELAPSED_EXT)
      pending.push(frame)
      frame = active = null
    }
    return elapsed
  }
  function poll() {
    if (!pending.length) return
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
      clear()
      disjoint()
      return
    }
    while (pending.length && gl.getQueryParameter(pending[0].at(-1)[1], gl.QUERY_RESULT_AVAILABLE)) {
      const result = {}
      for (const [name, query] of pending.shift()) {
        const ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6
        gl.deleteQuery(query)
        result[name] = (result[name] ?? 0) + ms
      }
      receive(result)
    }
  }
  return { begin, end, poll, clear, supported: !!ext, get pending() { return pending.length } }
}

export function frameTimer(gl, panel, invalidate) {
  const cpu = panel.querySelector('#cpuTime')
  const gpu = panel.querySelector('#gpuTime')
  const breakdown = panel.querySelector('details')
  const rows = panel.querySelector('ol')
  const caption = panel.querySelector('#sampleCount')
  const ms = (n) => n.toFixed(2) + ' ms'
  const recent = []
  const timer = renderTimer(gl, report, () => {
    clear()
    gpu.value = 'Unavailable'
  })
  breakdown.hidden = !timer.supported
  breakdown.ontoggle = () => {
    clear()
    invalidate()
  }
  let lastPaint = 0, repaint
  function clear() {
    clearTimeout(repaint)
    repaint = null
    timer.clear()
    gpu.value = timer.supported ? 'Pending' : 'Unavailable'
    cpu.value = 'Pending'
    recent.length = 0
    lastPaint = 0
    rows.replaceChildren()
    caption.textContent = ''
  }
  function report(result) {
    gpu.value = ms(Object.values(result).reduce((a, b) => a + b, 0))
    if (!breakdown.open || 'Frame' in result) return
    recent.push(result)
    if (recent.length > 30) recent.shift()
    // Keep the ranking readable while the camera is moving.
    if (repaint == null) {
      const wait = 220 - (performance.now() - lastPaint)
      if (wait > 0) repaint = setTimeout(paint, wait)
      else paint()
    }
  }
  function paint() {
    repaint = null
    lastPaint = performance.now()
    const totals = {}
    for (const frame of recent)
      for (const [name, time] of Object.entries(frame)) totals[name] = (totals[name] || 0) + time
    const total = Object.values(totals).reduce((a, b) => a + b, 0)
    caption.textContent = 'GPU average over ' + recent.length + (recent.length === 1 ? ' frame' : ' frames') +
      ' · ' + ms(total / recent.length)
    rows.replaceChildren(...Object.entries(totals).sort((a, b) => b[1] - a[1]).map(([name, value]) => {
      const row = document.createElement('li')
      const cost = document.createElement('span')
      const share = document.createElement('span')
      const percent = total ? 100 * value / total : 0
      row.style.setProperty('--share', percent + '%')
      cost.textContent = (value / recent.length).toFixed(3) + ' ms'
      share.textContent = percent.toFixed(1) + '%'
      row.append(name, cost, share)
      return row
    }))
  }
  clear()
  return {
    begin: () => timer.begin(breakdown.open),
    end: () => { cpu.value = ms(timer.end()) },
    poll: timer.poll,
    clear,
  }
}
