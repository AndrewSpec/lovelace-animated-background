function stylesheet({ opacity, transparent_panel }) {
  const percent = Number(opacity ?? 99);
  const alpha = percent > 0 && percent < 99 ? percent / 100 : 1;
  return `
    :host { isolation: isolate !important; --lovelace-background: transparent !important; }
    .animated-background {
      position: fixed; inset: 0; z-index: -1;
      overflow: hidden; pointer-events: none;
    }
    .animated-background::after {
      content: ''; position: absolute; inset: 0;
      background: var(--animated-background-overlay, transparent);
    }
    #view, hui-view-background, hui-view, hui-masonry-view, hui-panel-view,
    hui-sections-view, hui-sidebar-view {
      background: transparent !important;
    }
    #view { opacity: ${alpha} !important; }
    ${transparent_panel ? `
    header, .header, #header, .toolbar, ha-top-app-bar-fixed, ha-toolbar, app-header, app-toolbar {
      background: transparent !important;
      --app-header-background-color: transparent;
    }` : ''}
  `;
}

const CIELO_EFFECT_KEYS = [
  'aurora', 'meteors', 'rainbow', 'halo', 'birds', 'puddles',
  'window_drops', 'mist', 'season', 'wind_effects', 'snow_cover', 'heat_shimmer'
];

function rendererKey({ kind, url, config }) {
  const {
    entity,
    quality,
    animations,
    parallax,
    scenery,
    rain_intensity,
    snow_intensity,
    hail_intensity,
    max_fps,
    video_cache
  } = config;
  const effectOptions = CIELO_EFFECT_KEYS.map((key) => config[key]);
  const options = kind === 'cielo'
    ? [entity, quality, animations, parallax, scenery, rain_intensity, snow_intensity, hail_intensity, max_fps, ...effectOptions]
    : kind === 'video' ? [video_cache] : [];
  return JSON.stringify([kind, url, ...options]);
}

export function createSession(mount) {
  let active;

  function dispose() {
    if (!active) return;
    const { timer, renderer, container, style } = active;
    active = undefined;
    clearTimeout(timer);
    try {
      renderer?.dispose();
    } finally {
      container.remove();
      style.remove();
    }
  }

  function reconcile(scene, target, hass) {
    const root = target?.shadowRoot;
    if (!scene || !root) return dispose();

    const key = rendererKey(scene);
    const { config, stamp } = scene;
    const media = scene.kind !== 'cielo';
    const changed = media && config.refresh_on_update && active?.stamp !== stamp;
    if (active && (active.root !== root || active.key !== key || changed ||
      active.style.parentNode !== root || active.container.parentNode !== root)) dispose();

    if (!active) {
      const style = target.ownerDocument.createElement('style');
      const container = target.ownerDocument.createElement('div');
      container.className = 'animated-background';
      container.setAttribute('aria-hidden', 'true');
      root.append(style, container);
      active = { root, key, style, container };
    }
    const current = active;
    Object.assign(current, { scene, target, hass, stamp });
    const css = stylesheet(config);
    if (current.style.textContent !== css) current.style.textContent = css;
    const overlay = config.background || 'transparent';
    if (current.overlay !== overlay) {
      current.container.style.setProperty('--animated-background-overlay', overlay);
      current.overlay = overlay;
    }

    if (!current.renderer) {
      try {
        current.renderer = mount(current.container, scene, hass);
      } catch (error) {
        dispose();
        throw error;
      }
    } else if (!media) {
      current.renderer.update(hass);
    }

    // Ordinary hass updates must not postpone the next scheduled refresh.
    const ms = media ? Number(config.refresh_interval) * 60000 : 0;
    const delay = ms > 0 && ms <= 2147483647 ? ms : 0;
    if (current.delay !== delay) {
      clearTimeout(current.timer);
      current.timer = undefined;
      current.delay = delay;
      if (delay) {
        current.timer = setTimeout(() => {
          if (current !== active) return;
          dispose();
          if (current.target.isConnected) reconcile(current.scene, current.target, current.hass);
        }, delay);
      }
    }
  }

  return { reconcile, dispose };
}
