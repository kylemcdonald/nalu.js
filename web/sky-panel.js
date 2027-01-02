// The Sky tab: which sky hangs over the scene, and every part of the simulated one.
import { groups, range, label } from './sky-controls.js'
import { skyNames, setWeather } from './lib/nalu.js'
import { fillBar } from './controls.js'
import { places, setSky, hourOf, dateOf, clockOf } from './lib/nalu.js'

function heading(container, text) {
  const h = document.createElement('h3')
  h.textContent = text
  container.append(h)
  return h
}
function slider(spec, s, onChange) {
  const [key, name] = spec
  const group = document.createElement('label'),
    row = document.createElement('span'),
    out = document.createElement('output'),
    input = document.createElement('input')
  const { toSlider, toValue } = range(spec)
  row.className = 'row'
  row.textContent = name
  if (spec[7]) input.title = spec[7]
  Object.assign(input, { type: 'range', id: 'opt-sky-' + key, min: 0, max: 1, step: 0.0005 })
  input.value = toSlider(s[key])
  const show = () => {
    out.value = label(spec, s[key])
    input.setAttribute('aria-valuetext', out.value)
    fillBar(input)
  }
  input.oninput = () => {
    if (key === 'sunElevation' || key === 'sunAzimuth') setSky(s, key, toValue(+input.value))
    else s[key] = toValue(+input.value)
    show()
    onChange()
  }
  group.refresh = () => {
    input.value = toSlider(s[key])
    show()
  }
  show()
  row.append(out)
  group.append(row, input)
  return group
}
// Where and when: the sun and the stars move together as they do from that place.
function placeAndTime(container, s, onChange) {
  heading(container, 'Place and time')
  const body = document.createElement('div'),
    group = document.createElement('label'),
    row = document.createElement('span'),
    choice = document.createElement('select')
  body.className = 'skyPart'
  row.className = 'row'
  row.textContent = 'Location'
  choice.id = 'opt-sky-place'
  for (const [value, { name, where }] of Object.entries(places)) {
    const option = new Option(name, value)
    option.title = where
    choice.add(option)
  }
  choice.value = s.place
  row.append(choice)
  group.append(row)
  const dial = (key, name, max, step, get, text) => {
    const wrapper = document.createElement('label'),
      top = document.createElement('span'),
      out = document.createElement('output'),
      input = document.createElement('input')
    top.className = 'row'
    top.textContent = name
    Object.assign(input, { type: 'range', id: 'opt-sky-' + key, min: key === 'day' ? 1 : 0, max, step })
    const show = () => {
      out.value = text(get())
      input.setAttribute('aria-valuetext', out.value)
      fillBar(input)
    }
    wrapper.refresh = () => {
      input.value = get()
      show()
    }
    input.oninput = () => {
      setSky(s, key, +input.value)
      show()
      onChange()
    }
    top.append(out)
    wrapper.append(top, input)
    wrapper.refresh()
    return wrapper
  }
  body.append(group, dial('day', 'Date', new Date(Date.UTC(new Date().getFullYear(), 1, 29)).getUTCDate() === 29 ? 366 : 365, 1, () => s.day, dateOf), dial('hour', 'Local time', 24, 1 / 60, () => hourOf(s), clockOf))
  const note = document.createElement('p')
  note.className = 'micro'
  note.id = 'skyFacing'
  body.append(note)
  body.note = () => (note.textContent = places[s.place].where)
  choice.onchange = () => {
    setSky(s, 'place', choice.value)
    onChange()
  }
  container.append(body)
  return body
}
export function buildSky(container, p, onChange, rebuild) {
  container.replaceChildren()
  const group = document.createElement('label'),
    row = document.createElement('span'),
    choice = document.createElement('select')
  row.className = 'row'
  row.textContent = 'Sky'
  choice.id = 'opt-skyName'
  for (const [value, name] of Object.entries(skyNames))
    choice.add(new Option(name, value))
  choice.value = p.sim.sky
  choice.onchange = () => {
    setWeather(p, choice.value)
    rebuild()
  }
  row.append(choice)
  group.append(row)
  container.append(group)
  // The clock moves the sun and the sun moves the clock.
  const linked = []
  const changed = () => {
    for (const el of linked) if (!el.contains(document.activeElement)) el.refresh()
    place.note()
    onChange()
  }
  const place = placeAndTime(container, p.sim, changed)
  linked.push(...[...place.children].filter((el) => el.refresh))
  place.note()
  for (const [tab, parts] of Object.entries(groups)) {
    if (tab === 'Camera') continue
    for (const part of parts) {
      const [flag, title, specs] = part.length === 3 ? part : [null, ...part]
      const h = heading(container, title),
        body = document.createElement('div')
      body.className = 'skyPart'
      if (flag) {
        const on = document.createElement('input')
        Object.assign(on, { type: 'checkbox', checked: p.sim[flag], id: 'opt-sky-' + flag })
        on.setAttribute('role', 'switch')
        on.setAttribute('aria-label', title)
        h.append(on)
        const show = () => {
          for (const input of body.querySelectorAll('input')) input.disabled = !p.sim[flag]
        }
        on.onchange = () => {
          p.sim[flag] = on.checked
          show()
          onChange()
        }
      }
      for (const spec of specs) {
        const row = slider(spec, p.sim, title === 'Sun' ? changed : onChange)
        if (flag) row.querySelector('input').disabled = !p.sim[flag]
        if (title === 'Sun') linked.push(row)
        body.append(row)
      }
      if (flag === 'low') {
        const row = slider(['cloudShadows', 'Shadows on the sea', 0, 1, '', 2, , 'Seen best from a few hundred metres up'], p, onChange)
        row.querySelector('input').disabled = !p.sim.low
        body.append(row)
      }
      container.append(body)
      if (title === 'Sun') {
        // The water's own share of the sun.
        body.append(slider(['glint', 'Sun glint on the water', 0, 2, '×', 2], p, onChange), slider(['glow', 'Bloom', 0, 3, '×', 2], p, onChange))
      }
    }
  }
}
// The camera's exposure and colour, under the lens controls. The falloff is the vignette there,
// and each scene keeps the response its camera was measured to have.
export function buildRecording(container, p, onChange) {
  heading(container, 'Exposure and color')
  for (const [, specs] of groups.Camera)
    for (const spec of specs)
      if (['exposure', 'follow', 'warmth', 'tint', 'blueHue', 'colour'].includes(spec[0]))
        container.append(slider(spec, p.sim, onChange))
}
