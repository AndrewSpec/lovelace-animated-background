// Animated Background 1.6.0 - independent implementation for Home Assistant.
// Local /local videos, first-frame posters, canvas renderer (no native PLAY overlay),
// or the Cielo animated weather sky (renderer: "cielo").

const Log_Prefix = "Animated Background: ";
const Debug_Prefix = "Animated Background DEBUG: ";
const PLUGIN_VERSION = "1.6.0";
const Video_Cache_Name = "animated-background-v1";
const Poster_Cache_Name = "animated-background-posters-v1";
const Video_Downloads = new Map();
const Video_Retry_After = new Map();

var BackgroundApp = {
  rootConfig: null,
  host: null,
  panelHolder: null,
  ui: null,
  view: null,
  lovelace: null,
  hass: null,
  debug: false,
  booted: false,
  viewReady: false,
  opacity: 99,
  backgroundTimer: null,
  backgroundTicks: 0,
  restartTimer: null,
  refreshTimer: null,
  lastState: null,
  lastEntity: null,
  lastUrl: null,
  lastConfig: null,
  lastUpdated: null,
  observer: { view: null, hui: null, panel: null }
};

var Media_Generation = 0;
var Active_Media = null;
var Active_Object_URL = null;
var Active_Canvas = null;
var Active_Frame = null;
var Active_Poster_Cleanup = null;
var Active_Renderer = null;
var Active_Cielo = null;
var Active_Cielo_Key = null;
var Styled_Roots = new Set();

function startupPosterKey() {
  return "animated-background-startup-v1:" + (window.location ? window.location.pathname : "/");
}
var Startup_Poster_Url = null;
try { Startup_Poster_Url = window.localStorage.getItem(startupPosterKey() + ":selected"); } catch (error) {}
var Startup_Poster = readStartupPoster(Startup_Poster_Url);

function logStatus(message, force) {
  if (!BackgroundApp.debug) {
    console.log(Log_Prefix + message);
  } else if (force) {
    console.log(Debug_Prefix + message);
  }
}

function logDebug(message, detail, onlyWhenViewUnloaded) {
  if (!BackgroundApp.debug) return;
  if (onlyWhenViewUnloaded && BackgroundApp.viewReady) return;
  console.log(Debug_Prefix + message);
  if (detail) console.log(detail);
}

function readStartupPoster(wantedUrl) {
  try {
    var entries = JSON.parse(window.localStorage.getItem(startupPosterKey()) || "[]");
    if (!Array.isArray(entries)) return null;
    entries = entries.filter(function(entry) {
      return entry && typeof entry.data === "string" && entry.data.length <= 1000000 &&
        /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(entry.data);
    });
    if (entries.some(function(entry) { return entry.quality === 2; })) {
      entries = entries.filter(function(entry) { return entry.quality === 2; });
    }
    var match = entries.find(function(entry) { return entry.url === wantedUrl; });
    return match ? match.data : null;
  } catch (error) { return null; }
}

function startupBackground() {
  return "#000 " + (Startup_Poster ? 'url("' + Startup_Poster + '")' : "none") +
    " center / cover no-repeat fixed";
}

function makePosterCanvas(source) {
  var width = source.videoWidth || source.naturalWidth || source.width;
  var height = source.videoHeight || source.naturalHeight || source.height;
  if (!width || !height) throw new Error("No decoded image for poster");
  var thumbnail = document.createElement("canvas");
  var scale = Math.min(1, 1920 / Math.max(width, height));
  thumbnail.width = Math.max(1, Math.round(width * scale));
  thumbnail.height = Math.max(1, Math.round(height * scale));
  thumbnail.getContext("2d").drawImage(source, 0, 0, thumbnail.width, thumbnail.height);
  return thumbnail;
}

function saveStartupPoster(source, url, config) {
  if (cacheOptions(config).enabled === false) return;
  try {
    // Capture the original video, not the reduced 1280px playback canvas.
    var thumbnail = makePosterCanvas(source);
    var data = thumbnail.toDataURL("image/jpeg", 0.92);
    if (data.length > 1000000) data = thumbnail.toDataURL("image/jpeg", 0.86);
    if (data.length > 1000000) return;
    var entries = JSON.parse(window.localStorage.getItem(startupPosterKey()) || "[]");
    if (!Array.isArray(entries)) entries = [];
    // Remove old low-resolution previews on the first successful new capture.
    entries = entries.filter(function(entry) {
      return entry && entry.quality === 2 && entry.url !== url && typeof entry.data === "string";
    }).slice(-2);
    entries.push({ url: url, data: data, quality: 2, width: thumbnail.width, height: thumbnail.height });
    while (entries.length > 1 && entries.reduce(function(total, entry) { return total + entry.data.length; }, 0) > 1600000) {
      entries.shift();
    }
    // Storage quotas vary: keep fewer sharp pictures rather than shrinking them.
    while (entries.length) {
      try {
        window.localStorage.setItem(startupPosterKey(), JSON.stringify(entries));
        window.localStorage.setItem(startupPosterKey() + ":selected", url);
        Startup_Poster_Url = url;
        Startup_Poster = data;
        break;
      } catch (error) {
        if (entries.length === 1) throw error;
        entries.shift();
      }
    }
  } catch (error) {
    logDebug("Cannot save startup image (storage unavailable or cross-origin video)", error);
  }
}

// Paint the document floor as soon as this resource executes, before hass arrives.
// The browser/HA startup screen BEFORE this script executes is controlled by HA's theme.
function setPageBlack(active, plain) {
  var style = document.getElementById("animated-bg-page-style");
  if (active) {
    if (!style) {
      style = document.createElement("style");
      style.id = "animated-bg-page-style";
      (document.head || document.documentElement).appendChild(style);
    }
    style.textContent = "html, body, home-assistant { background: " +
      (plain ? "#000" : startupBackground()) + " !important; }";
  } else if (style) {
    style.remove();
  }
}

function rendererMode(config) {
  var mode = config && config.renderer;
  if (!mode && BackgroundApp.rootConfig && BackgroundApp.rootConfig.renderer) {
    mode = BackgroundApp.rootConfig.renderer;
  }
  return String(mode || "video").toLowerCase() === "cielo" ? "cielo" : "video";
}

function cieloConfig(config) {
  return {
    entity: config.entity,
    quality: config.quality || "auto",
    animations: config.animations !== false,
    scenery: config.scenery || "mountains",
    parallax: config.parallax !== false
  };
}

setPageBlack(true);

// Device, view and configuration helpers.

function matchesDevice(value) {
  return navigator.userAgent.toLowerCase().includes(String(value).toLowerCase());
}

function dashboardViewPath() {
  return window.location.pathname.split('/')[2];
}

function groupConfigFor(name) {
  if (name === "none") {
    return { enabled: false, reason: "current group is set to 'none'" };
  }
  var groups = BackgroundApp.rootConfig && BackgroundApp.rootConfig.groups;
  if (!Array.isArray(groups)) return null;
  for (var i = 0; i < groups.length; i++) {
    var group = groups[i];
    if (group && group.name && String(group.name) === String(name) && group.config) {
      return group.config;
    }
  }
  return null;
}

function entityState(entity) {
  var hass = BackgroundApp.hass;
  if (!hass || !hass.states || !hass.states[entity]) return null;
  return hass.states[entity].state;
}

// Resolve which background configuration applies to the current dashboard view.
function resolveActiveConfig() {
  var root = BackgroundApp.rootConfig;
  var viewPath = dashboardViewPath();
  if (!root || viewPath === undefined) return null;

  var selected = (root.entity || root.default_url) ? root : null;

  if (Array.isArray(root.views)) {
    root.views.forEach(function(entry) {
      if (entry && entry.path == viewPath) {
        if (entry.config) {
          selected = entry.config;
        } else {
          logStatus("Error, defined view has no config", true);
        }
      }
    });
  }

  var lovelace = BackgroundApp.lovelace;
  var lovelaceConfig = lovelace && lovelace.config;
  if (lovelaceConfig && Array.isArray(lovelaceConfig.views) && viewPath) {
    var currentView = null;
    if (lovelaceConfig.views[lovelace.current_view]) {
      currentView = lovelaceConfig.views[lovelace.current_view];
    }
    for (var i = 0; i < lovelaceConfig.views.length; i++) {
      var definition = lovelaceConfig.views[i];
      if (!definition) continue;
      if (definition.path == viewPath || String(i) === String(viewPath)) {
        currentView = definition;
      }
    }
    if (currentView) {
      var groupConfig = groupConfigFor(currentView.animated_background);
      if (groupConfig) selected = groupConfig;
    }
  }

  if (selected && rendererMode(selected) !== "cielo" && selected.entity) {
    var state = entityState(selected.entity);
    var mapped = selected.state_url && selected.state_url[state];
    if (mapped && mapped == "none") {
      selected = {
        enabled: false,
        reason: "current state('" + state + "') state_url is set to 'none'",
        entity: selected.entity,
        default_url: selected.default_url,
        state_url: selected.state_url
      };
    }
  }
  return selected;
}

// Apply one user/device filter block. Returns the new enabled state.
function applyFilterBlock(scope, state) {
  var hass = BackgroundApp.hass;
  if (!scope || !hass || !hass.user) return state;
  var user = String(hass.user.name || "").toLowerCase();

  if (Array.isArray(scope.excluded_devices) && scope.excluded_devices.some(matchesDevice)) {
    if (state) logDebug("Current device is excluded", null, true);
    state = false;
  }
  if (Array.isArray(scope.excluded_users) &&
      scope.excluded_users.some(function(name) { return String(name).toLowerCase() === user; })) {
    if (state) logDebug("Current user: " + hass.user.name + " is excluded", null, true);
    state = false;
  }
  if (Array.isArray(scope.included_users)) {
    if (scope.included_users.some(function(name) { return String(name).toLowerCase() === user; })) {
      state = true;
    } else {
      if (state) logDebug("Current user: " + hass.user.name + " is not included", null, true);
      state = false;
    }
  }
  if (Array.isArray(scope.included_devices)) {
    if (scope.included_devices.some(matchesDevice)) {
      state = true;
    } else {
      if (state) logDebug("Current device is not included", null, true);
      state = false;
    }
  }
  return state;
}

function backgroundVisible() {
  var root = BackgroundApp.rootConfig;
  if (!root) return false;
  var configured = root.default_url || root.entity || root.views || root.groups;
  if (!configured) return false;

  var config = resolveActiveConfig();
  if (!BackgroundApp.hass || !config) return false;

  var enabled = applyFilterBlock(root, true);
  if (config !== root) enabled = applyFilterBlock(config, enabled);
  if (config.enabled === false) enabled = false;
  if (config.enabled === true) enabled = true;
  return enabled;
}

function pickDaily(urls, key) {
  if (!Array.isArray(urls) || !urls.length) return undefined;
  var seed = String(key) + "|" + new Date().toISOString().slice(0, 10);
  var hash = 0;
  for (var i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return urls[hash % urls.length];
}

function shadowRootsForBackground() {
  var roots = new Set(Styled_Roots);
  if (BackgroundApp.ui && BackgroundApp.ui.shadowRoot) roots.add(BackgroundApp.ui.shadowRoot);
  if (BackgroundApp.host && BackgroundApp.host.shadowRoot) roots.add(BackgroundApp.host.shadowRoot);
  return roots;
}

function removeBackgroundElements(ids) {
  shadowRootsForBackground().forEach(function(root) {
    ids.forEach(function(id) {
      var element = root.getElementById(id);
      if (element) element.remove();
    });
  });
}

function releaseVideoBackground() {
  releaseBackgroundMedia();
  clearRefreshTimer();
  removeBackgroundElements(["background-video", "animated-bg-style"]);
}

function destroyCieloElement() {
  if (!Active_Cielo) return;
  if (typeof Active_Cielo.destroy === "function") {
    try { Active_Cielo.destroy(); }
    catch (error) { logDebug("Cannot destroy Cielo background", error); }
  } else {
    Active_Cielo.remove();
  }
  Active_Cielo = null;
  Active_Cielo_Key = null;
}

function releaseCieloBackground() {
  destroyCieloElement();
  removeBackgroundElements(["cielo-background", "animated-bg-style"]);
}

function applyTransparentPanel(current_config) {
  var ui = BackgroundApp.ui;
  if (!ui) return;
  var transparentPanel = current_config.transparent_panel !== undefined ?
    current_config.transparent_panel :
    (BackgroundApp.rootConfig ? BackgroundApp.rootConfig.transparent_panel : false);
  if (transparentPanel) {
    if (!ui.shadowRoot.getElementById("animated-bg-panel-style")) {
      var haStyle = document.createElement("style");
      haStyle.id = "animated-bg-panel-style";
      haStyle.innerHTML = `
        .header {
          background: transparent !important;
        }
        .toolbar {
          background: transparent !important;
        }`;
      ui.shadowRoot.appendChild(haStyle);
    }
  } else {
    var panelStyle = ui.shadowRoot.getElementById("animated-bg-panel-style");
    if (panelStyle) panelStyle.remove();
  }
}

function opacityStyle() {
  if (BackgroundApp.opacity >= 99) return "";
  return `
    hui-masonry-view, hui-sections-view, hui-panel-view {
      opacity: ${Number(BackgroundApp.opacity) / 100};
    }`;
}

function applyCieloBackground(current_config) {
  if (Active_Renderer !== "cielo") {
    releaseVideoBackground();
    Active_Renderer = "cielo";
  }
  setPageBlack(true, true);
  var ui = BackgroundApp.ui;
  if (!ui) return;
  Styled_Roots.add(ui.shadowRoot);

  var wrap = ui.shadowRoot.getElementById("cielo-background");
  if (!wrap) {
    destroyCieloElement();
    wrap = document.createElement("div");
    wrap.id = "cielo-background";
    wrap.dataset.version = PLUGIN_VERSION;
    wrap.setAttribute("aria-hidden", "true");
    ui.shadowRoot.appendChild(wrap);
  } else if (Active_Cielo && Active_Cielo.parentNode && Active_Cielo.parentNode !== wrap) {
    destroyCieloElement();
  }

  var style_text = `
    :host {
      isolation: isolate;
      background: #000 !important;
      --lovelace-background: transparent !important;
    }
    #view, hui-view-background { background: transparent !important; }
    #cielo-background {
      position: fixed; inset: 0; width: 100vw; height: 100vh;
      background: #000; z-index: -1; pointer-events: none;
      overflow: hidden;
    }
    #cielo-background cielo-sky-background {
      display: block; width: 100%; height: 100%;
    }
  ` + opacityStyle();
  var style = ui.shadowRoot.getElementById("animated-bg-style");
  if (!style) {
    style = document.createElement("style");
    style.id = "animated-bg-style";
    ui.shadowRoot.appendChild(style);
  }
  if (style.textContent !== style_text) style.textContent = style_text;

  var config = cieloConfig(current_config);
  var key = JSON.stringify(config);
  var sky = Active_Cielo;
  if (!sky) {
    sky = document.createElement("cielo-sky-background");
    sky.setAttribute("aria-hidden", "true");
    wrap.appendChild(sky);
    Active_Cielo = sky;
    Active_Cielo_Key = null;
  }
  if (Active_Cielo_Key !== key) {
    if (typeof sky.setConfig === "function") {
      sky.setConfig(config);
      Active_Cielo_Key = key;
    } else {
      logDebug("Cielo sky element is not registered");
    }
  }
  if (BackgroundApp.hass && sky.hass !== BackgroundApp.hass) sky.hass = BackgroundApp.hass;
}

function clearRefreshTimer() {
  clearInterval(BackgroundApp.refreshTimer);
  BackgroundApp.refreshTimer = null;
}

function videoFloorMarkup() {
  return `
    :host {
      isolation: isolate;
      background: ${startupBackground()} !important;
      --lovelace-background: transparent !important;
    }
    #view, hui-view-background { background: transparent !important; }
    #background-video {
      position: fixed; inset: 0; width: 100vw; height: 100vh;
      background: #000; z-index: -1; pointer-events: none;
      overflow: hidden;
    }
    #background-video canvas, #background-video img {
      position: absolute; inset: 0; width: 100%; height: 100%;
      object-fit: cover; background: #000; visibility: hidden;
      pointer-events: none;
    }
    #background-video video {
      position: absolute !important; left: 0 !important; top: 0 !important;
      width: 1px !important; height: 1px !important;
      visibility: hidden !important; opacity: 0 !important;
      pointer-events: none !important;
    }
    #background-video video::-webkit-media-controls,
    #background-video video::-webkit-media-controls-start-playback-button {
      display: none !important; -webkit-appearance: none;
    }
  ` + opacityStyle();
}

// Mount the video/image floor when the video renderer is selected.
function mountVideoFloor(config, stateUrl) {
  var ui = BackgroundApp.ui;
  if (!ui) return;
  var shadow = ui.shadowRoot;
  var style = shadow.getElementById("animated-bg-style");
  if (!style) {
    style = document.createElement("style");
    style.id = "animated-bg-style";
    shadow.appendChild(style);
  }
  var markup = videoFloorMarkup();
  if (style.textContent !== markup) style.textContent = markup;

  var wrap = shadow.getElementById("background-video");
  if (!wrap) {
    wrap = document.createElement("div");
    wrap.id = "background-video";
    wrap.dataset.version = PLUGIN_VERSION;
    wrap.style.background = startupBackground();
    wrap.setAttribute("aria-hidden", "true");
    shadow.appendChild(wrap);
    Styled_Roots.add(shadow);
  }
  setPageBlack(true);

  // Reuse the selected URL when HA recreates the view without a state change.
  var selectedUrl = stateUrl || BackgroundApp.lastUrl;
  if (selectedUrl && (!Active_Media || selectedUrl !== BackgroundApp.lastUrl)) {
    BackgroundApp.lastUrl = selectedUrl;
    setBackgroundMedia(wrap, selectedUrl, config);
  }
}

function resolveMediaUrl(config) {
  if (!config) return { url: "", active: false };
  if (config.entity && config.state_url) {
    var state = entityState(config.entity);
    if (config.state_url[state]) {
      if (BackgroundApp.lastState != state) {
        BackgroundApp.viewReady = false;
        logDebug("Configured entity " + config.entity + " is now " + state, true);
        var raw = config.state_url[state];
        var chosen = Array.isArray(raw) ? pickDaily(raw, state) : raw;
        BackgroundApp.lastState = state;
        if (BackgroundApp.hass && BackgroundApp.hass.states[config.entity]) {
          BackgroundApp.lastUpdated = BackgroundApp.hass.states[config.entity].last_updated;
        }
        return { url: chosen, active: true };
      }
      return { url: "", active: true };
    }
    logDebug("No state_url found for the current state '" + state + "'. Attempting to set default_url");
    BackgroundApp.lastState = state;
    BackgroundApp.lastUrl = null;
    if (config.default_url) {
      var fallback = config.default_url;
      return { url: Array.isArray(fallback) ? pickDaily(fallback, "default") : fallback, active: true };
    }
    if (!config.reason) logDebug("No default_url found, restoring lovelace theme");
    return { url: "", active: false };
  }
  if (config.default_url) {
    var direct = config.default_url;
    return { url: Array.isArray(direct) ? pickDaily(direct, "default") : direct, active: true };
  }
  if (!config.reason) logDebug("No default_url found, restoring lovelace theme");
  return { url: "", active: false };
}

// Main render entry: pick the configuration and mount the matching renderer.
function renderScene() {
  var config = resolveActiveConfig();
  BackgroundApp.opacity = 99;
  var configuredOpacity = config && config.opacity !== undefined ?
    config.opacity :
    (BackgroundApp.rootConfig ? BackgroundApp.rootConfig.opacity : 99);
  if (parseInt(configuredOpacity) > 0) BackgroundApp.opacity = configuredOpacity;

  if (config && rendererMode(config) === "cielo") {
    if (!config.entity || String(config.entity).indexOf("weather.") !== 0 || !backgroundVisible()) {
      keepViewBackgrounds(false);
      clearBackgroundDom();
      clearRefreshTimer();
      return;
    }
    BackgroundApp.lastConfig = config;
    clearRefreshTimer();
    applyCieloBackground(config);
    keepViewBackgrounds(true);
    applyTransparentPanel(config);
    return;
  }

  var stateUrl = "";
  var usable = true;

  // Re-render when the entity changes, even if its next state is the same.
  if (config && config.entity && BackgroundApp.lastEntity != config.entity) {
    BackgroundApp.lastState = null;
  }
  if (config != BackgroundApp.lastConfig) {
    BackgroundApp.lastState = null;
  }

  if (config) {
    if (config.entity && config.state_url) {
      BackgroundApp.lastEntity = config.entity;
      var result = resolveMediaUrl(config);
      stateUrl = result.url;
      usable = result.active;
    } else if (config.default_url) {
      var rawDefault = config.default_url;
      stateUrl = Array.isArray(rawDefault) ? pickDaily(rawDefault, "default") : rawDefault;
    } else {
      if (!config.reason) logDebug("No default_url found, restoring lovelace theme");
      usable = false;
    }
  } else {
    usable = false;
  }

  if (usable) usable = backgroundVisible();

  if (!usable || !config) {
    keepViewBackgrounds(false);
    clearBackgroundDom();
    clearRefreshTimer();
    return;
  }

  BackgroundApp.lastConfig = config;

  if (Active_Renderer !== "video") {
    releaseCieloBackground();
    Active_Renderer = "video";
  }

  if (config.refresh_interval && !BackgroundApp.refreshTimer) {
    BackgroundApp.refreshTimer = setInterval(function() {
      BackgroundApp.lastState = null;
      BackgroundApp.lastUrl = null;
      renderScene();
    }, config.refresh_interval * 60 * 1000);
  } else if (!config.refresh_interval) {
    clearRefreshTimer();
  }

  mountVideoFloor(config, stateUrl);
  // Clear theme backgrounds in the same task as mounting the black floor.
  keepViewBackgrounds(true);
  applyTransparentPanel(config);
}

function cacheOptions(config) {
  var root = BackgroundApp.rootConfig && BackgroundApp.rootConfig.video_cache;
  var local = config && config.video_cache;
  return Object.assign({ enabled: true, refresh_hours: 24, max_entries: 32 }, root, local);
}

// Persistent, per-browser cache. Expired videos remain usable while refreshed.
async function downloadVideo(cache, url, options) {
  if (Video_Downloads.has(url)) return Video_Downloads.get(url);
  if ((Video_Retry_After.get(url) || 0) > Date.now()) return null;
  var task = (async function() {
    var controller = new AbortController();
    var timeout = setTimeout(function() { controller.abort(); }, 20000);
    try {
      var response = await fetch(url, {
        mode: "cors", credentials: "same-origin", cache: "no-cache",
        signal: controller.signal
      });
      if (!response.ok || response.status === 206 || response.type === "opaque") {
        throw new Error("Video download failed: " + response.status);
      }
      var blob = await response.blob();
      if (!blob.size || (blob.type && !/^(video\/|application\/octet-stream)/i.test(blob.type))) {
        throw new Error("Response is not a video");
      }
      // A storage failure should not prevent playing the downloaded video.
      try {
        await cache.put(url, new Response(blob, { headers: {
          "Content-Type": blob.type || "application/octet-stream",
          "X-Animated-Cached-At": String(Date.now())
        }}));
        var keys = await cache.keys();
        var limit = Math.max(1, Math.floor(Number(options.max_entries) || 8));
        var excess = keys.length - limit;
        for (var key of keys) {
          if (excess <= 0) break;
          if (key.url !== url) { await cache.delete(key); excess--; }
        }
      } catch (error) {
        logDebug("Cannot persist video cache", error);
      }
      Video_Retry_After.delete(url);
      return blob;
    } catch (error) {
      // Avoid repeatedly fetching a CORS-blocked or unavailable source.
      Video_Retry_After.set(url, Date.now() + 5 * 60 * 1000);
      logDebug("Video cache unavailable; retaining cached video or using source URL", error);
      return null;
    } finally {
      clearTimeout(timeout);
    }
  })();
  Video_Downloads.set(url, task);
  try { return await task; }
  finally { Video_Downloads.delete(url); }
}

async function cachedVideo(url, config) {
  var options = cacheOptions(config);
  if (options.enabled === false || !window.isSecureContext || !window.caches) return null;
  try {
    var absolute = new URL(url, document.baseURI);
    if (!/^https?:$/.test(absolute.protocol)) return null;
    absolute.hash = "";
    var cache = await caches.open(Video_Cache_Name);
    var response = await cache.match(absolute.href);
    if (response) {
      var blob = await response.blob();
      if (blob.size) {
        var age = Date.now() - Number(response.headers.get("X-Animated-Cached-At") || 0);
        var hours = Number(options.refresh_hours);
        if (!Number.isFinite(hours) || hours <= 0) hours = 24;
        if (age >= hours * 3600000) {
          // The next selection/reload uses the updated copy, without interrupting playback.
          void downloadVideo(cache, absolute.href, options);
        }
        return blob;
      }
    }
    return await downloadVideo(cache, absolute.href, options);
  } catch (error) {
    logDebug("Cannot read video cache; using source URL", error);
    return null;
  }
}

function posterCacheEnabled(config) {
  return cacheOptions(config).enabled !== false && window.isSecureContext && !!window.caches;
}

async function storePoster(blob, url, config) {
  if (!blob || !blob.size || !posterCacheEnabled(config)) return;
  try {
    var key = new URL(url, document.baseURI);
    if (!/^https?:$/.test(key.protocol)) return;
    key.hash = "";
    var cache = await caches.open(Poster_Cache_Name);
    await cache.put(key.href, new Response(blob, { headers: { "Content-Type": blob.type } }));
    var keys = await cache.keys();
    var limit = Math.max(1, Math.floor(Number(cacheOptions(config).max_entries) || 8));
    var excess = keys.length - limit;
    for (var entry of keys) {
      if (excess <= 0) break;
      if (entry.url !== key.href) { await cache.delete(entry); excess--; }
    }
  } catch (error) {
    logDebug("Cannot save loading frame", error);
  }
}

function saveCanvasPoster(canvas, url, config, originalVideo) {
  var source = originalVideo || canvas;
  saveStartupPoster(source, url, config);
  if (!posterCacheEnabled(config)) return;
  try {
    makePosterCanvas(source).toBlob(function(blob) { void storePoster(blob, url, config); }, "image/jpeg", 0.92);
  } catch (error) {
    // Direct cross-origin streams may taint the canvas. Playback still works.
    logDebug("Loading frame cannot be exported from this source", error);
  }
}

// Extract the exact first decoded frame from a cached video. This decoder is
// detached and is never displayed. The frame at currentTime 0 is deterministic:
// no random seek, so every state gets the matching first frame.
function extractCachedFrame(blob, job) {
  return new Promise(function(resolve) {
    var decoder = document.createElement("video");
    var objectURL = URL.createObjectURL(blob);
    var done = false;
    var finish = function(result) {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      job.cancel = null;
      decoder.onloadedmetadata = decoder.onloadeddata = decoder.onseeked = decoder.onerror = null;
      decoder.removeAttribute("src");
      decoder.load();
      URL.revokeObjectURL(objectURL);
      resolve(result || null);
    };
    var drawFirstFrame = function() {
      try {
        if (decoder.readyState < 2 || !decoder.videoWidth || !decoder.videoHeight) { finish(null); return; }
        makePosterCanvas(decoder).toBlob(finish, "image/jpeg", 0.92);
      } catch (error) { finish(null); }
    };
    var timeout = setTimeout(function() { finish(null); }, 3000);
    job.cancel = function() { finish(null); };
    decoder.muted = true;
    decoder.playsInline = true;
    decoder.preload = "auto";
    // loadeddata means the frame at currentTime 0 is decoded and can be copied.
    decoder.onloadeddata = drawFirstFrame;
    decoder.onloadedmetadata = function() {
      if (!Number.isFinite(decoder.duration) || decoder.duration <= 0) { finish(null); return; }
      if (decoder.readyState >= 2) { drawFirstFrame(); return; }
      // Some browsers do not seek to 0, so ask for a real seek as a fallback.
      decoder.currentTime = 0;
    };
    decoder.onseeked = drawFirstFrame;
    decoder.onerror = function() { finish(null); };
    decoder.src = objectURL;
  });
}

async function loadingPosterFor(url, config, wanted, job) {
  if (!posterCacheEnabled(config)) return null;
  try {
    var key = new URL(url, document.baseURI).href;
    var posters = await caches.open(Poster_Cache_Name);
    var response = await posters.match(key);
    if (!wanted()) return null;
    if (response) return await response.blob();
    // Migrate only this film's old browser cache, never another video's frame.
    var videos = await caches.open(Video_Cache_Name);
    var videoResponse = await videos.match(key);
    if (!videoResponse || !wanted()) return null;
    var videoBlob = await videoResponse.blob();
    if (!wanted()) return null;
    var poster = await extractCachedFrame(videoBlob, job);
    if (poster && wanted()) void storePoster(poster, url, config);
    return poster;
  } catch (error) {
    logDebug("No matching cached loading frame available", error);
    return null;
  }
}

function showLoadingPoster(wrap, url, config, wanted) {
  // Once the selection is known, never keep a preview from another film.
  var matchingStartup = readStartupPoster(url);
  try { window.localStorage.setItem(startupPosterKey() + ":selected", url); } catch (error) {}
  Startup_Poster_Url = url;
  Startup_Poster = matchingStartup;
  wrap.style.background = "#000 " + (matchingStartup ? 'url("' + matchingStartup + '")' : "none") +
    " center / cover no-repeat fixed";
  if (matchingStartup) return;
  if (!posterCacheEnabled(config)) return;
  var poster = document.createElement("img");
  poster.id = "animated-bg-loading-frame";
  poster.alt = "";
  poster.style.visibility = "hidden";
  var objectURL = null;
  var job = { cancel: null };
  var disposed = false;
  var cleanup = function() {
    disposed = true;
    if (job.cancel) job.cancel();
    poster.remove();
    if (objectURL) URL.revokeObjectURL(objectURL);
    objectURL = null;
  };
  Active_Poster_Cleanup = cleanup;
  poster.addEventListener("load", function() {
    if (!disposed && wanted()) {
      poster.style.visibility = "visible";
      saveStartupPoster(poster, url, config);
    }
  });
  poster.addEventListener("error", cleanup);
  wrap.appendChild(poster);
  void loadingPosterFor(url, config, function() { return !disposed && wanted(); }, job).then(function(blob) {
    if (!blob || disposed || !wanted()) return;
    objectURL = URL.createObjectURL(blob);
    poster.src = objectURL;
  });
}

function releaseBackgroundMedia() {
  Media_Generation++;
  if (Active_Poster_Cleanup) Active_Poster_Cleanup();
  Active_Poster_Cleanup = null;
  if (Active_Frame !== null) cancelAnimationFrame(Active_Frame);
  Active_Frame = null;
  if (Active_Canvas) Active_Canvas.remove();
  Active_Canvas = null;
  if (Active_Media) {
    var old = Active_Media;
    Active_Media = null;
    if (old.tagName === "VIDEO") {
      old.pause();
      old.removeAttribute("src");
      old.load();
    }
    old.remove();
  }
  if (Active_Object_URL) URL.revokeObjectURL(Active_Object_URL);
  Active_Object_URL = null;
}

async function setBackgroundMedia(wrap, url, config) {
  releaseBackgroundMedia();
  var generation = Media_Generation;
  var isVideo = !!isVideoUrl(url);
  var media = document.createElement(isVideo ? "video" : "img");
  var surface = isVideo ? document.createElement("canvas") : media;
  var context = isVideo ? surface.getContext("2d", { alpha: false }) : null;
  var playing = false;
  var lastFrameTime = -Infinity;
  var lastMediaTime = -1;
  var hasVideoFrame = false;
  var firstFrameCaptured = false;
  var captureFirstFrame = function() {
    if (firstFrameCaptured || !active() || media.readyState < 2 ||
        !media.videoWidth || !media.videoHeight) return;
    firstFrameCaptured = true;
    // Capture before playback: currentTime is still 0, so this is the true
    // first frame of the URL that is about to be shown.
    saveCanvasPoster(surface, url, config, media);
  };
  Active_Media = media;
  if (isVideo) Active_Canvas = surface;
  surface.style.visibility = "hidden";
  surface.style.background = "#000";
  var active = function() { return generation === Media_Generation && wrap.isConnected; };
  // Buffering at the loop boundary must preserve the last decoded frame.
  var holdFrame = function() {
    playing = false;
    if (active() && Active_Frame !== null) {
      cancelAnimationFrame(Active_Frame);
      Active_Frame = null;
    }
  };
  var hide = function() {
    holdFrame();
    surface.style.visibility = "hidden";
  };
  // Never expose the <video>: Android's native overlay is not part of a canvas frame.
  // Optional poster export is separate; cross-origin playback does not require it.
  var drawFrame = function(now) {
    if (!active()) return;
    Active_Frame = null;
    if (media.error || media.paused) {
      hide();
      return;
    }
    if (!playing || media.ended) {
      if (media.loop) holdFrame();
      else hide();
      return;
    }
    if (!media.seeking && media.readyState >= 2 && media.videoWidth && media.videoHeight &&
        now - lastFrameTime >= 1000 / 30 && media.currentTime !== lastMediaTime) {
      try {
        // Bound canvas work on tablets; preserve the source aspect ratio for object-fit.
        var scale = Math.min(1, 1280 / Math.max(media.videoWidth, media.videoHeight));
        var width = Math.max(1, Math.round(media.videoWidth * scale));
        var height = Math.max(1, Math.round(media.videoHeight * scale));
        if (surface.width !== width || surface.height !== height) {
          surface.width = width;
          surface.height = height;
        }
        context.drawImage(media, 0, 0, width, height);
        // Only a successfully copied decoded frame may replace the black floor.
        surface.style.visibility = "visible";
        if (!hasVideoFrame) {
          hasVideoFrame = true;
          if (Active_Poster_Cleanup) Active_Poster_Cleanup();
          Active_Poster_Cleanup = null;
          // The exact first frame is captured from loadeddata. If that event
          // was missed, keep no poster rather than save a later frame.
        }
        lastFrameTime = now;
        lastMediaTime = media.currentTime;
      } catch (error) {
        // A temporary decode gap must not hide a frame already on the canvas.
        logDebug("Cannot draw video frame; retaining previous frame", error);
      }
    }
    Active_Frame = requestAnimationFrame(drawFrame);
  };
  var play = function() {
    try {
      var result = media.play();
      if (result) {
        result.catch(function(error) {
          hide();
          logDebug("Autoplay blocked; keeping black background", error);
        });
      }
    } catch (error) {
      hide();
      logDebug("Cannot start video; keeping black background", error);
    }
  };
  if (isVideo) {
    surface.id = "animated-bg-canvas";
    media.id = "cinemagraph";
    // Inline styles apply before insertion, even if HA recreates its shadow styles.
    media.style.cssText = "position:absolute!important;left:0!important;top:0!important;" +
      "width:1px!important;height:1px!important;visibility:hidden!important;" +
      "opacity:0!important;pointer-events:none!important;";
    media.autoplay = true;
    media.loop = true;
    media.muted = true;
    media.defaultMuted = true;
    media.controls = false;
    media.playsInline = true;
    media.preload = "auto";
    media.setAttribute("muted", "");
    media.setAttribute("playsinline", "");
    media.setAttribute("webkit-playsinline", "");
    media.setAttribute("disablepictureinpicture", "");
    media.setAttribute("disableremoteplayback", "");
    media.setAttribute("aria-hidden", "true");
    media.tabIndex = -1;
    media.addEventListener("loadeddata", captureFirstFrame);
    media.addEventListener("playing", function() {
      if (!active() || !context) return;
      playing = true;
      lastMediaTime = -1;
      if (Active_Frame === null) Active_Frame = requestAnimationFrame(drawFrame);
    });
    ["pause", "emptied"].forEach(function(event) {
      media.addEventListener(event, hide);
    });
    media.addEventListener("waiting", holdFrame);
    media.addEventListener("ended", function() {
      if (media.loop) holdFrame();
      else hide();
    });
    media.addEventListener("error", function() {
      hide();
      if (active() && Active_Object_URL) {
        URL.revokeObjectURL(Active_Object_URL);
        Active_Object_URL = null;
        media.src = url;
        play();
      }
    });
    showLoadingPoster(wrap, url, config, function() { return active() && !hasVideoFrame; });
    wrap.appendChild(surface);
  } else {
    media.alt = "";
    media.addEventListener("load", function() {
      if (active()) surface.style.visibility = "visible";
    });
    media.addEventListener("error", hide);
  }
  wrap.appendChild(media);
  if (isVideo && !context) {
    logDebug("Canvas unavailable; keeping black background");
    return;
  }
  var blob = isVideo ? await cachedVideo(url, config) : null;
  // A different view may have been selected during the download.
  if (!active()) return;
  if (blob) Active_Object_URL = URL.createObjectURL(blob);
  media.src = Active_Object_URL || url;
  if (isVideo) play();
}

function isVideoUrl(url) {
  if (typeof url !== "string" || !url) return false;
  var path = url.split(/[?#]/, 1)[0];
  var dot = path.lastIndexOf(".");
  if (dot < 0) return false;
  var extension = path.slice(dot + 1).toLowerCase();
  return extension === "mp4" || extension === "webm";
}

// Remove the Lovelace theme background while a background is active.
function clearThemeBackground(node, current_config) {
  var nextBackground = (current_config && current_config.background) || "transparent";
  if (node.style.background === nextBackground) return;
  node.style.background = nextBackground;
}

// Restore the Lovelace theme background.
function resetThemeBackground(node) {
  node.style.background = null;
}

// Loop briefly over the view nodes: Home Assistant rebuilds them after a tab switch.
function paintViewNodes(active) {
  var view = BackgroundApp.view;
  if (!view) return;
  var config = resolveActiveConfig();
  view.querySelectorAll("hui-view, hui-panel-view, hui-masonry-view, hui-sections-view").forEach(function(node) {
    if (active && config) clearThemeBackground(node, config);
    else resetThemeBackground(node);
  });
}

function keepViewBackgrounds(active) {
  paintViewNodes(active);
  if (!BackgroundApp.backgroundTimer) {
    BackgroundApp.backgroundTimer = setInterval(function() {
      locateDashboard();
      paintViewNodes(active && backgroundVisible());
      BackgroundApp.viewReady = !!BackgroundApp.view;
      BackgroundApp.backgroundTicks++;
      if (BackgroundApp.backgroundTicks > 20) {
        stopViewBackgroundLoop();
        BackgroundApp.backgroundTicks = 0;
      }
      BackgroundApp.booted = true;
    }, 100);
  }
}

function stopViewBackgroundLoop() {
  clearInterval(BackgroundApp.backgroundTimer);
  BackgroundApp.backgroundTimer = null;
}

function updateDebugFlag() {
  var config = BackgroundApp.rootConfig;
  BackgroundApp.debug = !!(config && config.debug);
  if (BackgroundApp.debug && config.display_user_agent === true) {
    alert(navigator.userAgent);
  }
}

function clearBackgroundDom(keepBlack) {
  releaseBackgroundMedia();
  destroyCieloElement();
  Active_Renderer = null;
  BackgroundApp.lastUrl = null;
  BackgroundApp.lastState = null;
  if (BackgroundApp.ui && BackgroundApp.ui.shadowRoot) {
    Styled_Roots.add(BackgroundApp.ui.shadowRoot);
  }
  Styled_Roots.forEach(function(root) {
    ["background-video", "cielo-background", "animated-bg-style", "animated-bg-panel-style"].forEach(function(id) {
      var element = root.getElementById(id);
      if (element) element.remove();
    });
  });
  Styled_Roots.clear();
  if (!keepBlack) setPageBlack(false);
}

// Locate the dashboard elements through Home Assistant's shadow DOM.
function locateDashboard() {
  BackgroundApp.rootConfig = null;
  BackgroundApp.view = null;
  BackgroundApp.lovelace = null;
  BackgroundApp.ui = null;
  BackgroundApp.panelHolder = null;

  var host = document.querySelector("home-assistant");
  var node = host && host.shadowRoot;
  node = node && node.querySelector("home-assistant-main");
  node = node && node.shadowRoot;
  node = node && node.querySelector("app-drawer-layout partial-panel-resolver, ha-drawer partial-panel-resolver");
  node = (node && node.shadowRoot) || node;
  node = node && node.querySelector("ha-panel-lovelace");
  BackgroundApp.host = host;
  if (node) BackgroundApp.panelHolder = node.shadowRoot || null;
  node = node && node.shadowRoot;
  node = node && node.querySelector("hui-root");
  BackgroundApp.ui = node || null;

  if (node) {
    BackgroundApp.lovelace = node.lovelace || null;
    var lovelaceConfig = BackgroundApp.lovelace && BackgroundApp.lovelace.config;
    BackgroundApp.rootConfig = lovelaceConfig ? lovelaceConfig.animated_background : null;
    BackgroundApp.view = node.shadowRoot ? node.shadowRoot.getElementById("view") : null;
  }
}

function onHassUpdate(value) {
  var previous = BackgroundApp.hass;
  if (previous && previous.panelUrl != value.panelUrl) {
    restartPlugin();
  }
  BackgroundApp.hass = value;
  var config = resolveActiveConfig();
  if (BackgroundApp.booted) {
    if (config && rendererMode(config) === "cielo") {
      renderScene();
    } else if (config && config.entity) {
      if (Active_Renderer === "cielo") {
        renderScene();
        return;
      }
      var state = entityState(config.entity);
      var entityData = value.states ? value.states[config.entity] : null;
      var updated = entityData ? entityData.last_updated : null;
      var stateChanged = BackgroundApp.lastState != state;
      var forceRefresh = config.refresh_on_update && updated !== BackgroundApp.lastUpdated;
      if (stateChanged || forceRefresh) {
        if (forceRefresh && !stateChanged) {
          BackgroundApp.lastState = null;
          BackgroundApp.lastUrl = null;
        }
        stopViewBackgroundLoop();
        renderScene();
      }
    }
  } else {
    renderScene();
  }
}

function observeRegions() {
  var current = BackgroundApp.observer;
  if (!current.view) {
    current.view = new MutationObserver(function(mutations) {
      mutations.forEach(function(mutation) {
        if (!mutation.addedNodes.length) return;
        if (!resolveActiveConfig() && BackgroundApp.viewReady) {
          logDebug("No configuration found for this view");
        }
        BackgroundApp.viewReady = false;
        stopViewBackgroundLoop();
        clearRefreshTimer();
        renderScene();
      });
    });
  }
  if (!current.hui) {
    current.hui = new MutationObserver(function(mutations) {
      mutations.forEach(function(mutation) {
        if (!mutation.addedNodes.length) return;
        logDebug("Dashboard re-rendered; refreshing background");
        renderScene();
      });
    });
  }
  if (!current.panel) {
    current.panel = new MutationObserver(function(mutations) {
      mutations.forEach(function(mutation) {
        if (!mutation.removedNodes.length) return;
        var node = mutation.removedNodes[0];
        if (node && node.nodeName && node.nodeName.toLowerCase() === "hui-editor") {
          restartPlugin();
        }
      });
    });
  }

  current.view.observe(BackgroundApp.view, {
    characterData: true, childList: true, subtree: true, characterDataOldValue: true
  });
  current.hui.disconnect();
  current.hui.observe(BackgroundApp.ui, {
    characterData: true, childList: true, subtree: true, characterDataOldValue: true
  });
  current.panel.disconnect();
  if (BackgroundApp.panelHolder) {
    current.panel.observe(BackgroundApp.panelHolder, {
      characterData: true, childList: true, subtree: true, characterDataOldValue: true
    });
  }
}

function bootPlugin() {
  locateDashboard();
  if (!BackgroundApp.ui || !BackgroundApp.view || !BackgroundApp.host ||
      typeof BackgroundApp.host.provideHass !== "function") {
    restartPlugin();
    return;
  }
  updateDebugFlag();
  logStatus("Starting");
  logDebug("Starting, Debug mode enabled");
  if (!BackgroundApp.booted && !resolveActiveConfig()) {
    if (BackgroundApp.debug) logDebug("No configuration found");
    else logStatus("No configuration found");
  }

  if (!BackgroundApp.hass) {
    BackgroundApp.host.provideHass({
      set hass(value) {
        onHassUpdate(value);
      }
    });
  } else if (!BackgroundApp.booted) {
    renderScene();
  }

  if (!BackgroundApp.view) {
    restartPlugin();
    return;
  }
  observeRegions();
}

function restartPlugin() {
  clearBackgroundDom(true);
  clearRefreshTimer();
  clearInterval(BackgroundApp.restartTimer);
  BackgroundApp.restartTimer = setInterval(function() {
    locateDashboard();
    if (BackgroundApp.ui && BackgroundApp.view && BackgroundApp.host &&
        typeof BackgroundApp.host.provideHass === "function") {
      clearInterval(BackgroundApp.restartTimer);
      BackgroundApp.restartTimer = null;
      BackgroundApp.lastEntity = null;
      BackgroundApp.lastState = null;
      BackgroundApp.lastUpdated = null;
      BackgroundApp.booted = false;
      BackgroundApp.viewReady = false;
      stopViewBackgroundLoop();
      if (BackgroundApp.observer.view) BackgroundApp.observer.view.disconnect();
      bootPlugin();
    }
  }, 200);
}

bootPlugin();

console.info(
  '%c ANIMATED-BACKGROUND %c v' + PLUGIN_VERSION + ' ',
  'color: white; background: #3b5bdb; font-weight: 700;',
  'color: white; background: #222; font-weight: 700;'
);
