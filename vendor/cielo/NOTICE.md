# Cielo Weather Card (vendored)

Source: <https://github.com/fabioscarparo/cielo-weather-card>  
Version: 0.1.4 (commit `3c11067122ae1da37b3e9aa0071fdff56b382d04`)  
License: MIT — see [LICENSE](LICENSE)

The files under `src/` are the unmodified Cielo modules used to render the sky
(`00-header.js` through `90-card.js`). The upstream editor and card registration
(`95-editor.js`, `99-register.js`) are intentionally not included; this
repository ships only the background-only element.

`background.js` is an original adaptation that subclasses `CieloWeatherCard`:
it hides the card UI, skips forecast subscriptions and interactive listeners,
renders the transparent full-viewport sky, and registers the custom element as
`<cielo-sky-background>`. Cielo Weather Card is not exposed as a Lovelace card
by this bundle.
