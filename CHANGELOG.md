# Changelog

All notable changes to this project. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The project uses its
own `1.x` versions and does not renumber the original date-tagged releases.

## [2.0.0] - 2026-12-22
Frontend release; the companion add-on is 1.8.2. This is the first stable 2.0
release and includes the changes from the beta and add-on 1.7.x/1.8.x releases
below.
### Added
- Per-device profiles in the add-on configurator. A profile stores renderer,
  Cielo quality and effects, video cache, refresh, enabled flag and opacity
  (video URLs stay shared in Default) and is saved in the dashboard's
  `device_profiles` list. It can target a Browser Mod browser entity or a Home
  Assistant group, with an optional User-Agent substring fallback.
- Cielo scenery registry with eight new scenes: `lake`, `coast`, `dunes`,
  `forest`, `city`, `arctic`, `canyon` and `savanna`, each composed from up to
  four silhouette layers plus a foreground surface. The legacy `mountains`,
  `hills` and `none` scenes keep their existing look. Weather, time of day and
  season tint the layers; the city lights its windows at night and cold
  weather adds snow caps.
- Configurable Cielo atmospheric effects: `aurora`, `meteors`, `rainbow`,
  `halo`, `birds`, `puddles`, `window_drops`, `mist`, `season`,
  `wind_effects`, `snow_cover` and `heat_shimmer`. Weather-driven `auto`
  triggers and `light`/`medium`/`heavy` caps run in the sky model, the shader
  and the quality presets, so `animations: false` keeps a complete still frame.
- Reproducible Cielo parameter gallery (`docs/images/cielo/`) covering all
  scenery values, atmospheric effects, rain/snow/hail intensity levels and the
  quality tiers, with the recording tool `tools/capture-cielo-gifs.mjs`.
- Dedicated differences guide (`docs/DIFFERENCES.md` and `.pl.md`) and a
  reorganized README that leads with the add-on configuration workflow instead
  of manual dashboard YAML.
### Changed
- The 2.0 Lovelace integration is event-driven: dashboard discovery, filters
  and scene selection are pure, each video session owns its decoder, and
  in-flight downloads are shared. A matching poster is applied only after the
  dashboard selects a scene.
- Cielo `lite`/`low` render the sky at reduced resolution into a framebuffer,
  blur the low-resolution ray-march jitter and composite precipitation at
  output resolution (capped at 800k pixels), so drops stay crisp. The quality
  `auto` watchdog ignores startup jank and retries animation after a still
  fallback.
- The Cielo renderer uploads scene layers and effect uniforms without
  recompiling the sky program; the `lite` tier evaluates fewer particle and
  effect layers.
- The add-on configurator includes device profiles, weather-entity and weather
  state dropdowns, Cielo rendering controls (`rain_intensity`,
  `snow_intensity`, `hail_intensity`, `max_fps`), default video configuration
  prefill and downloaded-video URL resolution.
- `window_drops` now renders soft, translucent, irregular glass beads with
  defocused rims and refraction shading instead of a regular lattice of opaque
  ovals; the gallery clip was re-recorded with the new look.
- The Cielo sky GLSL is split into `vendor/cielo/src/shaders/`, one module per
  shader or effect (core, sky, clouds, terrain, each atmospheric effect,
  precipitation, main). `50-shader.js` now only assembles the fragments; the
  built shader output is unchanged.
### Fixed
- Meteors now render in the Cielo sky. The shader declared `uMeteor` while
  the renderer uploaded `uMeteors`, so the uniform was always zero.
- Cielo ground sway no longer adds bright vertical bands across the foreground
  strip. The grass and savanna modulation is relative to the ground colour, so
  night ground stays dark instead of showing high-contrast stripes.
- Selecting the `video` renderer on a fresh dashboard no longer leaves a grey
  background, and downloaded video URLs resolve to the local file.

## [1.8.2] - 2026-12-21
Add-on release; the frontend is 2.0.0-beta.2.
### Changed
- Device profiles can target a Browser Mod browser entity or a Home Assistant
  group. Matching checks a direct browser entity first, then group membership
  (including nested groups), then the case-insensitive User-Agent substring;
  the longest substring wins, and an unmatched device uses Default.

## [1.8.1] - 2026-12-21
Add-on release; the frontend is 2.0.0-beta.2.
### Added
- Dashboard settings gains a **Device profile** dropdown and **Add profile**
  action. Profiles store all form settings except shared video URLs and are
  matched by Browser Mod entity and/or User-Agent substring.

## [2.0.0-beta.2] - 2026-12-21
Frontend release; the companion add-on is 1.8.0.
### Added
- Cielo scenery registry with eight new scenes: `lake`, `coast`, `dunes`,
  `forest`, `city`, `arctic`, `canyon` and `savanna`, each composed from up to
  four silhouette layers plus a foreground surface. The legacy `mountains`,
  `hills` and `none` scenes keep their existing look. Weather, time of day and
  season tint the layers; the city lights its windows at night and cold
  weather adds snow caps.
- Configurable Cielo atmospheric effects: `aurora`, `meteors`, `rainbow`,
  `halo`, `birds`, `puddles`, `window_drops`, `mist`, `season`,
  `wind_effects`, `snow_cover` and `heat_shimmer`. Weather-driven `auto`
  triggers and `light`/`medium`/`heavy` caps run in the sky model, the shader
  and the quality presets, so `animations: false` keeps a complete still frame.
### Changed
- The Cielo renderer uploads scene layers and effect uniforms without
  recompiling the sky program; the `lite` tier evaluates fewer particle and
  effect layers.

## [1.8.0] - 2026-12-21
Add-on release; the frontend moves to 2.0.0-beta.2.
### Added
- Dashboard settings validates and exposes the extended Cielo `scenery` list
  and the effect keys `aurora`, `meteors`, `rainbow`, `halo`, `birds`,
  `puddles`, `window_drops`, `mist`, `season`, `wind_effects`, `snow_cover`
  and `heat_shimmer`, preserving the values the frontend reads.
## [1.7.2] - 2026-12-21

Add-on release; the frontend stays at 2.0.0-beta.1.

### Changed

- **Dashboard settings** now shows the weather entity as a dropdown filtered
  to the `weather.*` entities available in Home Assistant, instead of a free
  text field. If the entity list cannot be read, the saved entity is kept.
- Weather states in the state mapping are selected from a fixed dropdown list
  loaded from `addon/assets/weather-states.json` (Home Assistant weather
  states plus `mostlycloudy` and every state present in the default
  `sources.json` mapping). Existing custom states remain selectable.

## [1.7.1] - 2026-12-21

Add-on release; the frontend stays at 2.0.0-beta.1.

### Added

- Cielo rendering controls: `rain_intensity`, `snow_intensity` and
  `hail_intensity` (`auto|off|light|medium|heavy`) cap the weather-driven
  precipitation and skip shader particle layers; `max_fps` caps the frame rate
  of the selected quality tier. The add-on Dashboard settings form exposes all
  four fields.
- Add-on **Dashboard settings** pre-fills the default Animated Background video
  configuration (`default_url` and the per-weather `state_url` map built from
  `haos/sources.json`) when a dashboard has no video source yet. The user can
  edit any URL or weather assignment before saving; nothing is written until
  **Save**.
- Downloaded videos replace their Flixel CDN URLs automatically: the
  `video` renderer resolves the configured URL to
  `/local/animated-background/<video-id>.hd.mp4` whenever the downloader lists
  that id in `www/animated-background/downloaded.txt`. `update_videos.sh`
  rewrites that manifest atomically before and after each download.

### Fixed

- Selecting the `video` renderer on a fresh dashboard no longer leaves a grey
  background: the defaults are installed from the add-on instead of requiring
  manually pasted Flixel URLs.
- Cielo's `quality: auto` watchdog now ignores the first 12 s of startup jank
  and retries animation 20 s after a still-frame fallback, so a tablet no longer
  stays stuck on a still frame after a slow initial load. Software-rendered
  browsers and explicit quality tiers keep their previous behaviour.

## [1.7.0] - 2026-12-20

Add-on release; the frontend stays at 2.0.0-beta.1.

### Added

- **Dashboard settings** in the installer add-on: edit the top-level
  `animated_background` block for a storage-mode dashboard through the Home
  Assistant WebSocket API, using the add-on's Supervisor token. The form
  covers video and Cielo options, state mappings and video cache; unknown
  keys, views, groups and user/device filters are preserved.
- Dashboard picker, YAML preview/copy, conflict detection with reload and
  pre-save backups in `/data/backups` (last 20 per dashboard). YAML-mode and
  auto-generated default dashboards are read-only.

## [2.0.0-beta.1] - 2026-12-20

- Replace the dashboard integration with event-driven discovery, a pure scene
  resolver and a scoped rendering session. Keep the existing media caches.
- Give each video session its own decoder and frame callbacks. Use that same
  decoder for the first-frame poster, including when opening an older cached
  video without a preview. Share in-flight downloads between sessions.
- Show a matching poster only after dashboard selection, without styling the
  entire document. With debug enabled, display_user_agent logs to the console.
- Document the two local Cielo lite changes and bundle both MIT notices.

## [1.6.0] - 2026-12-18

- Reorganized the plugin's integration code. Correction: this did not remove
  the inherited scaffolding as originally claimed. See NOTICE.md.

## [1.5.1] - 2026-12-16

### Added

- Explicit `quality: lite` for the Cielo background.
- In `quality: auto`, touch tablets start at `lite`; the existing performance
  watchdog still falls back to a still frame if needed.

### Changed

- `lite` now caps the render pixel ratio at 1, cutting the sky canvas to about
  480x300 on a 1920x1200 HiDPI tablet. Desktop `auto` selection is unchanged.
- Documentation explains the tablet behaviour and recommends replacing
  always-live camera tiles and YouTube autoplay with lighter alternatives on
  slow tablets.

## [1.5.0] - 2026-12-16

### Added

- Optional `renderer: cielo` mode that replaces the video background with a
  live animated weather sky from a `weather.*` entity (Cielo Weather Card
  0.1.4, MIT, background-only adaptation). It supports `quality`, `animations`,
  `scenery`, `parallax` and the existing transparency/opacity/filter options,
  without the weather card UI, forecast deck or a second Lovelace resource.
- Reference configuration in `haos/lovelace-cielo.yaml`.

### Changed

- The plugin source now lives in `src/animated-background.js`; the single
  distributed `dist/animated-background.js` is built by `tools/build.mjs` from
  the plugin and vendored Cielo sources. The video renderer stays the default.
- HACS metadata, add-on version and documentation updated for 1.5.0.

## [1.4.7] - 2026-12-11

### Fixed

- The add-on panel used absolute `/api/...` URLs. Behind Home Assistant
  ingress the panel lives under `/api/hassio_ingress/<token>/`, so those calls
  went to Home Assistant Core instead of the add-on. The panel now uses
  relative `api/...` URLs.

## [1.4.6] - 2026-12-11

### Fixed

- The installer add-on mounted the Home Assistant configuration at
  `/homeassistant` (the `homeassistant_config` map), but its server still used
  `/config`. Setup therefore failed with "configuration.yaml not found" on a
  real installation. The add-on now uses `/homeassistant` internally; the
  `shell_command` written into `configuration.yaml` still points at `/config`,
  which is the path Home Assistant Core sees.

## [1.4.5] - 2026-12-11

### Added

- **Animated Background Extended Installer** add-on with an ingress panel. It
  installs the local videos, `shell_command` and weekly automation without a
  terminal command, a pasted token, or SSH. It uses the Supervisor API token
  that Home Assistant already provides to the add-on.
- `repository.yaml` so the repository can be added as a Home Assistant add-on
  repository, and `docs/ADDON.md` with options and local test instructions.
- Packaging checks for the add-on assets and server tests in CI.

### Fixed

- The Terminal & SSH installer now uses `SUPERVISOR_TOKEN` automatically and
  calls `http://supervisor/core`; the misleading "paste a token" prompt is gone.
- The README HACS command used `bash -c ... -s --`, which passed installer
  flags to `bash` instead of the script. The documented commands now use
  `curl ... | bash` (or `| bash -s -- ...`).
- The repository preview now shows a sanitized real Home Assistant render, not
  a mock scene.

## [1.4.4] - 2026-12-11

### Fixed
- Restored state video selection after the deterministic-first-frame refactor:
  `randomIntFromInterval` was removed but still called, which broke every
  configuration using a state list or a list as `default_url` ("randomIntFromInterval
  is not defined"). Selection is now deterministic per state and day (`pickDaily`),
  so the first frame and the chosen clip stay stable across reloads.

## [1.4.3] - 2026-12-11

### Changed

- Marketplace/HACS display name is now **Animated Background Extended (local
  videos, no PLAY)**, so the extended fork is recognisable next to the original.
- README titles and descriptions say "Extended" explicitly.

## [1.4.2] - 2026-12-11

### Fixed

- Version string in the frontend now matches the release (`v1.4.2`); v1.4.1
  shipped the Marketplace packaging but still announced `v1.4.0` at runtime.

## [1.4.1] - 2026-12-11

### Fixed

- The startup poster is now taken from the first frame (`currentTime = 0`) of
  the video that is actually requested. The previous build still seeked to a
  random point (5-95%) before saving the poster, which made the background jump
  when the poster was replaced by playback.
- Poster capture happens on `loadeddata`, before playback, and a later frame can
  no longer overwrite it.

### Added

- Marketplace/HACS packaging: `hacs.json` points at the built frontend,
  `hacs/action` validation runs in CI, the README has a preview image, and the
  catalog submission checklist is in `docs/MARKETPLACE.md`.
- `LICENSE` for the original additions of this fork (upstream-derived parts
  keep their authors' terms).

## [1.4.0] - 2026-12-11

Base: rbogdanov/lovelace-animated-background `master` at `5c7f48f`
(2026.11.05), which continues Villhellm's original project.

### Fixed

- Android WebView no longer shows the native PLAY glyph. The decoder `<video>`
  is 1x1, hidden, muted and has no controls; nothing is painted into it.
- The startup poster is keyed by video URL, so a changed state no longer shows
  the first video's frame.
- A poster is captured as soon as the video loads instead of randomly sampling
  a frame later during playback.
- The restored poster is only applied to the requested URL (`:selected`
  marker), preventing stale frames after the automation replaces a file.
- Poster loading no longer passes a `crossOrigin` attribute; the files are
  same-origin.
- CacheStorage is pruned to `max_entries` and the poster map to 3 sharp entries.

### Added

- `install.sh` one-line installer for Home Assistant OS / Supervised.
- `haos/install.sh` with `--dry-run`, `--no-js`, `--no-videos`, `--no-yaml`,
  `--no-rest`, backups and `ha core check` validation.
- `haos/update_videos.sh`: atomic local video refresh with `curl
  --fail --location`, `If-Modified-Since`, `ftyp` validation and failure-safe
  replacement.
- Weekly automation (`haos/automation.yaml`, created by the installer through
  the REST API) that checks all 23 ids and logs failures to
  `animated_background.download`.
- Installer tests (`haos/tests/test_install.py`) and a CI workflow.
- `README.pl.md`, `NOTICE.md`, `CHANGELOG.md`.

### Changed

- The renderer is a canvas instead of rbogdanov's iframe/native video. The
  configuration layer and rbogdanov/imonlinux fixes are retained; their
  iframe-specific CSS patches are superseded by the canvas.
- Replaced the upstream README with a version that documents the fork, the
  local video pipeline and the Android first-start procedure.
- `hacs.json` now points at `dist/animated-background.js`.

## Earlier versions

The base history, including rbogdanov's HA 2026.x fixes and the original
Villhellm commits, is preserved in this repository. See:
<https://github.com/rbogdanov/lovelace-animated-background/commits/master>.
