// The excerpts in the guide are read from the running renderer, using the
// first and last strings as inclusive boundaries.
const waves =
  '<a href="https://uhslc.soest.hawaii.edu/ocn620/notes/surface-waves-1.html">University of Hawaiʻi, Surface waves</a>'
const optics =
  '<a href="https://www.pbr-book.org/4ed/Reflection_Models/Specular_Reflection_and_Transmission">Physically Based Rendering, §9.3</a>'
const detail =
  '<a href="https://morpho.inrialpes.fr/Publications/2010/BNH10/article.pdf">Bruneton, Neyret and Holzschuch on ocean rendering</a>'
const whitecaps =
  '<a href="https://doi.org/10.1029/2008GL036165">Callaghan and colleagues, 2008</a>'

export const chapters = [
  {
    slug: 'layers',
    label: 'Wave layers',
    title: 'One surface, four scales',
    intro:
      'Swells lift whole regions of water. Shorter waves ride over them, and tiny ripples tilt the surface enough to change its color. Use Solo to see what each layer contributes.',
    task: 'Solo the swells, then add the ripples. Watch how much the image changes while the height profile barely moves.',
    notes: [
      [
        'How the surface is built',
        `<p>The simulator starts with a list of traveling sine waves. Each has a direction, wavelength, amplitude and starting phase. The phase is random but repeatable. Switching a band off and on brings back the same waves at the current time.</p>
      <p>The GPU stores each band on a separate 256 × 256 frequency grid. A two-dimensional inverse fast Fourier transform (FFT) adds the waves efficiently. The visible mesh samples all four grids at the same point in the water.</p>
      <p><b>Established mathematics.</b> The FFT evaluates a finite sum. Adding independent waves is physically justified for small disturbances in linear wave theory. See ${waves}.</p>
      <p><b>What the footage tells us.</b> A network trained on rendered seas reads the height and slope of the water from the footage, and the wave settings are fitted to that. Long, low swells leave few traces in the picture, so their height is the least certain.</p>`,
      ],
      [
        'Why small ripples matter',
        `<p>A wave of amplitude <i>a</i> and wavelength <i>λ</i> has maximum slope 2π<i>a</i>/<i>λ</i>. A 1 mm ripple spanning 10 cm can tilt a surface as much as a 10 cm swell spanning 10 m.</p>
      <p><b>Model choice.</b> I chose four overlapping ranges of wavelengths and fitted their strengths to footage. The simulation sets the root mean square (RMS) slope of each band before sharpening or coupling. The percentage bars use the actual starting amplitudes. Each wave contributes a²/2 to height variance and (2πa/λ)²/2 to slope variance.</p>
      <p><b>Look for</b> repeating patterns. Each grid tiles in space. Different tile sizes and orientations make repetition less obvious, but a solo layer can reveal it.</p>`,
      ],
    ],
    code: [
      ['spectrum.js', 'const strengths =', 'const direction ='],
      ['spectrum.js', 'const h = (g', 'data[n + 1] *= scale'],
      ['fft.glsl', 'void main()', 'frag=a+cos'],
      ['heave.glsl', 'vec4 windSea=', 'offset.xz=turn'],
    ],
  },
  {
    slug: 'direction',
    label: 'Direction',
    title: 'Which way do waves travel?',
    intro:
      'A swell can keep a single bearing for a long distance. The shorter waves spread across two groups of directions. Ripples start out with equal expected energy in every direction.',
    task: 'Start with the swells alone. Turn the bearing while spread is 0°, then widen the spread. Select Waves and try changing the crossing angle.',
    view: 1,
    split: true,
    notes: [
      [
        'Reading the direction plots',
        `<p>Each spoke collects the slope variance of waves traveling in a 10° sector. Up is forward and right is +90°. Spoke lengths are relative to the strongest sector <em>in that band</em>. Two opposing peaks still show up even when the net travel is nearly zero.</p>
      <p><b>Exact construction.</b> At zero swell spread every active swell travels along one grid axis. Rotating the grid preserves a perfectly straight crest at any bearing. The wavelengths still differ, so the distance between crests varies.</p>
      <p>This experiment starts at a 24° bearing with zero spread and a 5.5% RMS swell slope to make the fronts easy to see. Wave layers shows the recorded fits. Each chapter keeps its own settings.</p>`,
      ],
      [
        'Where randomness enters',
        `<p><b>Model choice.</b> A bell-shaped angular distribution sets the swell spread. Two such distributions straddle the wind-wave bearing. The crossing angle is their full separation. Shorter wind waves put a larger share of their energy into all directions.</p>
      <p>Each ripple grid draws random phases and amplitudes without a preferred bearing. A finite draw still has small imbalances. Local displacement by other waves can organize those ripples after they form.</p>
      <p><b>Look for</b> a jump from orderly to chaotic motion between bands. The model fits the distributions separately. It does not derive them from a measured wind history.</p>`,
      ],
    ],
    code: [
      ['spectrum.js', 'let density =', 'density = lobes'],
      ['common.glsl', 'vec2 swellCoords', 'vec2 swellCoords'],
      ['normal.glsl', 'if(c==2){', 'slope=vec4(s,'],
    ],
  },
  {
    slug: 'motion',
    label: 'Motion',
    title: 'A slow rhythm, a fast crest',
    intro:
      'Long swells take more time to pass a fixed point, yet their crests move farther per second. Select a band to see its range of waves. The trace below follows one ideal wave at the band’s central wavelength.',
    task: 'Pause and step forward one frame. Compare the fraction of a cycle covered by a swell and by a fine ripple. Use 0.1× to follow the shortest waves.',
    notes: [
      [
        'What the physics determines',
        `<p>Every frequency in the renderer advances its own phase. For a small-amplitude wave on deep water, gravity and surface tension give the following dispersion relation.</p>
      <span class="equation">k = 2π / λ<br>ω² = 9.81 k + 0.000074 k³<br>T = 2π / ω &nbsp; · &nbsp; c = ω / k</span>
      <p><i>k</i> measures radians per metre, <i>ω</i> radians per second, <i>T</i> seconds per cycle and <i>c</i> crest speed. The two terms balance near 1.73 cm. The 3.6 cm band feels both, with gravity still stronger at its center. See ${waves}.</p>`,
      ],
      [
        'What the equation leaves open',
        `<p><b>Established under assumptions.</b> This is the linear, inviscid deep-water result with a fixed surface tension to density ratio. The displayed speeds describe individual phases. Wave groups and water particles move differently.</p>
      <p><b>Model choice.</b> The amplitudes persist. The simulation advances a spectrum chosen at the start. It omits ongoing energy input, dissipation and a full calculation of energy exchange between frequencies.</p>
      <p><b>Look for</b> patterns that stay coherent too long. Small waves can also seem to reverse if playback skips too many phases. Slow the clock to separate those effects.</p>`,
      ],
    ],
    code: [
      ['spectrum.js', 'export const angularFrequency', 'export const angularFrequency'],
      ['evolve.glsl', 'vec2 wave(', 'frag=vec4(h,'],
      ['fft.glsl', 'int i=vertical', 'frag=a+cos'],
    ],
  },
  {
    slug: 'crests',
    label: 'Crests',
    title: 'Where a crest sharpens',
    intro:
      'A sum of sine waves makes relatively rounded peaks. The renderer pushes nearby points together and adds extra height where wind waves converge. The long swells keep their original shape.',
    task: 'Pause on a bright ridge in Compression. Switch between Linear and Shaped. If the color suggests a much steeper crest than the profile shows, inspect Tilt next.',
    view: 3,
    split: true,
    notes: [
      [
        'Two ways to sharpen a wave',
        `<p><b>Sharpness</b> scales the sideways displacement of wind waves. Near a crest this can bring samples closer together. <b>Focusing</b> changes height and horizontal displacement in a separate step before sharpness is applied.</p>
      <p>The shape correction uses height <i>h</i> and the unscaled horizontal displacement <i>D</i>. For one sinusoid, h² − |D|² produces a second harmonic locked to the crest. The code also estimates the strongest local squeeze to emphasize peaks.</p>
      <p><b>Approximation.</b> The extra harmonic has a physical motivation. Its envelope, limits and numerical coefficients are chosen for appearance. Large settings can fold the surface.</p>`,
      ],
      [
        'How the layers interact',
        `<p>Compression displays 1 − J for the wind waves. <i>J</i> is the local horizontal area ratio after displacement. Positive values indicate crowding, negative values indicate spreading. A value of one would mean collapse to zero area.</p>
      <p><b>Model choice.</b> The swell’s horizontal motion can carry the wind waves, and its convergence changes their shading strength. Wind-wave displacement shifts the positions sampled for ripples. Compression also changes their amplitude. The interaction switch removes those cross-band effects.</p>
      <p><b>Look for</b> fine texture clumping in lockstep with every large crest. These are one-way responses. The smaller waves never push back on the swells.</p>`,
      ],
      [
        'When a crest breaks',
        `<p>The scenes shown here are calm. Give a scene wind in the simulator, or open Storm, and its crests turn white where swell and wind waves together squeeze the surface most. From 13 m/s the wind draws the foam out into streaks. Spray flies off the crests from 11 m/s.</p>
      <p><b>What was measured.</b> The share of the sea that is white at a given wind follows photographs taken from a ship. See ${whitecaps}. The first whitecaps show at 3.7 m/s, about 7 knots.</p>
      <p><b>Model choice.</b> The renderer sets a limit on the squeeze so that this share lies above it. It keeps no record of older foam. A crest moves on at a known speed, so the foam it left behind is found by looking ahead to where that crest stands now.</p>
      <p><b>Look for</b> foam that forms and fades with no change in the shape of the wave. Real breaking takes energy out of a crest and lowers it.</p>`,
      ],
    ],
    code: [
      ['crest.glsl', 'float compression=', 'frag.zw*='],
      ['normal.glsl', 'float shape=', 'return texelFetch'],
      ['water.glsl', 'float compression=textureLod', 'A*=vec4'],
      ['heave.glsl', 'vec2 capillary=', 'offset+=ripple'],
      ['breaker.glsl', 'float breaker(', 'return 1./'],
    ],
  },
  {
    slug: 'shading',
    label: 'Water color',
    title: 'Why a wave face goes dark',
    intro:
      'A small tilt can shift a wave from dark to bright. The teal curve shows the fraction of light reflected by a smooth surface. In Mirrored share, each gold dot shows how much of one pixel’s light on the dashed line is reflected sky.',
    task: 'Pick a dark face. Switch from Mirrored share to Fresnel and move the divider across it. Turn the light from the water body down to zero. What is left is the mirror.',
    view: 6,
    split: true,
    notes: [
      [
        'A physical reference',
        `<p>The shader estimates a local normal, the arrow perpendicular to a small patch of water. It uses the law of reflection to find the outgoing direction. Both the angle to the eye and the reflected direction change as the wave tilts.</p>
      <p><b>Established optics.</b> The Fresnel view evaluates the exact unpolarized equations for a smooth interface with refractive indices 1 and 1.333. It gives about 2% at normal incidence and approaches 100% at grazing incidence. The renderer itself uses a close approximation, 0.02 + 0.98(1 − cos θ)<sup>5</sup>. See ${optics}.</p>
      <p>The plot measures the angle between the normal and the line of sight. Tilt in the profile measures the angle from vertical. The two can differ widely on the same patch.</p>
      <p>The gold dots and the curve measure different things. The dots count light: a face that reflects little can still be mostly mirror if the sky it reflects is bright and the water below is dark.</p>`,
      ],
      [
        'How the simulator picks a color',
        `<p>All light is added in linear units, then passed through the response curve measured for the camera that filmed the shot.</p>
      <p><b>Mirrored sky.</b> A pixel covers many slopes. The shader averages the reflected sky over their spread along the line of sight. Each slope counts by the area it shows the eye. Slopes tilted away hide behind those tilted towards you, so distant water shows more of its near faces.</p>
      <p><b>Water body.</b> What is not reflected enters the water. A single color per shot stands for the light that a level sea scatters back up. Near the eye, a small network brightens waves with the sun behind them and darkens those in the shade.</p>
      <p><b>Sun and air.</b> The sun is mirrored by the same slopes. Haze mixes in the horizon’s light with distance.</p>
      <p><b>Clouds and rain.</b> Low clouds can take the sun from patches of the sea. The mirrored sky stays, so a shadow shows most in the glitter and in the water body. Rain roughens the surface. Near the eye each drop leaves a ring, farther out only the added roughness counts.</p>
      <p><b>Look for</b> a wrong sky before a wrong wave. The camera sees only part of the sky it mirrors, and the rest is a computed one. The renderer does not trace light through the water. The network learned from paths that were traced in advance.</p>`,
      ],
    ],
    code: [
      ['water.glsl', 'vec3 n=normalize(vec3(slope', 'vec3 r=reflect(v,n)'],
      ['inspect.glsl', 'float boundaryFresnel', 'return .5*'],
      ['water.glsl', 'vec3 optical(', 'return sum/total'],
      ['water.glsl', 'vec3 visibleFacet(', 'return normalize(vec3(slope.x'],
      ['water.glsl', 'float mirrored;', 'vec3 col=255.*encode'],
    ],
  },
  {
    slug: 'filter',
    label: 'Fine detail',
    title: 'When ripples get too small',
    intro:
      'A distant pixel can cover many small waves. The renderer averages their slopes over an estimated patch of water. Switch to unfiltered slopes to see the flicker that averaging is meant to prevent.',
    task: 'Play at full speed and compare the far edge with filtering on and off. Then pause and increase the filter bias. Notice where distinct ridges start disappearing.',
    view: 5,
    split: true,
    notes: [
      [
        'One surface at every scale',
        `<p>Mesh vertices sample displacement at a resolution chosen from the mesh spacing. The water shader separately estimates the footprint of a pixel using changes in surface coordinates between neighboring pixels. It takes up to five samples along the longer direction.</p>
      <p><b>Rendering approximation.</b> The false color shows the effective footprint before the bias. Its logarithmic scale spans 1 mm to 1 m. Adding one to the bias requests a coarser mip level, doubling the nominal sampling width. The estimated patch also depends on the preset and render resolution.</p>`,
      ],
      [
        'What survives the averaging',
        `<p>Opposite tilts can average to a flat patch even if it is rough. The renderer stores mean slope and mean squared slope separately. Their difference below gives variance in each of two directions.</p>
      <span class="equation">Var(s) = mean(s²) − mean(s)²</span>
      <p>The variance identity is exact. Estimating the distribution with filtered textures and combining bands are approximations. This guide isolates water color, which mostly uses the averaged normal. For background on scale transitions see ${detail}.</p>
      <p><b>Look for</b> a moving seam or a sudden loss of contrast. The unfiltered test samples slope textures at their finest level. The displaced mesh and its own filtering are unchanged.</p>`,
      ],
    ],
    code: [
      ['mesh.glsl', 'float cell=', 'vec3 offset=heave'],
      ['water.glsl', 'vec4 filtered', 'return mean;'],
      ['water.glsl', 'float span=clamp', 'float lod=log2'],
      ['water.glsl', 'vec2 moment=coverage', 'vec2 variance='],
    ],
  },
  {
    slug: 'camera',
    label: 'Camera',
    title: 'What the camera adds',
    intro:
      'After the water is shaded, the picture passes through a model of a camera. Its blur is off by default, except for the defocus of Sunset. Turn it on or off here to see how much of a recording’s look comes from its lens and shutter.',
    task: 'Switch between As drawn and As filmed. Then raise Defocus and move the focus distance from the near water to the far edge.',
    notes: [
      [
        'Four kinds of blur',
        `<p><b>Lens softness.</b> A real lens and sensor spread each point of light over a small spot. The spot is modeled as a Gaussian, with its width fitted to each recording. 100% is as soft as the footage. It also widens the patch of water each pixel averages.</p>
      <p><b>Defocus.</b> Blur grows with the difference in <i>inverse</i> distance from the plane of focus. That is why distant water stays evenly sharp or evenly soft, while close water changes quickly.</p>
      <span class="equation">blur ∝ aperture × | 1/distance − 1/focus |</span>
      <p>It works on the finished picture and its depth, so it cannot show what a blurred foreground hides.</p>
      <p><b>Motion blur.</b> A shutter gathers light over time. 180° means open for half of a frame at 24 frames per second. The renderer averages only two moments, so very fast motion shows two faint copies instead of a smear.</p>
      <p><b>Resolution.</b> A picture with fewer pixels than the screen is stretched and looks soft. Auto quality in the simulator draws every screen pixel up to 2160 lines, and steps down if the computer cannot keep up. This blur is not part of the camera.</p>`,
      ],
      [
        'From light to screen color',
        `<p><b>Linear light.</b> Reflections, haze and sunlight are added as amounts of light, where twice the number is twice the light. Lens softness and defocus also spread light in clips with a measured camera curve, so a glint brighter than white stays white as it blurs. In Sunset the blur works on picture values instead, as do bloom, vignette and the two shutter moments everywhere.</p>
      <p><b>The camera’s curve.</b> A camera compresses light into picture values, and each does so differently. The curves are: a 2.2 power curve; HLG, the high dynamic range curve; the same camera’s standard look; and the drone’s own curve. The last two were measured from the footage.</p>
      <p><b>Color spaces.</b> HLG clips use the wide BT.2020 primaries. The renderer converts them to ordinary BT.709 color for standard displays. Very saturated colors are clipped. The canvas is shown as sRGB.</p>
      <p><b>Finishing.</b> Bloom spreads a small part of the light that is brighter than white, such as sun glints, over the picture around it. It is on in every scene. Vignette darkens the corners. Both are matched by eye to footage and have sliders. Exposure multiplies the picture values. Noise of about half a step of an 8-bit screen, always on, hides bands in smooth skies.</p>
      <p><b>Look for</b> softness that remains with everything here at zero. It comes from the water: from averaging waves smaller than a pixel, or from the roughness that stands for them.</p>`,
      ],
    ],
    code: [
      ['lens.glsl', 'vec4 lensSample', 'float width='],
      ['coc.glsl', 'float defocus(vec2 p){', 'return clamp'],
      ['lens.glsl', 'void main(){', 'frag=vec4(col,1.)'],
      ['common.glsl', 'vec3 encodeAs(', 'vec3 encode(vec3 x){'],
    ],
  },
]
