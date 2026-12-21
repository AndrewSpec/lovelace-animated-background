# Installer add-on

The add-on exists for one reason: installing the backend should not require a
terminal, a pasted command, or a long-lived access token.

## What it does

The add-on starts an ingress panel. Pressing **Run setup / repair** runs the
same `haos/install.sh` that the command-line installer uses, with these
differences:

- it already runs inside Home Assistant, so the Supervisor injects
  `SUPERVISOR_TOKEN`;
- it calls `http://supervisor/core/api` instead of `http://homeassistant:8123`;
- the Supervisor mounts the Home Assistant configuration directory at
  `/homeassistant`; the installer writes there, while the `shell_command` in
  `configuration.yaml` keeps the Home Assistant path `/config`.

## Dashboard settings

The panel also contains **Dashboard settings**. It reads and writes the
top-level `animated_background` block of a Lovelace dashboard through the Home
Assistant WebSocket API, reusing the Supervisor token on the server side.
Storage-mode dashboards can be edited; YAML-mode dashboards and the
auto-generated default dashboard are read-only and can be copied as YAML.
Fields shown in the form are compiled into the block, while views, groups,
user/device filters and unknown keys are preserved. The weather entity field
is a dropdown filtered to the `weather.*` entities available in Home Assistant
(the saved entity stays selectable if the list cannot be loaded). Each state
in the mapping is chosen from a fixed list in `addon/assets/weather-states.json`
covering Home Assistant weather states, `mostlycloudy`, and the states used by
the default mapping; a state already present in the dashboard remains
selectable so a save does not silently drop it. If the dashboard has no
video source configured yet, the form starts with the default Animated
Background mapping from `haos/sources.json`: `default_url` plus one `state_url`
entry for each weather state (`sunny`, `cloudy`, `rainy`, ...), using the
Flixel CDN URLs. The banner notes that the defaults are only filled in; edit
the URLs or weather assignments freely, then press **Save** to write them.
The frontend later swaps each Flixel URL for
`/local/animated-background/<video-id>.hd.mp4` as soon as the downloader has
saved that video and listed it in `downloaded.txt`. For Cielo the form also
exposes `rain_intensity`, `snow_intensity`, `hail_intensity`
(`auto|off|light|medium|heavy`, capping weather-driven particles and shader
layers), `max_fps` (1–60, empty keeps the quality preset's frame rate), the
extended `scenery` list (`mountains`, `hills`, `none`, `lake`, `coast`, `dunes`,
`forest`, `city`, `arctic`, `canyon`, `savanna`) and the effect keys `aurora`,
`puddles`, `mist` (`auto|off|light|medium|heavy`), `meteors`, `rainbow`, `halo`,
`birds`, `window_drops`, `wind_effects`, `snow_cover`, `heat_shimmer`
(`auto|off`) and `season` (`auto|off|spring|summer|autumn|winter`). A timestamped
backup is kept in `/data/backups` before each write (at most 20 per dashboard).
Saving checks the loaded configuration hash and returns a conflict if the
dashboard changed meanwhile; reload and merge the block before retrying.
Refresh the dashboard after saving.

The frontend is deliberately not installed by default. Marketplace/HACS owns
that file; set `install_frontend` to `true` only when you want the add-on to
copy the bundled `dist/animated-background.js` into
`/config/www/animated-background/`.

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `auto_setup` | `true` | Run setup when the add-on starts |
| `download_videos` | `true` | Download the 23 example videos after setup |
| `create_automation` | `true` | Create/update the weekly automation through the Supervisor API |
| `install_frontend` | `false` | Also copy the bundled frontend to `/config/www` |

Setup is idempotent. `configuration.yaml` is backed up before an edit, and the
automation is written under the fixed id
`animated_background_refresh_videos`.

## Security

The panel is only exposed through Home Assistant ingress. The add-on does not
accept a token from the browser and does not print `SUPERVISOR_TOKEN`. It can
write to the Home Assistant configuration directory because that is what the
installer does; this is why the add-on is marked `boot: manual` and is not
started automatically after a restart. **Dashboard settings** uses the token
only in server-side requests to Home Assistant; the browser talks to the
add-on's ingress endpoints and never receives the token.

## Local test

```bash
mkdir -p /tmp/ab-config /tmp/ab-backups
AB_CONFIG_DIR=/tmp/ab-config \
AB_OPTIONS_FILE=/tmp/ab-options.json \
AB_BACKUP_DIR=/tmp/ab-backups \
AB_SKIP_AUTO=1 AB_HOST=127.0.0.1 AB_PORT=18099 \
python3 addon/server.py
```

Then open <http://127.0.0.1:18099/>. Use `AB_HOST=127.0.0.1` for a local
server that is reachable only from the test machine; the container default
stays `0.0.0.0`. Without the Supervisor API the automation
step logs an error and the rest of the installation still completes; that is
the same fallback the command-line installer uses. **Dashboard settings** needs
the WebSocket endpoint and a token; for a local Home Assistant point it at a
long-lived access token in the server environment, never in the browser:

```bash
AB_WS_URL=ws://127.0.0.1:8123/api/websocket \
SUPERVISOR_TOKEN=<long-lived-access-token> \
AB_HOST=127.0.0.1 AB_PORT=18099 \
python3 addon/server.py
```
