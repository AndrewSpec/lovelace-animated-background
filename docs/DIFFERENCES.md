# What is different from the original Animated Background

This repository is the **Extended** edition of Animated Background for Home
Assistant. The dashboard key stays `animated_background:`, so an existing video
configuration is still the starting point. What changes is how the background
is installed, configured, rendered and kept up to date.

## At a glance

| Area | Original Animated Background | Animated Background Extended |
| --- | --- | --- |
| Installation | HACS/frontend plus manual YAML work | Frontend plus an **Installer add-on** that prepares files, the update automation and the example videos without a terminal or a pasted token |
| Dashboard configuration | Edit the `animated_background:` YAML by hand | **Dashboard settings** in the add-on edits storage-mode dashboards through Home Assistant; it preserves unknown keys, backs up the dashboard and reports conflicts |
| Device tuning | Filters and per-dashboard video configuration | Named **Device profiles** for a Browser Mod entity, a Home Assistant group or a User-Agent substring, each with its own renderer/Cielo settings |
| Weather sky | Not included | Optional **Cielo animated sky** (`renderer: cielo`), drawn behind the dashboard from a `weather.*` entity; no video files, no weather card UI |
| Video on Android WebView | Visible video/iframe can draw the built-in PLAY overlay | Hidden 1x1 decoder plus canvas; the visible surface is never a `<video>` element |
| First frame | Could start with a black frame or a stale poster | First frame is captured when the video loads, stored by video URL and shown immediately on later starts |
| Cache | Existing media cache | CacheStorage entries are pruned to `max_entries`; poster entries are limited and keyed to the selected URL |
| Dashboard discovery | — | Event-driven 2.0 rewrite; view/group/user/device selection is pure and the renderer no longer styles the whole document |

The original configuration keys keep their meaning: `entity`, `state_url`,
`default_url`, `video_cache`, `refresh_interval`, `refresh_on_update`,
`opacity`, `transparent_panel`, view/group filters, `included_users` and the
other keys documented on the upstream project.

## What is new in 2.0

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

## What this implementation adds to the video pipeline

The plugin uses `animated_background:` for dashboard view resolution, state
mapping, user/device filters and refresh handling. Instead of an iframe with a
visible `<video>` (which draws the large PLAY overlay on Android WebView), it
uses a hidden decoder, a canvas renderer and its own poster and video pipeline:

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

## Behavior notes

The poster appears once the dashboard selects a video, not on the global Home
Assistant startup screen. In debug mode, `display_user_agent` prints to the
browser console. A view or group that sets a user filter replaces both dashboard
user lists. Device filters work the same way, independently. Both checks must
pass. Within one policy, exclusions win and an empty inclusion list allows
nobody.

## Upgrading from the original plugin

- Load **only one** Animated Background script. If HACS installed the original
  integration/plugin, remove that resource before adding this one.
- The **Installer add-on** is optional but recommended. It backs up
  `configuration.yaml` and dashboard storage before changing them, and its
  Dashboard settings screen is the terminal-free way to configure the block.
- Dashboards in storage mode can be edited from **Dashboard settings**.
  YAML-mode dashboards and the auto-generated default dashboard are read-only
  there; use **Copy YAML block** and keep them in version control.
- Keep a backup of your dashboard before a major upgrade. This is still a
  `2.0.0-beta.2` release; verify video scenes, filters and device profiles on
  each wall tablet after upgrading.

See [ADDON.md](ADDON.md) for the installer and configurator, [CIELO.md](CIELO.md)
for the weather renderer and its visual parameter gallery, and the top-level
[README](../README.md) for installation and troubleshooting.
