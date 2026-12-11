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
started automatically after a restart.

## Local test

```bash
AB_CONFIG_DIR=/tmp/ab-config \
AB_OPTIONS_FILE=/tmp/ab-options.json \
AB_SKIP_AUTO=1 AB_PORT=18099 \
python3 addon/server.py
```

Then open <http://127.0.0.1:18099/>. Without the Supervisor API the automation
step logs an error and the rest of the installation still completes; that is
the same fallback the command-line installer uses.
