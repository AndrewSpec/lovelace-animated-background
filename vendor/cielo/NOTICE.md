# Cielo Weather Card (vendored)

Source: <https://github.com/fabioscarparo/cielo-weather-card>  
Version: 0.1.4 (commit `3c11067122ae1da37b3e9aa0071fdff56b382d04`)  
License: MIT — see [LICENSE](LICENSE)

The vendored modules in `src/` (`00-header.js` through `90-card.js`) match
[the pinned upstream source](https://github.com/fabioscarparo/cielo-weather-card/tree/3c11067122ae1da37b3e9aa0071fdff56b382d04/src)
except for two local changes:

- `60-renderer.js`: The `lite` preset sets `dpr: 1`, capping the device pixel
  ratio at 1 instead of the default 2 when sizing the rendering canvas.
- `90-card.js`: `_qualityName()` accepts `lite` as an explicit `quality` value
  instead of falling back to automatic quality selection or `medium`.

The upstream editor and card registration modules (`95-editor.js` and
`99-register.js`) are intentionally omitted.

`background.js` is an original adaptation that subclasses `CieloWeatherCard`:
it hides the card UI, skips forecast subscriptions and interactive listeners,
renders the transparent full-viewport sky, and registers the custom element as
`<cielo-sky-background>`. Cielo Weather Card is not exposed as a Lovelace card
by this bundle.
