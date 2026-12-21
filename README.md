# Animated Background Extended for Home Assistant

**Animated Background Extended for Home Assistant**: a Lovelace
plugin with local videos, first-frame posters, a canvas renderer and an optional
animated Cielo weather sky (no video files needed). It keeps the familiar
`animated_background:` configuration syntax. Two video-renderer details matter
most on tablets:

- **No giant PLAY glyph on Android.** The background video is never used as a
  visible `<video>` element, so WebView's default media UI cannot appear.
- **A poster instead of black.** The first frame of the video is rendered once,
  stored in the browser, and shown immediately on every later start. The real
  video fades in only after it is ready.

![Animated video background behind a Home Assistant dashboard](docs/images/dashboard-preview.png)

*Rendered on a real Home Assistant instance from a hidden test dashboard, with
personal sidebar items and names hidden; the clip is a local Flixel video.*

Videos live on the Home Assistant host (`/config/www/animated-background`) and
are served from `/local/...`. A weekly automation refreshes them, so the browser
does not have to download them from the internet again.

This branch contains the **2.0.0-beta.2** Lovelace integration. See
[CHANGELOG.md](CHANGELOG.md) for changes and [NOTICE.md](NOTICE.md) for project
history and the correction concerning v1.6.0.

## What's new in 2.0

Version **2.0.0-beta.2** is a rewrite of the Lovelace integration that keeps the
existing `animated_background:` configuration and media caches:

- Dashboard discovery, view/group/user/device rules and scene selection are
  event-driven and pure; the renderer no longer styles the entire document to
  show a poster.
- Each video session owns its decoder and frame callbacks. The same decoder
  captures the first-frame poster, including for older cached videos that had
  no preview.
- In-flight downloads are shared between sessions, and a matching poster is
  applied only after the dashboard has selected a scene.
- `display_user_agent` logs the browser identifier to the console when debug
  logging is enabled.
- Cielo remains the optional animated sky (`renderer: cielo`). On touch tablets,
  `auto` starts at `lite` and the watchdog can still fall back to a still
  frame. Both local `lite` changes and the bundled MIT notices are documented.
- Existing video, cache and view/group filter configuration continues to work.
  This is a beta: verify your dashboards after upgrading, before a stable
  release.

## What this implementation adds

The plugin uses `animated_background:` for dashboard view resolution, state mapping, user/device filters
and refresh handling. Instead of an iframe with a visible `<video>` (which draws
the large PLAY overlay on Android WebView), it uses a hidden decoder, a canvas
renderer and its own poster and video pipeline:

1. **Poster is keyed by video URL.** Starting the dashboard with a different
   state (or after the automation replaced a file) shows the matching poster
   instead of a random old frame.
2. **Posters are saved at start, not only in the middle of playback.** A frame
   is captured as soon as the video loads; the old random mid-video sampling is
   gone. The poster is stored with the URL and a `:selected` marker.
3. **The stored poster is only used for the video that is actually requested.**
   A mismatched poster no longer produces a stale frame, and the black floor is
   used while the correct poster is being restored.
4. **No `crossOrigin` on the poster loading.** Videos served from `/local` are
   same-origin; requesting them as CORS in `no-cors` mode was pointless noise.
5. **The native `<video>` element is 1x1, hidden, and has no controls.** On
   Android WebView a visible video element gets the built-in PLAY overlay; this
   keeps the element as a decoder only.
6. **Cache management is local.** CacheStorage entries are pruned to
   `max_entries` (default 32) and the poster map to 3 sharp entries, so the cache
   cannot grow forever.
7. **Optional Cielo animated sky.** Set `renderer: cielo` to draw a live
   weather sky (rain, snow, clouds, sun/moon, time of day) from a Home Assistant
   `weather.*` entity instead of playing video. Cielo Weather Card 0.1.4 (MIT)
   is bundled background-only: no weather card UI, no forecast deck, no extra
   resource. Video remains the default renderer.

Configuration keys such as `entity`, `state_url`, views, groups, user/device
filters, `refresh_interval`, `refresh_on_update`, `opacity`,
`transparent_panel` and `video_cache` keep their original meaning for
compatibility.

### Integration behavior

The poster appears once the dashboard selects a video, not on the global HA
startup screen. In debug mode, display_user_agent prints to the browser console.
A view or group that sets a user filter replaces both dashboard user lists.
Device filters work the same way, independently. Both checks must pass. Within
one policy, exclusions win and an empty inclusion list allows nobody.

## Requirements

- Home Assistant OS or Supervised (the add-on needs the Home Assistant
  configuration directory).
- The **Animated Background Extended Installer** add-on for a terminal-free
  setup (recommended), or **Terminal & SSH** for the command-line installer.
- Android tablets work; the PLAY fix was developed against the Lenovo TB125FU
  WebView used in the living room.
- Only one Animated Background script may be loaded. If HACS installed the
  original integration/plugin, remove that resource or do not add this one.

## Install without a terminal (recommended)

This is the shortest path and does **not** ask for a long-lived token or a
terminal command.

### 1. Add the frontend

Use the Marketplace badge below (or HACS on older installations). It installs
the dashboard plugin and adds its Lovelace resource automatically.

[![Open your Home Assistant instance and open this repository in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=AndrewSpec&repository=lovelace-animated-background&category=plugin)

The repository has an open catalog pull request
([hacs/default#16166](https://github.com/hacs/default/pull/16166)), awaiting
review. Until it is merged, the badge adds it as a custom repository. Search for
**Animated Background Extended** once it is listed.

### 2. Add the installer add-on

[![Open your Home Assistant instance and add this add-on repository.](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2FAndrewSpec%2Flovelace-animated-background)

1. Open **Settings → Add-ons → Add-on Store**.
2. Open the three-dot menu → **Repositories**, add
   `https://github.com/AndrewSpec/lovelace-animated-background`, and close.
3. Install **Animated Background Extended Installer**, then **Start** it.
4. Open **Animated Background** in the sidebar (the add-on panel) and press
   **Run setup / repair**.
5. In the same panel, use **Dashboard settings** to select a dashboard, edit
   `animated_background` and press **Save to dashboard**. Dashboards in storage
   mode can be edited here; YAML-mode and auto-generated dashboards are
   read-only and offer **Copy YAML block** instead. Refresh Lovelace after
   saving.

The add-on runs inside Home Assistant, so it already has the Supervisor API
token and write access to `/config`. It copies the helper files, adds
`shell_command.animated_background_update_video` to `configuration.yaml` with a
timestamped backup, creates the weekly automation, and downloads the example
videos. No token is pasted anywhere.

The same panel can download videos again or repair the configuration later.
**Dashboard settings** preserves views, groups, filters and keys it does not
show, backs up the dashboard before saving, and reports a conflict if the
dashboard changed meanwhile (press **Reload** and check the block). The weather
entity field is a dropdown of `weather.*` entities from Home Assistant, and the
state mapping uses a fixed list of weather states from
`addon/assets/weather-states.json`. How it works, options and security notes:
[`docs/ADDON.md`](docs/ADDON.md).

### 3. Add the dashboard block

If **Dashboard settings** saved the block for you, skip this step. For YAML-mode
dashboards, manual installs, or if you prefer YAML, paste the
`animated_background:` block from [`haos/lovelace.yaml`](haos/lovelace.yaml) at
the **root** of the dashboard raw configuration (not inside a view) and change
`entity` to the entity that selects the video. Reload the dashboard.

## Install with the terminal (legacy)

If you prefer Terminal & SSH, the command is now safe to run without a token when
the add-on is present. It detects `SUPERVISOR_TOKEN` and calls the Supervisor API
directly:

```bash
curl -fsSL https://raw.githubusercontent.com/AndrewSpec/lovelace-animated-background/main/install.sh | bash
```

Outside the Terminal & SSH add-on (for example a plain shell on the HA host),
pass a long-lived token explicitly:

```bash
curl -fsSL https://raw.githubusercontent.com/AndrewSpec/lovelace-animated-background/main/install.sh \
  | bash -s -- --token "$HA_TOKEN"
```

Create the token in **Profile → Security → Long-lived access tokens** as an
administrator. It is used once and not stored by the installer.

The installer is idempotent: running it again does not duplicate the
`shell_command` entry or redownload videos that are already current.

| Option | Meaning |
| --- | --- |
| `--token TOKEN` | Long-lived token when `SUPERVISOR_TOKEN` is unavailable |
| `--url URL` | Home Assistant URL (default `http://homeassistant:8123`) |
| `--no-js` | Skip the frontend copy (Marketplace/HACS users) |
| `--no-videos` | Do not download videos now |
| `--no-yaml` | Do not edit `configuration.yaml`; print the snippet |
| `--no-rest` | Do not create the automation automatically |
| `--skip-ha-check` | Skip `ha core check` after editing YAML |
| `--dry-run` | Show what would happen, write nothing |
| `-y` | Do not ask for confirmation |

## HACS (older Home Assistant)

[![Open your Home Assistant instance and open this repository inside HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=AndrewSpec&repository=lovelace-animated-background&category=plugin)

1. Open HACS, use the three-dot menu and add
   `https://github.com/AndrewSpec/lovelace-animated-background` as a custom
   repository of category **Frontend** (Lovelace).
2. Install **Animated Background Extended** and let HACS add its resource.
3. Follow [Add the installer add-on](#2-add-the-installer-add-on); the add-on
   installs the backend and leaves the HACS-managed frontend alone.

Do not add the manual resource from the section below if HACS already added one.

## Manual installation

If you prefer to copy files yourself:

1. Put `dist/animated-background.js` in
   `/config/www/animated-background/animated-background.js`.
2. Add the resource **Settings > Dashboards > Resources**:
   `/local/animated-background/animated-background.js` as a **JavaScript
   module**.
3. Add the shell command from
   [`haos/configuration-snippet.yaml`](haos/configuration-snippet.yaml) to
   `configuration.yaml` and reload **Developer Tools > Actions >
   `shell_command.reload`**.
4. Copy `haos/update_videos.sh` and `haos/sources.json` to
   `/config/animated-background-haos/` and run
   `sh /config/animated-background-haos/update_videos.sh all`.
5. Import [`haos/automation.yaml`](haos/automation.yaml) in **Settings >
   Automations > Import**, or paste it in the raw editor.
6. Paste the `animated_background:` block from
   [`haos/lovelace.yaml`](haos/lovelace.yaml) into your dashboard's raw
   configuration (root level, not inside a view) and change `entity` to the
   entity that selects the video.

## Dashboard configuration

The configuration lives under the top-level `animated_background:` key of the
dashboard (raw configuration), not inside a view or a card. There is no
integration or backend service:

```yaml
animated_background:
  entity: weather.home
  default_url: /local/animated-background/ypy8bw9fgw1zv2b4htp2.hd.mp4
  transparent_panel: true
  video_cache:
    enabled: true
    refresh_hours: 24
    max_entries: 32
  state_url:
    clear-night: /local/animated-background/<id>.hd.mp4
    cloudy: /local/animated-background/<id>.hd.mp4
```

`entity` selects a state; `state_url` maps states to files; `default_url` is
used for unknown states. `transparent_panel: true` makes the header and toolbar transparent. The block also supports the
`included_users`, `views` and `groups` keys; their YAML shape follows the
original Animated Background format.

### Device profiles (tablet, phone, browser)

In **Dashboard settings**, the **Device profile** dropdown starts at **Default (all devices)**. Default holds the top-level settings and shared video URLs; it is used for every device without a matching profile. Press **Add profile**, give it a name, and choose an optional **Device / group** entity and/or a **User-Agent match** (for example `iPad` or `SM-S928B`), then edit the form. The device list comes from **Browser Mod** browser entities and Home Assistant groups; a group matches when the current browser's Browser Mod entity is a member (including nested groups). A profile stores every setting exposed in the configurator (renderer, Cielo quality and effects, video cache, refresh, enabled flag, opacity, and so on) except the video URLs, which always stay in Default. The profile dropdown lets you switch and edit them; the selection is saved as a `device_profiles` list on the dashboard:

```yaml
animated_background:
  # Default settings and shared default_url / state_url ...
  device_profiles:
    - name: Tablet
      device: group.tablets   # optional; or a Browser Mod browser entity
      match: iPad             # optional; still used when no entity is available
      settings:
        renderer: cielo
        entity: weather.home
        quality: lite
        max_fps: 24
        animations: false
```

At runtime a profile target is checked in this order: a direct Browser Mod browser entity match (most specific), membership in a configured Home Assistant group, then the case-insensitive `match` substring against the browser user agent (the longest substring wins). Roles are resolved from `hass` states and, for Browser Mod, from the browser entities exposed by Browser Mod in the current browser; if Browser Mod is not available or the browser is not registered there, the profile still matches by `match`. An unmatched device uses Default. A matching profile is a complete snapshot: keys missing in its `settings` fall back to application defaults, not to Default, while `default_url` and `state_url` always come from Default. `views`, `groups`, user/device filters and `device_profiles` itself cannot be overridden inside a profile. A profile needs a `device` and/or a `match`; without either, saving is rejected.

### Cielo animated sky instead of video (optional)

Set `renderer: cielo` and point `entity` at a `weather.*` entity. The sky is
drawn on a full-viewport WebGL canvas behind the dashboard and reacts to the
current conditions, sun/moon position, and time of day. No video files or
`state_url` entries are needed:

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

- `quality`: `auto` (default, adapts to the device), `lite`, `low`, `medium`,
  `high` or `cinema`. On software-rendered browsers `auto` falls back to a still
  frame. With `auto`, touch tablets start at `lite` (quarter resolution, 1x DPR,
  12 shader steps, 15 fps) and the watchdog still drops to a still frame if the
  device cannot keep up. After startup it has a 12 s warm-up so temporary load
  jank does not stop the animation; if it still falls back to a still frame, it
  retries the animation after 20 s. Prefer `auto` over pinning `lite`, because
  a pinned tier disables that fallback. On slow tablets also consider turning off
  YouTube autoplay and replacing permanently live camera tiles with snapshots;
  several simultaneous video decoders are usually the heavier load.
- `animations: false` renders a still sky; `parallax: false` disables pointer
  parallax.
- `scenery`: `mountains`, `hills`, `none`, `lake`, `coast`, `dunes`, `forest`,
  `city`, `arctic`, `canyon` or `savanna`. Each scene is drawn in up to four
  silhouette layers with a foreground surface; weather, time of day and the
  selected season tint the layers (snow caps, city windows at night, autumn
  foliage, winter frost).
- `rain_intensity`, `snow_intensity`, `hail_intensity`: `auto` (default,
  follows the weather), `off`, `light`, `medium` or `heavy`. A level caps the
  weather-driven amount and reduces the number of particle layers the shader
  evaluates (rain and snow: off 0, light 1, medium 2, heavy 3 layers; hail is
  capped at 2 layers). On a slow tablet, `light` or `off` for rain is the
  cheapest way to cut precipitation work without pinning `quality`.
- `max_fps`: caps the frame rate of the selected quality tier (1–60). Omit it
  to use the tier default (for example 15 fps for `lite`). Lower is cheaper but
  less smooth.
- Atmospheric and scene effects, all optional: `aurora`, `puddles` and `mist`
  accept `auto` (default), `off`, `light`, `medium` or `heavy`; `meteors`,
  `rainbow`, `halo`, `birds`, `window_drops` (default `off`), `wind_effects`,
  `snow_cover` and `heat_shimmer` accept `auto` or `off`; `season` accepts
  `auto` (default, from the date and hemisphere), `off`, `spring`, `summer`,
  `autumn` or `winter`. Automatic effects appear only when the current weather,
  sun position and temperature make them plausible (aurora on cold clear nights,
  rainbows with low sun and rain, halos in thin cloud or fog, autumn leaves in
  autumn, and so on). A level caps the automatic amount; `off` removes the
  effect entirely. Fewer effects draw on lower `quality` tiers, and `lite`
  `animations: false` still renders one complete still frame.
- Video-only keys (`default_url`, `state_url`, `video_cache`,
  `refresh_interval`) are ignored in this mode. The existing
  `transparent_panel`, `opacity`, view/group/user/device filters still apply.
- If the configured entity is missing or is not a `weather.*` entity, the sky
  is removed instead of showing a broken card.

Cielo Weather Card is vendored under `vendor/cielo/` (MIT); see
`vendor/cielo/NOTICE.md`. Only the background sky is exposed, not the weather
card. The legacy video configuration above keeps working unchanged, and
switching back is just removing `renderer: cielo` and restoring the video
keys. A ready-made example is in [`haos/lovelace-cielo.yaml`](haos/lovelace-cielo.yaml).

### Cielo in action

Recorded on a real Home Assistant instance from a hidden test dashboard, with
personal sidebar items hidden. The weather state and clock were set for the
demo; the cards are ordinary Lovelace cards.

| Partly cloudy · day · mountains | Clear night · hills |
| --- | --- |
| ![Cielo partly cloudy day over mountains](docs/images/cielo-day.gif) | ![Cielo clear night over hills](docs/images/cielo-night.gif) |
| Pouring rain · mountains | Snow · hills |
| ![Cielo pouring rain over mountains](docs/images/cielo-rain.gif) | ![Cielo snow over hills](docs/images/cielo-snow.gif) |

## How the local videos work

- Files are named `<video-id>.hd.mp4`, where `<video-id>` is the 20-character
  id from `haos/sources.json`.
- They are served at `/local/animated-background/<video-id>.hd.mp4`.
- `update_videos.sh` downloads with `curl --fail --location`, refuses files
  smaller than 32 bytes or without an `ftyp` box, writes to a `.part` file and
  renames it only when the content is valid. A failed refresh keeps the
  previous file, so a transient internet outage never leaves a broken
  background.
- The automation runs **every Sunday at 04:15** and checks all 23 ids. It uses
  `If-Modified-Since`, so unchanged files return 304 and are not downloaded
  again.
- After every successful download, and before a refresh starts,
  `update_videos.sh` atomically rewrites
  `www/animated-background/downloaded.txt` with the ids of the videos present
  on disk. The frontend reads that manifest and automatically swaps each
  configured Flixel CDN URL (`https://cdn.flixel.com/flixel/<id>.hd.mp4`) for
  `/local/animated-background/<id>.hd.mp4`; the saved dashboard configuration
  keeps the original URL so an unpublished video still streams from the CDN.
- To add a video, add its id to `sources.json`, run
  `sh /config/animated-background-haos/update_videos.sh <id>` and reference the
  local URL in the card.
- In the add-on's **Dashboard settings**, a dashboard without a video source is
  pre-filled with the default mapping from `sources.json`: `default_url` and
  `state_url` for each weather state. Adjust the URLs and weather assignments
  as needed and press **Save**; the form does not write anything by itself.

### Why files instead of `file:` or `media_source:`

The card accepts a URL. `/local` is served by Home Assistant itself, works in
the tablet WebView without extra auth, and keeps the cache warm. A `file:`
source would need a backend service, which is exactly the slow path this project
removes.

## Android tablet: first start and expectations

The PLAY glyph comes from the native media element. This plugin removes it, but
the poster only exists after the first successful frame capture:

1. Force-stop the **Home Assistant** app (not just close it).
2. Open the dashboard and let one video play for a couple of seconds.
3. Reload. The poster should appear immediately and the video should follow.
4. If the poster is missing after clearing WebView storage, repeat step 2 once.

The first frame is rendered at up to 1920 px into a JPEG (quality 0.92, or 0.86
when the data URL exceeds 1M characters). Each poster costs roughly 80-200 kB of
localStorage; the plugin keeps 3 sharp posters and 32 cached videos, so the
footprint stays bounded.

## Automation

The automation is a normal Home Assistant automation, so it is visible,
editable and traceable:

```yaml
triggers:
  - trigger: time
    at: "04:15:00"
conditions:
  - condition: time
    weekday: [sun]
actions:
  - repeat:
      for_each: [<23 ids>]
      sequence:
        - action: shell_command.animated_background_update_video
          data:
            video_id: "{{ repeat.item }}"
          response_variable: result
        - if:
            - condition: template
              value_template: "{{ result.returncode != 0 }}"
          then:
            - action: system_log.write
              ...
```

Failures are logged to **Settings > System > Logs** (logger
`animated_background.download`) and never replace a working file.

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| PLAY still appears | Two scripts are loaded (HACS + this one), or the app was not force-stopped. Check the Resources page. |
| Black screen on start | No poster has been captured yet; open the dashboard once and let a video play. |
| 404 for `/local/animated-background/...` | The videos were not downloaded, or `/config/www` is not `/local`. Run the downloader and check `http://<ha>:8123/local/animated-background/<id>.hd.mp4`. |
| Videos do not refresh | Check the automation trace and the Logs entry `animated_background.download`. Run the shell command manually in Developer Tools. |
| `shell_command` service not found | Reload `shell_command` or restart Home Assistant. |
| Cache grows | `video_cache.max_entries` defaults to 32; lower it if the tablet is short on storage. |

## Files

```
dist/animated-background.js          the frontend (Lovelace resource)
haos/install.sh                      installer used by install.sh
haos/update_videos.sh                local video downloader
haos/sources.json                    default id, state groups, 23 ids
haos/lovelace.yaml                   example card configuration
haos/automation.yaml                 weekly refresh automation
haos/configuration-snippet.yaml      shell_command entry
haos/tests/                          installer tests
addon/                               installer add-on (ingress panel)
addon/server.py                      add-on UI and setup runner
addon/settings.py                    dashboard settings client (WebSocket API)
addon/web/                           dashboard settings frontend
repository.yaml                      Home Assistant add-on repository
tests/                               frontend tests (node --test)
install.sh                           one-line downloader
```

## Development

```bash
node tools/build.mjs
tools/sync-addon-assets.sh
node --test tests/*.test.cjs
python3 -m unittest discover -s haos/tests -v
python3 -m unittest discover -s addon/tests -v
tools/sync-addon-assets.sh --check
node --check dist/animated-background.js
bash -n haos/install.sh install.sh addon/run.sh
shellcheck haos/install.sh install.sh haos/update_videos.sh addon/run.sh
```

The frontend is built from the modules in `src/` and the vendored Cielo
modules in `vendor/cielo/` into `dist/animated-background.js` by
`tools/build.mjs`; run the build before committing changes to `src/`. The
add-on copies the same file with `tools/sync-addon-assets.sh`.

## Credits and licence

- Configuration compatibility and inspiration:
  [Villhellm/lovelace-animated-background](https://github.com/Villhellm/lovelace-animated-background)
  and [rbogdanov/lovelace-animated-background](https://github.com/rbogdanov/lovelace-animated-background).
- MIT: [LICENSE](LICENSE). For historical releases see [NOTICE.md](NOTICE.md).
- Cielo Weather Card 0.1.4 (MIT) by Fabio Scarparo is vendored in
  `vendor/cielo/`; see `vendor/cielo/LICENSE` and `vendor/cielo/NOTICE.md`.
- The example videos are hosted on the flixel CDN and are not
  part of this repository; the installer downloads them at runtime.
