import { filmedLens } from './lib/calibration.js'
import { focusText, focusTick, focusDistance } from './controls.js'
import { bands, lengths, distance, timing } from './guide-model.js'
const $ = (id) => document.getElementById(id)
const percent = (x) => (100 * x).toFixed(1) + '%'
const angle = (x) => Math.round((x * 180) / Math.PI) + '°'
const fixed = (x) => x.toFixed(2)

function proportions(stats, mask) {
  const visible = stats.map((s, i) => (mask & (1 << i) ? s : { slope: 0, height: 0 }))
  const mark = (type, label) => {
    const total = visible.reduce((n, s) => s[type] + n, 0)
    const unit =
      type === 'height' ? (total > 0 ? distance(Math.sqrt(total)) : '0 m') : percent(Math.sqrt(total))
    const pieces = visible.map((s, i) => {
      const part = s[type] / (total || 1)
      const text = bands[i].name + ' ' + percent(part)
      return (
        '<span style="background:' +
        bands[i].color +
        ';width:' +
        part * 100 +
        '%" title="' +
        text +
        '" aria-label="' +
        text +
        '">' +
        (part >= 0.13 ? Math.round(part * 100) + '%' : '') +
        '</span>'
      )
    })
    return (
      '<div class="statLine">' +
      label +
      '<span>' +
      unit +
      ' RMS</span></div><div class="shares">' +
      pieces.join('') +
      '</div>'
    )
  }
  const share = (type) => percent(visible[0][type] / visible.reduce((sum, b) => sum + b[type], 0))
  const note = !mask
    ? 'All layers are off. The remaining color gradient comes from viewing angle and distance.'
    : mask === 1
      ? 'Only swells are visible. Add ripples to see how tilt changes before height does.'
      : mask & 1
        ? 'Before shaping, swells contribute ' +
          share('height') +
          ' of height variance and ' +
          share('slope') +
          ' of slope variance.'
        : 'These shares describe the active bands before crest shaping and filtering.'
  return (
    mark('height', 'Height variance') + mark('slope', 'Slope variance') + '<p class="micro">' + note + '</p>'
  )
}

function rose(s, color) {
  const max = Math.max(...s.rose) || 1
  const points = Array.from(s.rose, (v, i) => {
    const a = (i * Math.PI) / 18,
      r = (38 * v) / max
    return '<path d="M48 48l' + (r * Math.sin(a)).toFixed(2) + ' ' + (-r * Math.cos(a)).toFixed(2) + '"/>'
  })
  return (
    '<svg viewBox="0 0 96 96" aria-hidden="true"><g stroke="currentColor" opacity=".22" stroke-width="1"><circle cx="48" cy="48" r="38"/><circle cx="48" cy="48" r="19"/><path d="M6 48h84M48 6v84"/></g><g stroke="' +
    color +
    '" stroke-width="3.3">' +
    points.join('') +
    '</g><path d="m45 6 3-4 3 4"/></svg>'
  )
}

export function drawRoses(stats) {
  if (!$('roses')) return
  $('roses')
    .querySelectorAll('i')
    .forEach((el, i) => {
      el.innerHTML = rose(stats[i], bands[i].color)
    })
}

function control(label, min, max, step, value, format, update) {
  const el = document.createElement('label')
  el.className = 'adjust'
  el.innerHTML =
    '<span class="statLine"><span>' +
    label +
    '</span><span class="value"></span></span><input type="range" aria-label="' +
    label +
    '">'
  const input = el.querySelector('input')
  Object.assign(input, { min, max, step, value })
  const show = (v) => {
    const txt = format(v)
    el.querySelector('.value').textContent = txt
    input.setAttribute('aria-valuetext', txt)
    input.style.setProperty('--progress', ((v - min) * 100) / (max - min) + '%')
  }
  show(value)
  input.oninput = () => {
    const v = +input.value
    show(v)
    update(v)
  }
  $('experiment').append(el)
  return input
}

function group(label, items, value, update) {
  const box = document.createElement('div')
  box.className = 'group'
  box.role = 'group'
  box.setAttribute('aria-label', label)
  items.forEach(([name, key]) => {
    const b = document.createElement('button')
    b.textContent = name
    b.setAttribute('aria-pressed', key === value)
    b.onclick = () => {
      for (const btn of box.children) btn.setAttribute('aria-pressed', btn === b)
      update(key)
    }
    box.append(b)
  })
  $('experiment').append(box)
}

export function controls(slug, s, base, stats, changed) {
  const panel = $('experiment')
  panel.replaceChildren()
  const add = (html) => panel.insertAdjacentHTML('beforeend', html)
  const values = lengths(base)
  const set = (k, v) => {
    s[k] = v
    changed()
  }
  const param = (key, label, min, max, step, fmt = fixed, factor = 1) => {
    const v = (s.edits[key] ?? base[key]) / factor
    return control(label, min, max, step, v, fmt, (x) => {
      s.edits[key] = x * factor
      changed(slug === 'direction')
    })
  }
  if (slug === 'layers') {
    add(
      '<div class="bandList">' +
        bands
          .map(
            (b, i) =>
              '<div class="band"><label><input type="checkbox" style="accent-color:' +
              b.color +
              '">' +
              b.name +
              '</label><span>' +
              distance(values[i]) +
              '</span><button>Solo</button></div>',
          )
          .join('') +
        '</div><div class="subline"><span>Central wavelengths</span><button id="allOn">Enable all</button></div><div id="shares"></div>',
    )
    const refresh = () => {
      panel.querySelectorAll('.band').forEach((el, i) => {
        el.querySelector('input').checked = !!(s.mask & (1 << i))
        const solo = el.querySelector('button')
        solo.setAttribute('aria-pressed', s.mask === 1 << i)
        solo.setAttribute('aria-label', 'Solo ' + bands[i].name)
      })
      $('shares').innerHTML = proportions(stats, s.mask)
      $('allOn').disabled = s.mask === 15
    }
    panel.querySelectorAll('.band').forEach((el, i) => {
      el.querySelector('input').onchange = () => {
        set('mask', s.mask ^ (1 << i))
        refresh()
      }
      el.querySelector('button').onclick = () => {
        set('mask', s.mask === 1 << i ? 15 : 1 << i)
        refresh()
      }
    })
    $('allOn').onclick = () => {
      set('mask', 15)
      refresh()
    }
    refresh()
  } else if (slug === 'direction') {
    add(
      '<div id="roses">' +
        bands
          .map(
            (b, i) =>
              '<button aria-label="Isolate ' +
              b.name +
              '"><i></i>' +
              ['Swells', 'Waves', 'Ripples', 'Fine'][i] +
              '</button>',
          )
          .join('') +
        '</div><div class="subline"><span>Travel direction · forward ↑</span><button id="allOn">Show all</button></div>',
    )
    drawRoses(stats)
    const choose = (mask) => {
      s.mask = mask
      $('roses')
        .querySelectorAll('button')
        .forEach((el, i) => el.setAttribute('aria-pressed', mask === 1 << i))
      $('allOn').disabled = mask === 15
      changed()
    }
    $('roses')
      .querySelectorAll('button')
      .forEach((el, i) => (el.onclick = () => choose(1 << i)))
    $('allOn').onclick = () => choose(15)
    choose(s.mask)
    const rad = Math.PI / 180
    const deg = (x) => angle(x * rad)
    param('swellHeading', 'Swell bearing', -180, 180, 1, (x) => Math.round(x) + '°')
    param('swellSpread', 'Swell spread', 0, 60, 1, deg, rad)
    param('direction', 'Wave bearing', -180, 180, 1, (x) => Math.round(x) + '°')
    param('spread', 'Wave spread', 0, 138, 1, deg, rad)
    param('crossing', 'Crossing angle', 0, 180, 1, deg, rad / 2)
  } else if (slug === 'motion') {
    const rows = values.map((v, i) => {
      const { speed, period } = timing(v)
      return (
        '<button><span>' +
        bands[i].name +
        '</span><span>' +
        distance(v) +
        '</span><span>' +
        period.toFixed(2) +
        ' s</span><span>' +
        speed.toFixed(2) +
        '</span></button>'
      )
    })
    add(
      '<div id="motion"><div><span>Band</span><span>Length</span><span>Period</span><span>m/s</span></div>' +
        rows.join('') +
        '</div><canvas id="ideal" aria-label="One sinusoidal component over two wavelengths"></canvas><div class="subline"><span>Two wavelengths · ideal wave</span><span id="waveSpan"></span></div>',
    )
    const choose = (mask) => {
      s.mask = mask
      $('motion')
        .querySelectorAll('button')
        .forEach((el, i) => el.setAttribute('aria-pressed', mask === 1 << i))
      $('waveSpan').textContent = distance(values[Math.log2(mask)] * 2) + ' across'
      changed()
    }
    $('motion')
      .querySelectorAll('button')
      .forEach((el, i) => (el.onclick = () => choose(1 << i)))
    choose(s.mask)
    const speeds = values.map((lambda) => timing(lambda).speed)
    add(
      '<p class="micro">One swell crest travels ' +
        (speeds[0] / speeds[1]).toFixed(1) +
        ' times as fast as a wind-wave crest at these wavelengths.</p>',
    )
  } else if (slug === 'crests') {
    group(
      'Layers',
      [
        ['Wind waves', 2],
        ['All layers', 15],
      ],
      s.mask,
      (x) => set('mask', x),
    )
    group(
      'Wind-wave shape',
      [
        ['Linear', true],
        ['Shaped', false],
      ],
      s.linear,
      (x) => {
        set('linear', x)
        sharp.disabled = focus.disabled = x
      },
    )
    const sharp = param('chop', 'Crest sharpness', 0, 2, 0.01)
    const focus = param('crestFocus', 'Crest focusing', 0, 1.5, 0.01)
    sharp.disabled = focus.disabled = s.linear
    add(
      '<label class="check"><input type="checkbox" id="coupled">Layer interaction</label><p class="micro" id="coupling"></p>',
    )
    const sync = () => {
      $('coupled').checked = s.coupled
      $('coupled').disabled = s.mask === 2
      $('coupling').textContent =
        s.mask === 2
          ? 'Choose All layers to see how compression changes the short waves.'
          : 'This switch controls the drift and compression transferred between layers.'
    }
    $('coupled').onchange = () => {
      set('coupled', $('coupled').checked)
    }
    panel.querySelector('.group').addEventListener('click', sync)
    sync()
  } else if (slug === 'shading') {
    control(
      'Light from the water body',
      0,
      4,
      0.01,
      s.body,
      (x) => Math.round(100 * x) + '%',
      (x) => set('body', x),
    )
    param('baseRoughness2', 'Unresolved roughness', 0.00005, 0.03, 0.00005, (x) => (100 * Math.sqrt(x)).toFixed(1) + '%')
    param('fogReach', 'Haze', 0, 0.5, 0.001, (x) => x.toFixed(3))
    add('<p class="micro">Roughness is the RMS slope of waves too short to draw. The water geometry stays fixed.</p>')
    const bound = document.createElement('canvas')
    bound.id = 'fresnelPlot'
    bound.setAttribute(
      'aria-label',
      'Fresnel reflectance by incidence angle. Mirrored share adds the part of each pixel’s light that is reflected sky.',
    )
    panel.append(bound)
  } else if (slug === 'camera') {
    const pct = (x) => Math.round(100 * x) + '%'
    const filmed = filmedLens[base.name === 'sunset' ? 1 : 0]
    const lens = (k) => s.edits[k] ?? base[k]
    const same = (wanted) => Object.keys(filmed).every((k) => lens(k) === wanted(k))
    group(
      'Lens',
      [
        ['As drawn', 'drawn'],
        ['As filmed', 'filmed'],
      ],
      same(() => 0) ? 'drawn' : same((k) => filmed[k]) ? 'filmed' : '',
      (x) => {
        for (const k in filmed) s.edits[k] = x === 'filmed' ? filmed[k] : 0
        changed()
        controls(slug, s, base, stats, changed)
      },
    )
    param('lensBlur', 'Lens softness', 0, 2, 0.01, pct)
    param('aperture', 'Defocus', 0, 1.8, 0.01, pct)
    control('Focus distance', 0, 1000, 1, focusTick(lens('focus')), (v) => focusText(focusDistance(v)), (v) => {
      s.edits.focus = focusDistance(v)
      changed()
    })
    param('blur', 'Motion blur', 0, 2, 0.01, (x) => Math.round(180 * x) + '°')
    param('glow', 'Bloom', 0, 3, 0.01, pct)
    param('vignette', 'Vignette', 0, 2, 0.01, pct)
    param('exposure', 'Exposure', 0.4, 1.65, 0.01, (x) => x.toFixed(2) + '×')
    add('<p class="micro">The profile and brightness readings are taken before the lens.</p>')
  } else {
    group(
      'Slope textures',
      [
        ['Filtered', false],
        ['Unfiltered', true],
      ],
      s.raw,
      (x) => {
        set('raw', x)
      },
    )
    param('softness', 'Filter bias', -2, 2, 0.01, (x) => (x > 0 ? '+' : '') + x.toFixed(2))
    add(
      '<p class="micro">The bias shifts the texture level by powers of two. With unfiltered slopes it still affects displacement samples used for ripple drift and compression.</p><h4 class="caption">Render resolution</h4>',
    )
    group(
      'Render resolution',
      [
        ['Auto', 0],
        ['540p', 540],
        ['1080p', 1080],
        ['2160p', 2160],
      ],
      s.resolution,
      (x) => {
        delete s.size
        $('screen').style.aspectRatio = ''
        set('resolution', x)
      },
    )
    add('<p class="micro" id="resolution"></p>')
  }
}
