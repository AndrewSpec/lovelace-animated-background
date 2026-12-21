# Cielo Weather Card (vendored)

Source: <https://github.com/fabioscarparo/cielo-weather-card>  
Version: 0.1.4 (commit `3c11067122ae1da37b3e9aa0071fdff56b382d04`)  
License: MIT — see [LICENSE](LICENSE)

The vendored modules in `src/` (`00-header.js` through `90-card.js`) match
[the pinned upstream source](https://github.com/fabioscarparo/cielo-weather-card/tree/3c11067122ae1da37b3e9aa0071fdff56b382d04/src)
except for these local changes:

- `45-scenes.js` (new): scene registry with the extended `scenery` entries
  (up to four silhouette layers and a foreground surface) plus effect
  defaults/levels and the hemisphere-aware season helper.
- `40-sky-model.js`: resolves the atmospheric effects (`aurora`, `meteors`,
  `rainbow`, `halo`, `birds`, `puddles`, `window_drops`, `mist`, `season`,
  `wind_effects`, `snow_cover`, `heat_shimmer`) from weather, sun position
  and temperature, applying `auto`/`off`/level caps.
- `50-shader.js` and `src/shaders/` (new): the GLSL is split into one
  module per shader or effect under `shaders/` (core plumbing, sky dome,
  clouds, terrain/scenery, each atmospheric effect, precipitation and the main
  entry points); `50-shader.js` only assembles the fragments into
  `SKY_COMMON` / `SKY_FRAG`. The shader evaluates the scene layers,
  foreground surfaces, water reflections, snow cover, puddles and atmospheric
  effect overlays. The `uRainLayers`, `uSnowLayers` and `uHailLayers`
  uniforms still gate the precipitation particle layers.
- `55-cinema.js`: cloud shaping respects the cloud-type uniform.
- `60-renderer.js`: The `lite` preset sets `dpr: 1`, capping the device pixel
  ratio at 1 instead of the default 2 when sizing the rendering canvas. The
  renderer also uploads the precipitation layer-count, scene-layer and effect
  uniforms, and quality presets carry an `fx` level.
- `90-card.js`: `_qualityName()` accepts `lite` as an explicit `quality` value
  instead of falling back to automatic quality selection or `medium`. The card
  reads `rain_intensity`, `snow_intensity`, `hail_intensity` and the effect
  keys to pass them to the sky model, plus `max_fps` to cap the loop frame
  rate.

The upstream editor and card registration modules (`95-editor.js` and
`99-register.js`) are intentionally omitted.

`background.js` is an original adaptation that subclasses `CieloWeatherCard`:
it hides the card UI, skips forecast subscriptions and interactive listeners,
renders the transparent full-viewport sky, and registers the custom element as
`<cielo-sky-background>`. Cielo Weather Card is not exposed as a Lovelace card
by this bundle.
