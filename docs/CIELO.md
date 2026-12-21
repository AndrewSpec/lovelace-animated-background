# Cielo animated sky — parameter reference

Cielo is the optional weather-driven background renderer. It draws a full-width
WebGL sky behind the dashboard and follows a Home Assistant `weather.*` entity:
condition, cloud cover, precipitation, wind, temperature, humidity, sun/moon
position and the clock. It does not render a forecast card and does not need
`state_url`, `default_url` or video files.

The visual gallery below is recorded from the **Cielo Preview** test dashboard
(`cielo-preview`) on a real Home Assistant instance. The weather and clock were
fixed for each clip; cards are hidden and the small label is added only during
recording. See [Recording notes](#recording-notes).

## Enable Cielo

### From the add-on (no YAML)

Open the **Animated Background** add-on panel → **Dashboard settings** → choose
a storage-mode dashboard → set **Renderer** to **Cielo** → pick the weather
entity and, optionally, quality, scenery, intensities, effects and device
profiles → **Save to dashboard** → refresh Lovelace.

The add-on writes the `animated_background:` block for you, keeps keys it does
not show, backs up the dashboard and reports a conflict if another change landed
meanwhile. YAML-mode dashboards stay read-only there; use **Copy YAML block**.

### YAML equivalent

```yaml
animated_background:
  renderer: cielo
  entity: weather.home
  transparent_panel: true
  quality: auto
  animations: true
  scenery: mountains
  parallax: true
```

`renderer` accepts `video` (default) or `cielo`. Without a valid `weather.*`
entity the sky is removed; the dashboard is not left with a broken card.

## Parameters

| Key | Accepted values | Default | What it changes |
| --- | --- | --- | --- |
| `entity` | `weather.*` entity | — | Condition, cloud, precipitation, wind, temperature, humidity and sun/moon timing |
| `quality` | `auto`, `lite`, `low`, `medium`, `high`, `cinema` | `auto` | Render scale, shader steps, frame-rate cap and the amount of effect layers |
| `animations` | `true`, `false` | `true` | `false` draws one complete still sky |
| `parallax` | `true`, `false` | `true` | Pointer-driven depth movement; not available in the background-only renderer |
| `scenery` | `mountains`, `hills`, `none`, `lake`, `coast`, `dunes`, `forest`, `city`, `arctic`, `canyon`, `savanna` | `mountains` | Silhouette layers and foreground surface |
| `rain_intensity` | `auto`, `off`, `light`, `medium`, `heavy` | `auto` | Caps weather-driven rain and the number of rain layers |
| `snow_intensity` | `auto`, `off`, `light`, `medium`, `heavy` | `auto` | Caps snow and snow layers |
| `hail_intensity` | `auto`, `off`, `light`, `medium`, `heavy` | `auto` | Caps hail (at most two layers) |
| `max_fps` | `1`–`60` | tier default | Frame-rate cap for the chosen quality tier |
| `aurora` | `auto`, `off`, `light`, `medium`, `heavy` | `auto` | Aurora curtains on cold clear nights |
| `puddles` | `auto`, `off`, `light`, `medium`, `heavy` | `auto` | Wet ground reflections after rain |
| `mist` | `auto`, `off`, `light`, `medium`, `heavy` | `auto` | Low fog / mist layer |
| `meteors` | `auto`, `off` | `auto` | Shooting stars on clear nights |
| `rainbow` | `auto`, `off` | `auto` | Low-sun rainbow with rain; subtle because wet weather also raises cloud cover |
| `halo` | `auto`, `off` | `auto` | Solar/lunar halo in thin cloud or fog |
| `birds` | `auto`, `off` | `auto` | Daytime bird silhouettes |
| `window_drops` | `auto`, `off` | `off` | Raindrops on the “window pane” layer |
| `season` | `auto`, `off`, `spring`, `summer`, `autumn`, `winter` | `auto` | Foliage, snow caps, frost and seasonal tint from the date and hemisphere |
| `wind_effects` | `auto`, `off` | `auto` | Stronger wind movement in clouds and vegetation |
| `snow_cover` | `auto`, `off` | `auto` | Snow on the ground and scenery |
| `heat_shimmer` | `auto`, `off` | `auto` | Heat haze near the horizon in hot sun |

Automatic effects appear only when the weather, sun position and temperature
make them plausible. A level caps the automatic amount; `off` removes the
effect. The gallery forces a level or a suitable scene where needed so that the
parameter is visible in a short clip.

### Quality tiers

| Tier | Internal scale | Shader steps | Frame cap | Effect layers | Notes |
| --- | --- | --- | --- | --- | --- |
| `lite` | 0.25 | 12 | 15 fps | 1 | Default starting tier for touch tablets; quarter resolution |
| `low` | 0.34 | 16 | 24 fps | 2 | Cheapest smooth tier |
| `medium` | 0.5 | 26 | 30 fps | 3 | Half resolution |
| `high` | 0.72 | 40 | 60 fps | 4 | Default desktop tier when `auto` allows it |
| `cinema` | 1 | 48 | 30 fps | 5 | Requires WebGL2 and a hardware renderer; adds cloud texture and light shafts |

`auto` adapts to the device. On touch tablets it starts at `lite`; on a
software-rendered browser it falls back to a still frame. After startup it has a
12-second warm-up before the watchdog steps down, and retries the animation
after 20 seconds if it still fell back. Pinning a tier disables that fallback.

## Gallery

### Sceneries

All eleven `scenery` values, in order: mountains, hills, none, lake, coast,
dunes, forest, city, arctic, canyon, savanna. Weather: partly cloudy day.

![Cielo scenery parameter gallery](images/cielo/scenery.gif)

### Effects

Each clip below sets one effect explicitly so the parameter is visible; in
normal use leave it at `auto` unless you want to force or disable it.

**Aurora** — `aurora: heavy` on an arctic clear night. Accepts
`auto|off|light|medium|heavy`; the second curtain needs more than the lightest
quality tier.

![Cielo aurora heavy](images/cielo/effect-aurora.gif)

**Meteors** — `meteors: auto` on a clear night. Accepts `auto|off`; extra
meteor layers appear on `high` and `cinema`.

![Cielo meteors](images/cielo/effect-meteors.gif)

**Rainbow** — `rainbow: auto` with low sun and rain. Wet weather raises cloud
cover, so the bow is intentionally faint and easiest to spot in gaps between
clouds.

![Cielo rainbow](images/cielo/effect-rainbow.gif)

**Halo** — `halo: auto` in thin cloud. Accepts `auto|off`.

![Cielo halo](images/cielo/effect-halo.gif)

**Birds** — `birds: auto` on a sunny day. Accepts `auto|off`.

![Cielo birds](images/cielo/effect-birds.gif)

**Puddles** — `puddles: heavy` on a rainy city scene. Accepts
`auto|off|light|medium|heavy`.

![Cielo puddles heavy](images/cielo/effect-puddles.gif)

**Window drops** — `window_drops: auto` on a rainy forest scene. Default is
`off`; accepts `auto|off`.

![Cielo window drops](images/cielo/effect-window-drops.gif)

**Mist** — `mist: heavy` in fog. Accepts `auto|off|light|medium|heavy`.

![Cielo mist heavy](images/cielo/effect-mist.gif)

**Season** — the four forced seasons on a forest scene: spring, summer, autumn,
winter. Accepts `auto|off|spring|summer|autumn|winter`.

![Cielo season gallery](images/cielo/effect-season.gif)

**Wind effects** — `wind_effects: auto` in a strong wind on the savanna.
Accepts `auto|off`.

![Cielo wind effects](images/cielo/effect-wind.gif)

**Snow cover** — `snow_cover: auto` on a snowy hill scene. Accepts `auto|off`.

![Cielo snow cover](images/cielo/effect-snow-cover.gif)

**Heat shimmer** — `heat_shimmer: auto` in hot sun on the canyon scene. Accepts
`auto|off`.

![Cielo heat shimmer](images/cielo/effect-heat-shimmer.gif)

### Precipitation intensity

Each clip steps through `off`, `light`, `medium`, `heavy`. The level caps both
the particle amount and the number of layers evaluated.

**Rain**

![Cielo rain intensity](images/cielo/intensity-rain.gif)

**Snow**

![Cielo snow intensity](images/cielo/intensity-snow.gif)

**Hail**

![Cielo hail intensity](images/cielo/intensity-hail.gif)

### Quality

The same night scene (hills, heavy aurora, meteors, parallax off) at `lite`,
`low`, `medium`, `high` and `cinema`. Lower tiers reduce resolution, shader
steps and effect layers; `cinema` adds the cloud texture pass and light shafts
where supported.

> In this recording the browser uses software WebGL, so the requested `cinema`
> clip falls back to `high`. On a supported GPU/WebGL2 browser `cinema` renders
> its additional cloud and light-shaft passes.

![Cielo quality gallery](images/cielo/quality.gif)

## Recording notes

- **Test dashboard:** `Cielo Preview` (`cielo-preview`), hidden from the
  sidebar, with a single `cielo` view. The dedicated test dashboard is separate
  from the main dashboard and from the video test dashboard.
- **Deterministic state:** the capture script injects a fixed weather state and
  clock into the browser session for each clip. No personal entities or names
  appear; Lovelace cards are hidden so the sky fills the frame.
- **Labels:** the label in the corner is an overlay added by the capture
  script, not a Cielo UI element.
- **Format:** 640×360, 5 fps GIF, 96-colour palette. The low frame rate is a
  property of software WebGL on the capture machine, not of Cielo. Use the
  quality table above for real-device expectations.
- **Regenerate:** install the repository's Node dependencies (or use the
  bundled build environment), then run:

  ```bash
  HA_URL=http://homeassistant.local:8123 \
  HA_TOKEN_FILE=../.ha-credentials/access-token \
  CIELO_ENTITY=weather.home \
  node tools/capture-cielo-gifs.mjs
  ```

  The script creates the hidden `cielo-preview` dashboard when missing, then
  updates its demo view and records the clips into `docs/images/cielo/`. It
  needs an administrator token that can edit dashboards and leaves the
  `cielo-preview` dashboard in place for inspection. Set `ONLY=scenery` to
  record only the scenery gallery, `ONLY=effect-meteors` for one clip, or
  `STILL=1` to write PNG stills for troubleshooting.

The add-on details are in [ADDON.md](ADDON.md); the differences from the
upstream plugin and the 2.0 changes are in [DIFFERENCES.md](DIFFERENCES.md).
