# Changelog

All notable changes to this fork. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). This fork uses its own
`1.x` versions and does not renumber rbogdanov's date-tagged releases.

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
