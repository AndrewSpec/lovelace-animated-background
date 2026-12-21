// Entry point for the single-file Lovelace resource assembled by tools/build.mjs.
const storageFor = createStore();
let mediaDebug = false;
function report(message, error) {
  if (mediaDebug) console.debug('[animated-background]', message, error);
}

function mountBackground(container, scene, hass) {
  const { kind, url, config } = scene;
  container.style.background = 'black';
  if (kind !== 'cielo') {
    const storage = storageFor(url, config.video_cache);
    const preview = createPreview(container, scene, storage, report);
    return playMedia(container, scene, storage, preview, report);
  }

  const sky = document.createElement('cielo-sky-background');
  const {
    entity,
    quality = 'auto',
    animations = true,
    scenery = 'mountains',
    parallax = true,
    rain_intensity,
    snow_intensity,
    hail_intensity,
    max_fps
  } = config;
  const options = { entity, quality, animations, scenery, parallax };
  if (rain_intensity !== undefined) options.rain_intensity = rain_intensity;
  if (snow_intensity !== undefined) options.snow_intensity = snow_intensity;
  if (hail_intensity !== undefined) options.hail_intensity = hail_intensity;
  if (max_fps !== undefined) options.max_fps = max_fps;
  sky.setConfig(options);
  sky.hass = hass;
  container.appendChild(sky);
  return {
    update(next) { sky.hass = next; },
    dispose() { sky.destroy(); }
  };
}

const session = createSession(mountBackground);
let reportedDevice = false;
watchDashboard(snapshot => {
  const options = snapshot.lovelace?.config?.animated_background;
  mediaDebug = Boolean(options?.debug);
  const showDevice = mediaDebug && options.display_user_agent === true;
  if (showDevice && !reportedDevice) console.debug('[animated-background:device]', snapshot.userAgent);
  reportedDevice = showDevice;
  const scene = snapshot.target && snapshot.hass ? resolveScene(snapshot) : null;
  session.reconcile(scene, snapshot.target, snapshot.hass);
});
