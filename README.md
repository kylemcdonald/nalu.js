# nalu.js

Nalu means wave or surf in Hawaiian. This library renders an open ocean and its sky in WebGL 2. The included **Ocean Water** demo adds a free camera, a Cape Dory 27 and a Yamaha 23 ft skiff with an Enduro 40 outboard.

## Run Ocean Water

Run `npm start` with Node.js 22 or later. Open port 8791 in a browser with hardware acceleration and floating-point WebGL render targets. Set `PORT` to change the port. The server listens on all interfaces. No build or dependency install is required. You can also serve `web/` as a static site.

The demo opens on **Boats**, with the speedboat running a figure eight at 25 knots. Choose **Daytime**, **Sunset**, **Cloudy**, **Boats**, **Low sun** or **Storm** with the scene buttons or keys 1–6. Each preset keeps its own settings until you reset it or reload the page. **Controls → Camera → Simulation speed** adjusts the clock for that scene.

In **Boats**, drag to orbit the boat. Use the two icons in **Controls → Boats** to switch between the Cape Dory 27 and Yamaha 23 on the same sea. The sailboat holds a straight course at 8 knots. The speedboat reaches 25 knots at the crossing of its figure eight and slows through the turns. The camera and wake settings stay in place. The speed readout beside the compass shows the actual speed.

Try turning off **Follow boat** and setting **Top speed** to zero. Watch the ripples spread past the foam they left behind. Press **Space** to pause, then vary **Foam persistence** to see how much of the older foam remains. **Wake foam** controls the amount of visible foam, **Wake turbulence** adjusts its roughness and **Wave height** scales the displacement.

| Action | Control |
| --- | --- |
| Look around | Drag |
| Zoom | Wheel, trackpad or pinch |
| Fly horizontally | W A S D or slide two fingers |
| Descend or climb | Q or E |
| Fly faster | Hold Shift |
| Set focus | Shift-click, or G for the center |
| Pause the water while moving the camera | Space |
| Controls, hide interface, fullscreen | R, H, F |

Under **Sky → Location**, choose a place, date and local time to position the sun and stars. These settings change the light over the sea. The water itself comes from the preset. Open **Guide** for interactive cross sections and excerpts from the shaders that draw them.

## Use the library

Copy [web/lib](web/lib) into your static assets as a directory. Keep the shaders, workers, images and data alongside their modules. The package also exports the same entry point as `nalu.js`. If you bundle the JavaScript, make sure the asset URLs relative to the modules still resolve.

```html
<canvas id="ocean" width="1280" height="720"></canvas>
<script type="module">
  import { createOcean, createScene, setSky } from './lib/nalu.js'

  const ocean = await createOcean(document.querySelector('#ocean'))
  const scene = createScene('cloudy')
  setSky(scene.sim, 'place', 'auckland')
  setSky(scene.sim, 'hour', 16.5)
  await ocean.prepare(scene)

  const start = performance.now()
  let frame
  function draw(now) {
    ocean.render((now - start) / 1000, scene)
    frame = requestAnimationFrame(draw)
  }
  frame = requestAnimationFrame(draw)

  function stop() {
    cancelAnimationFrame(frame)
    ocean.dispose()
  }
  window.addEventListener('pagehide', stop, { once: true })
</script>
```

### Scene state

- `createScene(name)` returns an independent, mutable scene. `sceneNames` lists the six keys. The default is `daytime`.
- `scene.camera.pos` is [x, z] in metres. With `scene.followBoat` enabled, it is an offset from the boat along the world axes. At zero yaw the eye looks along +z, with +x to the right. Height is in metres above mean sea level. Yaw and pitch are radians. A negative pitch looks down.
- `scene.focal` is a focal length in pixels on a 960 × 540 reference sensor. The horizontal field of view at 16∶9 is `2 * Math.atan(480 / scene.focal)` radians.
- `setWeather(scene, key)` loads a sky from `skyNames`. `setSky(scene.sim, key, value)` links `place`, `day` (1-based day of this year), `hour` (decimal local hours), `sunElevation` and `sunAzimuth` (degrees). Find place keys in `places`.
- For water parameters and ranges see [controls.js](web/controls.js). Wave headings are in degrees and angular spreads in the scene object are radians. [spectrum.js](web/lib/spectrum.js) exposes the spectral coefficients, tile sizes and gravity-capillary dispersion relation.

### Rendering

`createOcean(canvas, options)` takes ownership of a canvas's WebGL context. You own the clock, inputs and animation loop. Importing the module installs no controls.

| Method | Behavior |
| --- | --- |
| `await ocean.prepare(scene)` | Optionally precompute the wave spectrum and initialize the active boat’s GPU resources. |
| `ocean.render(seconds, scene, { width, height })` | Draw at an absolute time. Dimensions default to the canvas buffer. Returns the rendered camera pose, local water level, `yacht` (either vessel's pose, or null) and a `settling` flag. For a still image, redraw at the same time while settling. |
| `ocean.focusAt(x, y)` | Measure distance in metres at normalized screen coordinates from the top left. Zero means infinity. Assign the result to `scene.focus`. |
| `ocean.readSurface(buffer)` | Available with `{ geometry: true }`. Reads the last frame into a `Uint16Array(width * height * 4)` of half-float bits, bottom row first. Channels are height, x slope, z slope and water coverage. |
| `ocean.dispose()` | Terminate workers and release GPU resources. |

`seconds` can be any clock, including the time since 1970. Waves keep their exact phase however large it is. The sky starts over every 48 days, except with `separateClouds`.

The camera can be anywhere. It never goes under a wave: in a high sea it is lifted over the crests that are about to reach it, smoothly and the same for the same time. The sea repeats every 1,049 km along each axis, so positions stay as fine as they are near the origin. Boats are only drawn within 524 km of it. A scene with `waterEnvironment` or `separateClouds` keeps its own coordinates, so stay within a few hundred kilometres of the origin there. The eye stays at least 30 cm above the water.

A sky's exposure depends on the scene, the sky and the height of the sun, and not on what was drawn before. Adding haze or clouds changes how bright the picture is, as it would through a camera with fixed settings.

### Compositing with terrain

Pass `{ width, height, target: { fb } }` to `render` to draw into your own complete WebGL framebuffer at those dimensions. The canvas size stays unchanged. Use the same context for both renderers. Restore the framebuffer, viewport, texture bindings and depth state your next pass needs. The caller owns the output framebuffer and any supplied maps.

Set `scene.separateClouds = true` to use fixed exposure and composite clouds after drawing terrain. Reflections still include the clouds. The returned frame also exposes these textures, owned by nalu and valid until the next draw.

| Field | Contents |
| --- | --- |
| `air`, `response` | Clear sky radiance and the three rows of the camera colour matrix. |
| `clouds` | Premultiplied linear radiance in RGB, remaining **transmission** in A. Composite as `clouds.rgb + clouds.a * background` before the lens response. |
| `shadow`, `shadowOrigin` | Sunward optical depth at the cloud base in R and the share of sunlight that gets through in G, over 160 km, centred at the returned [x, z] in km. Use G when reading a coarse mip level. Used for light shafts in the air. |
| `transmission`, `surfaceSpan` | Direct sunlight reaching sea level through cumulus. Red runs from 0 in shade to 1 in full sun. Covers a 40 km square centred at `shadowOrigin`. The span is zero when this pass is inactive. |
| `ice` | Wind-aligned ice texture for a separate high layer. |
| `deck` | Optional 2048² overhead view. RGBA stores the opacity in each quarter of the low cloud layer from bottom to top. |
| `projection` | Overhead opacity in R and opacity times relative visible height in G. Both mip chains are filtered after integrating each column. |

The separate cloud pass anchors nearby samples to the moving cloud field. It skips empty cells in whole steps so a small camera move preserves the sampling pattern along a ray. When looking up through the low layer, put any higher clouds in the background before applying the low cloud transmission. Reverse the order when looking down from above both layers.

In separate mode, each wave takes its direct solar reflection from the sunlight reaching that point on the sea. The camera can be in shade while the reflection is bright. For other surfaces near sea level, sample `transmission` at `(pointXZ - shadowOrigin) / surfaceSpan + 0.5` using kilometres in the sky frame. The water fades this local test out between 10 and 14.8 km from the camera. Keep the direct reflection separate from any additional diffuse shading.

The GPU traces from sea level toward the sun through the same low clouds used by the view. It averages transmission over the projected sun disc before building the mip chain. A custom field fixed to a cloud epoch uses a 2048² map that translates with the wind. The map is rebuilt on a field or lighting change and when the view moves into a new 10 km cell. Evolving fields use 1024² and refresh with the low cloud shadows.

The sky pass defaults to a maximum of 1080 lines. For an offline render at the full target resolution, set `scene.skyLines` to the output height and `scene.cloudScale` to 1. This increases GPU time and memory use.

Enable the two overhead textures with a positive `scene.sim.deckSpan` in km and low clouds enabled. They cover a square centred on the sky origin at `frame.deckTime`, in seconds on the sky clock. Move them with the low wind for `scene.simStart + seconds - frame.deckTime`. Setting `scene.sim.cloudEpoch = scene.simStart` freezes the large shapes for repeatable seeks. Wind and fine detail continue moving. Set `scene.seek = true` for a camera cut, then clear it. For a curved world, supply `scene.camera.zenith` in the sky frame and `scene.camera.lift` in metres above the tangent plane in addition to height above sea level.

An optional `scene.cloudMoisture = { texture, span, revision }` controls local coverage, shadows and the overhead view. Supply a normalized 2D texture on this context, with the origin at its centre, U increasing along +X and V along +Z. The square spans `span` km. Red 128/255 is neutral. Darker areas erode clouds and brighter areas retain more of each cell. Increment `revision` after an in-place change. With a cloud epoch, the guide moves with the wind from that time. Set `scene.sim.lowStreets = 1` to vary patch orientations and bend bands of dry air.

### Reflecting scene geometry

For an open sea, pass `{ waterEnvironment: glsl }` to `createOcean` and supply any uniforms in `render(t, scene, { environment: uniforms })`. The optional GLSL ES 3.00 source defines two functions. These defaults leave the sea unchanged.

```glsl
float environmentSun(vec3 point) { return 1.; }
vec3 environmentLight(vec3 point, vec3 reflected, vec2 spread, vec3 sky) { return sky; }
```

`point` is the visible wave position in metres, in the same axes as `scene.camera.pos` with Y up. Return direct sun visibility from 0 to 1. This multiplies the light arriving through clouds before glint and bloom. Shaded water retains ambient light.

`environmentLight` returns linear incident radiance along the reflected direction for each wave facet. Replace the covered part of `sky` with scene radiance. Use `decode(rgb)` for colours in the scene's camera response. The renderer applies Fresnel weighting and integrates over unresolved slopes. `spread` holds their standard deviations along and across the view. Use explicit texture LOD in this function, which can run several times per pixel.

Supply textures on the same WebGL context. The hook uses the texture units normally reserved for hulls and wakes, so it cannot be combined with either boat. Two extra 2D samplers fit within the WebGL 2 minimum. Depth comparisons use a `highp sampler2DShadow` and a depth texture configured for comparison.

### Supplying a cumulus field

Pass `{ cumulus: { glsl, uniforms } }` as the second argument to `createOcean` to replace the low cloud model for that instance. The default renderer has no extra downloads. A custom field skips allocation and generation of the built-in billows, model, distance and lighting volumes. The camera, reflection dome, shadow map and overhead projection all call the same GLSL ES 3.00 code.

Provide GLSL without a version directive. This example fills the eastern half of the sky and uses isotropic illumination.

```glsl
vec2 cumulusSample(vec2 at, float h, float foot) {
  float x = cloudFrame(at).x;
  return vec2(step(0., x), max(0., -x));
}
vec3 cumulusLight(vec3 d, float rho, vec3 E, vec3 above, vec3 below) {
  return E / (4. * PI) + .5 * (above + below);
}
```

- `at` is the horizontal displacement from the eye in km. `cloudFrame(at)` gives a position relative to the moving map. `h` runs from 0 at `lowBase` to 1 at `lowBase + lowThick`. `foot` is the filter width in km. Return density multiplied by the desired extinction relative to `lowDense`, and a lower bound in km on the distance to the nearest cloud. Use zero distance when uncertain. The optional `dryness(at)` helper includes the moisture guide.
- The march calls `cumulusLight` immediately after an occupied sample. It receives the unit view ray, density, direct sunlight and the diffuse radiances above and below. Return linear BT.709 source radiance in kcd/m². The march integrates extinction and aerial perspective. Enclose lighting-only code in `#ifdef MARCH` to omit it from the other passes.
- Declare custom uniforms in the GLSL and supply their values by name in `uniforms`. For 2D and 3D samplers use `{ t: texture }`. The caller retains ownership of those textures. Choose unique names to avoid collisions with built-in uniforms.
- With separate layers, `scene.cloudSteps` controls the density of ray samples (default 108). Set `scene.sim.cloudEpoch` for a field whose geometry is fixed in the wind frame. nalu can then translate its shadow map between frames. Increment the moisture revision if the field changes.

To exercise the optional WebGL tests, start the demo and run `npm test` with `NALU_BROWSER_URL` set to the demo root. They use Playwright with Chromium. Set `PLAYWRIGHT_PATH` to an installed module entry point if needed.

### How a frame is drawn

The sea is a mesh of about a million small triangles, and its shader is expensive. To shade each pixel only once, [mesh.glsl](web/lib/mesh.glsl) works out the corners into a texture, [sea.glsl](web/lib/sea.glsl) draws the number of the triangle each pixel shows, and [water.glsl](web/lib/water.glsl) then shades the picture in a single pass. Drawing and shading together would run the shader several times per pixel, because GPUs shade whole 2×2 blocks for every triangle.

### How light moves through the clouds

Light that has met one droplet is followed exactly, along the line to the sun. Most of the light in a cloud has met many. [sky-scatter.glsl](web/lib/sky-scatter.glsl) estimates that part with a network of 162 numbers at each step of the ray, an idea from [Neural Clouds](https://github.com/kylemcdonald/neural-clouds). `settingAt` in [sky-cloud.glsl](web/lib/sky-cloud.glsl) supplies its eight inputs, among them the depth of cloud toward the sun, away from it, above and below.

The network learned from paths traced through the clouds this library draws. [scatter.glsl](offline/scatter.glsl) runs in the browser and calls the same density code and the same `settingAt`. To train it again after changing the shape of the clouds or the inputs, start the demo and run these commands. The trainer needs Python with NumPy and PyTorch. The tracer finds Playwright and Chromium through `PLAYWRIGHT_PATH`, `CHROMIUM_PATH` and `CHROMIUM_FLAGS`.

```sh
node offline/scatter.mjs http://localhost:8791/ data/scatter
python offline/train.py data/scatter --study   # test on kinds of cloud left out of the training
python offline/train.py data/scatter           # write web/lib/sky-scatter.glsl
```

On cloud presets it had not seen, its sunlight was off by 26 to 34% of the mean. The formula it replaced was off by 50 to 69% after matching its brightness, and was otherwise more than twice too bright.

### How light moves through the waves

`bodyColor` is the light that a level sea sends back. Waves change it: they are bright where the sun stands behind them, and dark in the shade of others. [chart.glsl](web/lib/chart.glsl) draws the sea around the eye from above, with the sunlight that enters it. For each corner of the mesh, `lightBehind` in [mesh.glsl](web/lib/mesh.glsl) follows the bent line of sight into the water and adds up light that was scattered once. Where the line reaches the back of a crest, the surface mirrors it down again. [glow.glsl](web/lib/glow.glsl) turns that into the light a path tracer finds, with a network of 117 numbers for each pixel. How much each colour loses per metre follows from `bodyColor`, so any colour works. The effect fades out between 31 and 63 m from the eye, and between 11 and 14 m above the sea. `lightReach`, 70 m unless set, moves the first two: the fade runs from 45 to 90% of it. `backlit` uses 150, since its waves stand higher than the horizon and show from further away. Beyond that, `bodyColor` stays as it is.

`crestAir` puts bubbles under steep crests, from 0 for none to 1 for dense white water. They hang where the waves press the surface together, and thin out within half a metre of depth. A calm sea has none. Only the scene `backlit` starts with some. Sunlight mostly passes them straight ahead, so a crest lights up when the sun stands low behind it. A second network of the same size adds their light to that of the clear water.

The network learned from paths traced under the waves this library draws. [water.glsl](offline/water.glsl) calls the same `heave` and the same inputs. To train it again after changing the waves or the inputs, start the demo and run these commands, with the same tools as for the clouds.

```sh
node offline/water.mjs http://localhost:8791/ data/glow
python offline/train-water.py data/glow --study   # test on seas left out of the training
python offline/train-water.py data/glow           # write web/lib/glow.glsl
python offline/train-water.py data/glow --bubbles # only the network for the bubbles
```

On seas it had not seen, its error was about half that of a level sea. The formula it replaced was no better than a level sea. It leaves out sunlight that passes through a thin crest without being scattered. Of the 800 seas, the 320 steep ones only teach the second network: with them, the first one got worse in all the others.

Waves gather sunlight into lines too fine for the mesh, and bubbles light up along them, so the second network was judged by averages over 64 points that expect about the same light. On unseen seas it took away 40 to 45% of the error of leaving the bubbles out in clear water, and 23 to 25% in murky water. It misses the brightest lines, so the brightest crests come out about half as bright as the traced ones.

### Wind and whitecaps

`windSpeed` in metres per second breaks the crests into foam, from 3.7 m/s (7 knots) up. All scenes but Storm start at 0, without whitecaps, as in the recordings they come from. The waves keep the height you gave them, so raise `waves` and `swell` as well for a rough sea. `whitecaps` scales the share of the sea that is white. At 1 it follows what [Callaghan et al. (2008)](https://doi.org/10.1029/2008GL036165) measured from ships: 1% in 11 m/s and 5% in 20 m/s.

Crests break where wind waves and swell together press the surface most. The white front runs on with the crest, and the foam it leaves stays on the water. At one place foam appears within half a second. The dense white goes with the crest, and the lace it leaves tears into patches and fades over seconds. Seen from above, a patch shrinks to a third in 1.4 s among waves of 5 m, in 2.1 s among 18 m and in 3.1 s among 60 m. That is within the 1.4 to 4.8 s that [Callaghan et al. (2012)](https://doi.org/10.1029/2012JC008147) measured from sea to sea. Crests that break harder leave foam for longer. Once a crest breaks, it goes on below the limit that made it break, so its trail holds together for the first second or two. Then holes open in it, and it falls apart into smaller and smaller pieces. Foam also grows thinner with age, until the water shows through, and drifts slowly along the wind, in some lanes faster than in others.

To know where crests broke before, [foam.js](web/lib/foam.js) works out the wind waves again at up to 40 moments of the last seconds, a ninth of a wave period apart or a little more. [foam.glsl](web/lib/foam.glsl) then finds the breaking that left most foam on each piece of water, and [froth.glsl](web/lib/froth.glsl) draws it. The moments lie at fixed times, so any time gives the same picture however you get there. While time runs on, only one new moment is due every few frames. The first picture after a jump in time, or after a change to the waves, has to work out all of them. That takes a few milliseconds once, on a desktop graphics card. A change of `windSpeed` or `whitecaps` keeps them.

What counts for all this is the length of the waves that press the surface, which is far below `peak` in a sea with many short waves on top. Where a wave is smaller than a pixel, the share of it that is white counts, so the far sea turns pale instead of losing its foam. Against a low sun, foam shines because each bubble mirrors the sun at a grazing angle, and because light comes through the crest from behind.

Above 13 m/s the foam is drawn out into streaks along the wind. From 11 m/s up, `spray` tears plumes and drops off the breaking crests and blows them ahead. It is 1 unless set, and 0 turns it off. Each plume in [spindrift.glsl](web/lib/spindrift.glsl) belongs to a place that runs along with the waves, so its crest is the one that stands there now. Spray shows from an eye lower than 60 m.

Without wind this code is not part of the shader and takes no time.

### Rain and lightning

`createScene('storm')` is a gale of 41 knots with high seas, rain and lightning. Its two parts work in any scene. Both start at 0 in the others, and cost nothing there.

`scene.rain` is how many millimetres fall in an hour: 1 for drizzle, 10 for heavy rain, 50 for a downpour. Single drops fall before the eye, slanted by `windSpeed` along `direction`. Further out the rain only hides what lies behind it, as strongly as measured (Carbonneau and Wisely 1998), and hangs in shafts under the clouds. On the water each drop sends out a ring. From further away the rings show as a duller surface. [storm.js](web/lib/storm.js) has the formulas. No rain falls on an eye above the clouds. It does not dim the sun or the sky as the clouds of a real shower would, so pick a sky to match, such as `setWeather(scene, 'storm')`. With `separateClouds` rain hides the clear sky but not the clouds, which the page draws.

`scene.lightning` is the number of flashes per minute, up to 12. They light distant clouds from within, and the sea mirrors them. Four in five come from a storm cell at `lightningHeading`, in degrees from +z. They are soft, take about half a second and never come more than twice in any second. Nobody sees them who has asked their system for reduced motion. `flashesAllowed()` tells whether that is so, and `lightningAt(seconds, scene.lightning, scene.lightningHeading)` when and where it flashes, for thunder for example.

### Cloud shadows

Set `scene.cloudShadows` to 1 and low clouds throw their shadows on the sea, instead of dimming all of its sunlight when one stands before the eye. It starts at 0. The shadows come from the map that already darkens the air below the clouds, with 208 m to a pixel, so they show best from a few hundred metres up and cost no measurable time. They settle on their average before the map ends, 80 km from the eye. With `separateClouds` the finer `transmission` map does this, and `cloudShadows` is not used.

### Boats

`createScene('boats')` starts with the Cape Dory and a following camera. Switch hulls by changing `capeDory` and `motorBoat`. You can also enable either boat on another sea. Water-only scenes skip the hull and wake buffers.

```js
import { createScene, setBoatSpeed, boatAt } from './lib/nalu.js'

const scene = createScene('boats')
scene.capeDory = false
scene.motorBoat = true
scene.motorSpeed = 11.5       // top speed in m/s for either hull
scene.course = null           // the figure eight, or a heading to hold in degrees from +z
setBoatSpeed(scene, 6, 0)     // stop at six seconds
setBoatSpeed(scene, 10, 9)    // resume at ten
const [x, z, heading, speed] = boatAt(8, scene)
```

Both boats follow the same figure eight in [scenes.js](web/lib/scenes.js), at up to 7 knots until you change `motorSpeed`. Give `course` a heading in degrees to run straight through the origin instead. Set it before playback, as it also moves the wake already made. The heading from `boatAt` is in radians from +z, speed in metres per second and `heel` in degrees. Set `motorSpeed` before playback. During playback, call `setBoatSpeed(scene, seconds, speed)` to preserve the course already traveled. Changing speed at an earlier time replaces subsequent changes.

Earlier `sailing` and `speedboat` scene names still select their respective hulls in `boats`. The previous `setMotorSpeed` and `speedboatAt` exports are aliases for `setBoatSpeed` and `boatAt`.

[dory.js](web/lib/dory.js) builds the sailing yacht. [yamaha.js](web/lib/yamaha.js) builds the open hull, molded liner, transom and swiveling motor in metres. The hull length is 23 ft. The remaining dimensions are estimates from photographs.

### How both wakes work

1. [bow.js](web/lib/bow.js) samples the moving sea at eight hull stations 36 times per simulated second. Each sample retains its own position and speed when the boat slows down. [hull.glsl](web/lib/hull.glsl) estimates the boat’s lift, trim and heel, the pressure at each side of the bow and the vertical motion relative to the water.
2. [wake.js](web/lib/wake.js) estimates bow and stern pressure centres from changes in submerged width at several depths. [packets.glsl](web/lib/packets.glsl) emits divergent and transverse waves from those centres throughout the speed range. Both boats shed air along their sides. The outboard adds momentum and bubbles to the stern wash.
3. The renderer sums the last twelve seconds of emissions on two grids. A 24 m square follows the hull continuously, resolving the new crests every 4.7 cm. It blends into a 128 m square fixed to the water. On a straight course that square moves along in steps of whole metres. [crossing.glsl](web/lib/crossing.glsl) samples older waves there so the boat rides over its own wake.
4. [rollers.glsl](web/lib/rollers.glsl) gives each divergent wave a narrow tip as it leaves the hull. The tip rounds off over about two seconds. The lip spills down a steep, clear face and the water churns behind it. The shader computes when each crest reached each point, how hard it was breaking there and how much of its foam trail remains. This works at arbitrary playback times, including after a seek.
5. [contact.glsl](web/lib/contact.glsl) and [wake.glsl](web/lib/wake.glsl) displace the mesh and perturb its slopes in turbulent areas. [froth.glsl](web/lib/froth.glsl) breaks up the floating foam as it drifts with the sea. [water.glsl](web/lib/water.glsl) shades submerged bubbles beneath the sky reflection and lights the porous surface layer before the camera response.

`foamLifetime` is the exponential decay time in seconds, initially 3.2. Set it to zero to keep only fresh foam. The last four seconds of the twelve-second wake history fade out smoothly.

`wakeTurbulence` defaults to 1. Set it to 0 for smooth crests or raise it to 2 for rougher water. Setting `foam` to 0 hides the foam and spray while retaining the physical wake in the height and normal views.

## Development, license and credits

`npm test` runs the library tests. `npm pack --dry-run` lists the runtime distribution. The demo, guide and tests stay outside the package.

The four calibrations are exported by [nalu.js-analyzer](https://github.com/kylemcdonald/nalu.js-analyzer). The renderer runs independently of the recordings, Python and model weights.

The code is available under the [MIT License](LICENSE).

The Milky Way texture is derived from [NOIRLab/NSF/AURA/E. Slawik/M. Zamani](https://noirlab.edu/public/images/noirlab2430b/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Stars come from the Yale Bright Star Catalogue.
