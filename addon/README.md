# Animated Background Extended Installer

One-shot installer add-on for **Animated Background Extended**. It runs inside
Home Assistant, so it already has the Supervisor API token and write access to
`/config`. There is no terminal command and no long-lived token to paste.

## Use

1. Install the add-on and press **Start**.
2. Open **Animated Background** in the sidebar.
3. Press **Run setup / repair**.

The add-on copies the helper files and the `shell_command` into
`/config`, creates the weekly video-refresh automation and downloads the example
videos. The same panel can repair the setup or download videos again.

The frontend (Lovelace resource) is installed separately through the Home
Assistant Marketplace/HACS. `install_frontend` is off by default because those
installations manage their own resource path.

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `auto_setup` | `true` | Run setup automatically at add-on start. |
| `download_videos` | `true` | Download the example videos after setup. |
| `create_automation` | `true` | Create/replace the weekly refresh automation. |
| `install_frontend` | `false` | Also copy the JS to `/config/www/animated-background/`. |

The add-on writes a timestamped backup of `configuration.yaml` before editing it.
It needs the Home Assistant configuration mapped at `/homeassistant`.
