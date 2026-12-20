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
  const { entity, quality = 'auto', animations = true, scenery = 'mountains', parallax = true } = config;
  sky.setConfig({ entity, quality, animations, scenery, parallax });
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
