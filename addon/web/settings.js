const $ = (id) => document.getElementById(id);
const STORAGE_KEY = "ab-settings-dashboard";
const CIELO_EFFECT_DEFAULTS = {
  aurora: "auto",
  meteors: "auto",
  rainbow: "auto",
  halo: "auto",
  birds: "auto",
  puddles: "auto",
  window_drops: "off",
  mist: "auto",
  season: "auto",
  wind_effects: "auto",
  snow_cover: "auto",
  heat_shimmer: "auto",
};
const CIELO_EFFECT_KEYS = Object.keys(CIELO_EFFECT_DEFAULTS);
const PROFILE_EXCLUDED_KEYS = [
  "default_url",
  "state_url",
  "views",
  "groups",
  "device_profiles",
  "included_users",
  "excluded_users",
  "included_devices",
  "excluded_devices",
];
const SELECT_VALUES = {
  renderer: ["video", "cielo"],
  quality: ["auto", "lite", "low", "medium", "high", "cinema"],
  scenery: ["mountains", "hills", "none", "lake", "coast", "dunes", "forest", "city", "arctic", "canyon", "savanna"],
  rain_intensity: ["auto", "off", "light", "medium", "heavy"],
  snow_intensity: ["auto", "off", "light", "medium", "heavy"],
  hail_intensity: ["auto", "off", "light", "medium", "heavy"],
  aurora: ["auto", "off", "light", "medium", "heavy"],
  puddles: ["auto", "off", "light", "medium", "heavy"],
  mist: ["auto", "off", "light", "medium", "heavy"],
  season: ["auto", "off", "spring", "summer", "autumn", "winter"],
  meteors: ["auto", "off"],
  rainbow: ["auto", "off"],
  halo: ["auto", "off"],
  birds: ["auto", "off"],
  window_drops: ["auto", "off"],
  wind_effects: ["auto", "off"],
  snow_cover: ["auto", "off"],
  heat_shimmer: ["auto", "off"],
};

let dashboards = [];
let current = null;
let baseConfig = {};
let profiles = [];
let profileIndex = -1;
let stateRows = [];
let editable = false;
let loadToken = 0;
let videoDefaults = null;
let defaultsPromise = Promise.resolve();
let weatherStates = [];
let weatherEntities = [];
let weatherError = "";
let weatherPromise = Promise.resolve();
let weatherRequest = 0;
let deviceOptions = { browsers: [], groups: [], error: "" };
let devicePromise = Promise.resolve();
let deviceRequest = 0;

const clone = (value) => JSON.parse(JSON.stringify(value ?? {}));

function urlsEditable() {
  return editable && profileIndex < 0;
}

function profileForEdit() {
  return profileIndex >= 0 && profiles[profileIndex] ? profiles[profileIndex] : null;
}

function profilesFrom(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => item && typeof item === "object").map((item) => ({
    ...clone(item),
    name: typeof item.name === "string" ? item.name : "",
    match: typeof item.match === "string" ? item.match : "",
    device: typeof item.device === "string" ? item.device : "",
    settings: isObject(item.settings) ? clone(item.settings) : {},
  }));
}

function profileViewConfig(profile) {
  const view = { ...clone(baseConfig), ...clone(profile.settings) };
  view.default_url = baseConfig.default_url;
  view.state_url = clone(baseConfig.state_url);
  return view;
}

function applyProfileControlState() {
  const selected = Boolean(profileForEdit());
  $("profile-name").disabled = !editable || !selected;
  $("profile-match").disabled = !editable || !selected;
  $("profile-device").disabled = !editable || !selected;
  $("delete-profile").disabled = !editable || !selected;
  $("add-profile").disabled = !editable;
  $("default_url").disabled = !editable || selected;
  $("add-state").disabled = !editable || selected;
  $("video-urls-panel").disabled = !editable || selected;
  $("save").disabled = !editable;
  $("profile").disabled = false;
}

function validEntityOption(item) {
  return Boolean(item && typeof item.entity_id === "string" && item.entity_id.trim());
}

function updateDeviceHint() {
  const hint = $("profile-device-hint");
  if (!hint) return;
  if (deviceOptions.error) {
    hint.textContent = `Could not load devices from Home Assistant: ${deviceOptions.error}. The saved value is kept.`;
  } else if (!deviceOptions.browsers.length && !deviceOptions.groups.length) {
    hint.textContent = "No Browser Mod browsers or groups were found yet. Register a browser with Browser Mod or use the User-Agent match.";
  } else {
    hint.textContent = "Browser Mod browser entities match that browser; groups match when the current browser's entity is a member. Leave empty to match only by User-Agent.";
  }
}

function renderDeviceChoices(value) {
  const select = $("profile-device");
  if (!select) return;
  const current = typeof value === "string"
    ? value
    : select.value || (profileForEdit() ? profileForEdit().device || "" : "");
  select.innerHTML = "";
  const none = document.createElement("option");
  none.value = "";
  none.textContent = "No entity/group target (match only by User-Agent)";
  select.append(none);
  const seen = new Set();
  const append = (label, items) => {
    const group = document.createElement("optgroup");
    group.label = label;
    for (const item of items) {
      if (!validEntityOption(item)) continue;
      const entityId = item.entity_id.trim();
      if (seen.has(entityId)) continue;
      seen.add(entityId);
      const option = document.createElement("option");
      option.value = entityId;
      const name = typeof item.name === "string" && item.name.trim() ? item.name.trim() : entityId;
      option.textContent = name === entityId ? entityId : `${name} (${entityId})`;
      group.append(option);
    }
    if (group.children.length) select.append(group);
  };
  append("Browser Mod browsers", deviceOptions.browsers);
  append("Groups", deviceOptions.groups);
  if (current && !seen.has(current)) {
    const saved = document.createElement("option");
    saved.value = current;
    saved.textContent = `${current} (saved, not in the current list)`;
    select.append(saved);
  }
  select.value = current && [...select.options].some((option) => option.value === current) ? current : "";
  updateDeviceHint();
  applyProfileControlState();
}

function renderProfileControls() {
  const select = $("profile");
  select.innerHTML = "";
  const fallback = document.createElement("option");
  fallback.value = "";
  fallback.textContent = "Default (all devices)";
  select.append(fallback);
  profiles.forEach((profile, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = profile.name || `Profile ${index + 1}`;
    select.append(option);
  });
  if (!profileForEdit()) profileIndex = -1;
  select.value = profileIndex >= 0 ? String(profileIndex) : "";
  const profile = profileForEdit();
  $("profile-name").value = profile ? profile.name || "" : "";
  $("profile-match").value = profile ? profile.match || "" : "";
  renderDeviceChoices(profile ? profile.device || "" : "");
  applyProfileControlState();
}

function setText(id, text) {
  $(id).textContent = text;
}

function showNotice(id, text) {
  const el = $(id);
  el.textContent = text || "";
  el.hidden = !text;
}

function setSaveStatus(text, isError = false) {
  const el = $("save-status");
  el.textContent = text || "";
  el.classList.toggle("error", isError);
}

function setActionStatus(text) {
  $("action-status").textContent = text || "";
}

async function fetchJson(url, options) {
  const response = await fetch(url, options);
  let data = null;
  try {
    data = await response.json();
  } catch {
    // Keep the HTTP status as the error message.
  }
  if (!response.ok) {
    const error = new Error((data && data.error) || `HTTP ${response.status}`);
    error.status = response.status;
    error.code = data && data.code;
    throw error;
  }
  return data;
}

async function refreshStatus() {
  try {
    const status = await fetchJson("api/status");
    $("badge").textContent = status.phase;
    $("badge").className = "badge " + (status.phase === "done" ? "ok" : status.phase === "error" ? "err" : "");
    setText("message", status.videos_running ? "Downloading videos…" : status.message);
    setText("log", status.log.join("\n") || "No output yet");
    $("setup").disabled = status.phase === "setup";
    $("videos").disabled = status.videos_running;
  } catch {
    // The install panel is independent of settings; a transient HTTP error
    // should not replace the last known status.
  }
}

async function postAction(path, busyText) {
  setActionStatus(busyText);
  try {
    const response = await fetch(path, { method: "POST" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    setActionStatus("Started.");
    await refreshStatus();
  } catch (error) {
    setActionStatus(`Could not start: ${error.message}`);
  }
}

function selectedUrlPath() {
  const value = $("dashboard").value;
  return value === "__default__" ? null : value;
}

function dashboardQuery(urlPath) {
  return urlPath === null ? "api/settings/dashboard" : `api/settings/dashboard?url_path=${encodeURIComponent(urlPath)}`;
}

function setEditable(flag) {
  editable = flag;
  document.querySelectorAll("#settings-form input, #settings-form select, #settings-form textarea, #settings-form button").forEach((el) => {
    el.disabled = !editable;
  });
  applyProfileControlState();
  renderStateRows();
}

function optionValue(config, key, fallback) {
  const value = config[key];
  return typeof value === "string" && SELECT_VALUES[key].includes(value) ? value : fallback;
}

function stateRowsFrom(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  return Object.entries(value).map(([state, urls]) => ({
    state,
    urls: Array.isArray(urls) ? urls.map(String).join("\n") : String(urls ?? ""),
  }));
}

async function loadVideoDefaults() {
  try {
    const data = await fetchJson("api/settings/defaults");
    if (data && typeof data === "object" && !Array.isArray(data)) videoDefaults = data;
  } catch {
    // The defaults are optional: leave the form empty when they cannot be read.
    videoDefaults = null;
  }
}

async function loadWeatherOptions() {
  const request = ++weatherRequest;
  try {
    const data = await fetchJson("api/settings/weather");
    if (request !== weatherRequest) return;
    weatherStates = Array.isArray(data && data.states)
      ? data.states.filter((state) => typeof state === "string" && state)
      : [];
    weatherEntities = Array.isArray(data && data.entities)
      ? data.entities.filter((entity) => entity && typeof entity.entity_id === "string")
      : [];
    weatherError = data && typeof data.entities_error === "string" ? data.entities_error : "";
  } catch (error) {
    if (request !== weatherRequest) return;
    weatherStates = [];
    weatherEntities = [];
    weatherError = error.message || "Could not load weather settings.";
  }
  const entitySelect = $("entity");
  if (entitySelect) renderEntityOptions(entitySelect.value);
  updateEntityHint();
}

function normalizeDeviceList(value) {
  if (!Array.isArray(value)) return [];
  return value.filter(validEntityOption).map((item) => ({
    entity_id: item.entity_id.trim(),
    name: typeof item.name === "string" ? item.name : "",
  }));
}

async function loadDeviceOptions() {
  const request = ++deviceRequest;
  try {
    const data = await fetchJson("api/settings/devices");
    if (request !== deviceRequest) return;
    deviceOptions = {
      browsers: normalizeDeviceList(data && data.browsers),
      groups: normalizeDeviceList(data && data.groups),
      error: data && typeof data.error === "string" ? data.error : "",
    };
  } catch (error) {
    if (request !== deviceRequest) return;
    deviceOptions = {
      browsers: deviceOptions.browsers,
      groups: deviceOptions.groups,
      error: error.message || "Could not load devices.",
    };
  }
  renderDeviceChoices();
}

function updateEntityHint() {
  const hint = $("entity-hint");
  if (!hint) return;
  if (weatherError) {
    hint.textContent = `Could not load weather entities from Home Assistant: ${weatherError}. The saved entity is kept.`;
  } else if (!weatherEntities.length) {
    hint.textContent = "No weather.* entities were found in Home Assistant. The saved entity is kept.";
  } else {
    hint.textContent = "Only weather.* entities from Home Assistant are listed. Video mode uses the entity state in state_url. Cielo needs a weather.* entity.";
  }
}

function renderEntityOptions(currentValue) {
  const select = $("entity");
  if (!select) return;
  const value = typeof currentValue === "string" ? currentValue : select.value;
  select.innerHTML = "";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = weatherEntities.length ? "Select a weather entity" : "No weather entities found";
  select.append(placeholder);
  const seen = new Set();
  for (const entity of weatherEntities) {
    if (!entity || typeof entity.entity_id !== "string" || seen.has(entity.entity_id)) continue;
    seen.add(entity.entity_id);
    const option = document.createElement("option");
    option.value = entity.entity_id;
    const name = typeof entity.name === "string" && entity.name.trim() ? entity.name.trim() : entity.entity_id;
    const state = typeof entity.state === "string" && entity.state ? ` — ${entity.state}` : "";
    option.textContent = (name !== entity.entity_id ? `${name} (${entity.entity_id})` : entity.entity_id) + state;
    select.append(option);
  }
  if (value && !seen.has(value)) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    select.append(option);
  }
  select.value = value && [...select.options].some((option) => option.value === value) ? value : "";
  updateEntityHint();
}

function weatherStateChoices(current) {
  const choices = Array.isArray(weatherStates) ? [...weatherStates] : [];
  if (!choices.length && videoDefaults && videoDefaults.state_url && typeof videoDefaults.state_url === "object") {
    for (const state of Object.keys(videoDefaults.state_url)) {
      if (!choices.includes(state)) choices.push(state);
    }
  }
  if (current && !choices.includes(current)) choices.push(current);
  return choices;
}

function syncStateOptions() {
  const selects = [...$("state-rows").querySelectorAll("select.state-select")];
  selects.forEach((select, index) => {
    const rowState = stateRows[index] ? stateRows[index].state.trim() : "";
    for (const option of select.options) {
      if (!option.value) continue;
      const used = stateRows.some((row, other) => other !== index && row.state.trim() === option.value);
      option.disabled = used && option.value !== rowState;
    }
  });
}

function hasVideoSource(config) {
  const defaultUrl = typeof config.default_url === "string" ? config.default_url.trim() : "";
  if (defaultUrl) return true;
  const stateMap = config.state_url;
  if (!stateMap || typeof stateMap !== "object" || Array.isArray(stateMap)) return false;
  return Object.values(stateMap).some((value) => {
    if (Array.isArray(value)) return value.some((item) => String(item ?? "").trim() !== "");
    return String(value ?? "").trim() !== "";
  });
}

function defaultsUsable() {
  if (!videoDefaults) return false;
  const defaultUrl = typeof videoDefaults.default_url === "string" ? videoDefaults.default_url.trim() : "";
  const stateUrl = videoDefaults.state_url;
  const hasState = stateUrl && typeof stateUrl === "object" && !Array.isArray(stateUrl)
    && Object.keys(stateUrl).length > 0;
  return Boolean(defaultUrl) || hasState;
}

function updatePanels() {
  const renderer = $("renderer").value;
  $("video-panel").hidden = renderer !== "video";
  $("cielo-panel").hidden = renderer !== "cielo";
}

function renderStateRows() {
  const container = $("state-rows");
  container.innerHTML = "";
  if (!stateRows.length) {
    const empty = document.createElement("p");
    empty.className = "state-empty";
    empty.textContent = "No state mappings yet. The default URL will be used for every state.";
    container.append(empty);
    return;
  }
  stateRows.forEach((row, index) => {
    const wrapper = document.createElement("div");
    wrapper.className = "state-row";

    const stateLabel = document.createElement("label");
    stateLabel.className = "field";
    const stateTitle = document.createElement("span");
    stateTitle.textContent = "State";
    const stateSelect = document.createElement("select");
    stateSelect.className = "state-select";
    stateSelect.disabled = !urlsEditable();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Select a weather state";
    stateSelect.append(placeholder);
    for (const state of weatherStateChoices(row.state.trim())) {
      const option = document.createElement("option");
      option.value = state;
      option.textContent = state;
      stateSelect.append(option);
    }
    stateSelect.value = row.state;
    stateSelect.addEventListener("change", () => {
      row.state = stateSelect.value;
      syncStateOptions();
      updateYamlPreview();
    });
    stateLabel.append(stateTitle, stateSelect);

    const urlsLabel = document.createElement("label");
    urlsLabel.className = "field";
    const urlsTitle = document.createElement("span");
    urlsTitle.textContent = "URL or URLs (one per line)";
    const urlsInput = document.createElement("textarea");
    urlsInput.rows = 2;
    urlsInput.placeholder = "/local/animated-background/<id>.hd.mp4";
    urlsInput.value = row.urls;
    urlsInput.spellcheck = false;
    urlsInput.disabled = !urlsEditable();
    urlsInput.addEventListener("input", () => {
      row.urls = urlsInput.value;
      updateYamlPreview();
    });
    urlsLabel.append(urlsTitle, urlsInput);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "secondary remove-state";
    remove.textContent = "Remove";
    remove.disabled = !urlsEditable();
    remove.addEventListener("click", () => {
      stateRows.splice(index, 1);
      renderStateRows();
      updateYamlPreview();
    });

    wrapper.append(stateLabel, urlsLabel, remove);
    container.append(wrapper);
  });
  syncStateOptions();
}

function fillForm(config) {
  renderProfileControls();
  $("enabled").checked = config.enabled !== false;
  $("renderer").value = optionValue(config, "renderer", "video");
  renderEntityOptions(typeof config.entity === "string" ? config.entity : "");
  $("transparent_panel").checked = config.transparent_panel === true;
  $("opacity").value = config.opacity ?? 99;
  $("refresh_on_update").checked = config.refresh_on_update === true;
  $("background").value = typeof config.background === "string" ? config.background : "";

  const useDefaults = !hasVideoSource(config) && defaultsUsable()
    && optionValue(config, "renderer", "video") !== "cielo";
  $("default_url").value = typeof config.default_url === "string" && config.default_url.trim() !== ""
    ? config.default_url
    : useDefaults ? String(videoDefaults.default_url || "") : "";
  showNotice(
    "defaults-hint",
    useDefaults && profileIndex < 0 ? "Wstawiono domyślne wideo Animated Background — zapisz, aby je zastosować." : "",
  );
  $("refresh_interval").value = config.refresh_interval ?? "";
  const cache = config.video_cache && typeof config.video_cache === "object" && !Array.isArray(config.video_cache)
    ? config.video_cache
    : {};
  $("cache_enabled").checked = cache.enabled !== false;
  $("cache_hours").value = cache.refresh_hours ?? 24;
  $("cache_entries").value = cache.max_entries ?? 32;

  $("quality").value = optionValue(config, "quality", "auto");
  $("scenery").value = optionValue(config, "scenery", "mountains");
  $("rain_intensity").value = optionValue(config, "rain_intensity", "auto");
  $("snow_intensity").value = optionValue(config, "snow_intensity", "auto");
  $("hail_intensity").value = optionValue(config, "hail_intensity", "auto");
  $("max_fps").value = Number.isInteger(config.max_fps) ? config.max_fps : "";
  for (const key of CIELO_EFFECT_KEYS) {
    $(key).value = optionValue(config, key, CIELO_EFFECT_DEFAULTS[key]);
  }
  $("animations").checked = config.animations !== false;
  $("parallax").checked = config.parallax !== false;

  stateRows = stateRowsFrom(useDefaults ? videoDefaults.state_url : config.state_url);
  renderStateRows();
  updatePanels();
  applyProfileControlState();
  updateYamlPreview();
}

function parseNumber(id, label, { min, max, integer } = {}) {
  const raw = $(id).value.trim();
  if (raw === "") return null;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`${label} must be a number.`);
  if (integer && !Number.isInteger(value)) throw new Error(`${label} must be a whole number.`);
  if (min !== undefined && value < min) throw new Error(`${label} must be at least ${min}.`);
  if (max !== undefined && value > max) throw new Error(`${label} must be at most ${max}.`);
  return value;
}

function setOrDelete(target, key, value) {
  if (value === "" || value === null || value === undefined) delete target[key];
  else target[key] = value;
}

function parseStateMap() {
  const mapping = {};
  for (const row of stateRows) {
    const state = row.state.trim();
    const lines = row.urls.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (!state && !lines.length) continue;
    if (!state) throw new Error("Every state mapping needs a state name.");
    if (Object.prototype.hasOwnProperty.call(mapping, state)) {
      throw new Error(`State "${state}" is mapped more than once.`);
    }
    mapping[state] = lines.length <= 1 ? (lines[0] ?? "") : lines;
  }
  return mapping;
}

function formVideoCache(existingValue) {
  const existing = existingValue && typeof existingValue === "object" && !Array.isArray(existingValue)
    ? existingValue
    : {};
  const cache = { ...existing, enabled: $("cache_enabled").checked };
  const hours = parseNumber("cache_hours", "Cache refresh", { min: 1 });
  if (hours !== null) cache.refresh_hours = hours;
  const entries = parseNumber("cache_entries", "Maximum cached entries", { min: 1, integer: true });
  if (entries !== null) cache.max_entries = entries;
  return cache;
}

function updateVideoCache(next, existingValue = baseConfig.video_cache) {
  next.video_cache = formVideoCache(existingValue);
}

function hasCieloKeys(config) {
  return [
    "quality", "animations", "scenery", "parallax",
    "rain_intensity", "snow_intensity", "hail_intensity", "max_fps",
    ...CIELO_EFFECT_KEYS,
  ].some((key) => Object.prototype.hasOwnProperty.call(config, key));
}

function applyCommonFields(next) {
  next.enabled = $("enabled").checked;
  next.renderer = $("renderer").value;
  setOrDelete(next, "entity", $("entity").value.trim());
  next.transparent_panel = $("transparent_panel").checked;
  const opacity = parseNumber("opacity", "Opacity", { min: 0, max: 100 });
  if (opacity === null) delete next.opacity;
  else next.opacity = opacity;
  next.refresh_on_update = $("refresh_on_update").checked;
  setOrDelete(next, "background", $("background").value.trim());
}

function applyProfileFields(next) {
  applyCommonFields(next);
  const interval = parseNumber("refresh_interval", "Refresh interval", { min: 0 });
  if (interval === null) delete next.refresh_interval;
  else next.refresh_interval = interval;
  next.video_cache = formVideoCache(next.video_cache);
  next.quality = $("quality").value;
  next.animations = $("animations").checked;
  next.scenery = $("scenery").value;
  next.parallax = $("parallax").checked;
  next.rain_intensity = $("rain_intensity").value;
  next.snow_intensity = $("snow_intensity").value;
  next.hail_intensity = $("hail_intensity").value;
  for (const key of CIELO_EFFECT_KEYS) next[key] = $(key).value;
  const maxFps = parseNumber("max_fps", "Max FPS", { min: 1, max: 60, integer: true });
  if (maxFps === null) delete next.max_fps;
  else next.max_fps = maxFps;
  for (const key of PROFILE_EXCLUDED_KEYS) delete next[key];
}

function buildProfileSettings(existing) {
  const next = clone(existing);
  applyProfileFields(next);
  return next;
}

function validateProfiles(list) {
  const seen = new Set();
  list.forEach((profile) => {
    const name = typeof profile.name === "string" ? profile.name.trim() : "";
    if (!name) throw new Error("Every device profile needs a name.");
    const key = name.toLowerCase();
    if (seen.has(key)) throw new Error(`Profile names must be unique: ${name}`);
    seen.add(key);
    const match = typeof profile.match === "string" ? profile.match.trim() : "";
    const device = typeof profile.device === "string" ? profile.device.trim() : "";
    if (device && !/^[a-z0-9_]+\.[a-z0-9_]+$/.test(device)) {
      throw new Error(`Profile "${name}" has an invalid device/group entity ID.`);
    }
    if (!match && !device) {
      throw new Error(`Profile "${name}" needs a device/group entity or a User-Agent match.`);
    }
  });
}

function profilesForSave() {
  const list = profiles.map((profile) => {
    const settings = clone(profile.settings);
    for (const key of PROFILE_EXCLUDED_KEYS) delete settings[key];
    return {
      ...clone(profile),
      name: typeof profile.name === "string" ? profile.name.trim() : "",
      match: typeof profile.match === "string" ? profile.match.trim() : "",
      device: typeof profile.device === "string" ? profile.device.trim() : "",
      settings,
    };
  });
  const selected = profileIndex >= 0 ? list[profileIndex] : null;
  if (selected) {
    selected.name = $("profile-name").value.trim();
    selected.match = $("profile-match").value.trim();
    selected.device = $("profile-device").value.trim();
    selected.settings = buildProfileSettings(selected.settings);
  }
  validateProfiles(list);
  return list;
}

function buildConfig() {
  const next = clone(baseConfig);
  if (profileForEdit()) {
    next.device_profiles = profilesForSave();
    return next;
  }
  applyCommonFields(next);
  // URLs are shared by every profile and stay editable even when Default uses Cielo.
  setOrDelete(next, "default_url", $("default_url").value.trim());
  const mapping = parseStateMap();
  if (Object.keys(mapping).length) next.state_url = mapping;
  else delete next.state_url;
  if (next.renderer === "video") {
    const interval = parseNumber("refresh_interval", "Refresh interval", { min: 0 });
    if (interval === null) delete next.refresh_interval;
    else next.refresh_interval = interval;
    updateVideoCache(next);
  } else if (Object.prototype.hasOwnProperty.call(baseConfig, "video_cache")) {
    updateVideoCache(next);
  }
  if (next.renderer === "cielo" || hasCieloKeys(baseConfig)) {
    next.quality = $("quality").value;
    next.animations = $("animations").checked;
    next.scenery = $("scenery").value;
    next.parallax = $("parallax").checked;
    next.rain_intensity = $("rain_intensity").value;
    next.snow_intensity = $("snow_intensity").value;
    next.hail_intensity = $("hail_intensity").value;
    for (const key of CIELO_EFFECT_KEYS) next[key] = $(key).value;
    const maxFps = parseNumber("max_fps", "Max FPS", { min: 1, max: 60, integer: true });
    if (maxFps === null) delete next.max_fps;
    else next.max_fps = maxFps;
  }
  const list = profilesForSave();
  if (list.length) next.device_profiles = list;
  else delete next.device_profiles;
  return next;
}

function yamlKey(key) {
  return /^[A-Za-z0-9_.-]+$/.test(key) ? key : JSON.stringify(key);
}

function yamlScalar(value) {
  if (value === null || value === undefined) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function toYaml(value, indent = 0) {
  const pad = "  ".repeat(indent);
  if (Array.isArray(value)) {
    if (!value.length) return "[]";
    return value.map((item) => {
      if (isObject(item) || Array.isArray(item)) {
        const lines = toYaml(item, indent + 1).split("\n");
        return `${pad}- ${lines[0].trimStart()}${lines.length > 1 ? "\n" + lines.slice(1).join("\n") : ""}`;
      }
      return `${pad}- ${yamlScalar(item)}`;
    }).join("\n");
  }
  if (isObject(value)) {
    const entries = Object.entries(value);
    if (!entries.length) return "{}";
    return entries.map(([key, item]) => {
      if (isObject(item) && Object.keys(item).length) {
        return `${pad}${yamlKey(key)}:\n${toYaml(item, indent + 1)}`;
      }
      if (Array.isArray(item) && item.length) {
        return `${pad}${yamlKey(key)}:\n${toYaml(item, indent + 1)}`;
      }
      const scalar = Array.isArray(item) ? "[]" : isObject(item) ? "{}" : yamlScalar(item);
      return `${pad}${yamlKey(key)}: ${scalar}`;
    }).join("\n");
  }
  return yamlScalar(value);
}

function buildYamlBlock() {
  const config = buildConfig();
  return Object.keys(config).length ? `animated_background:\n${toYaml(config, 1)}` : "animated_background: {}";
}

function updateYamlPreview() {
  try {
    $("yaml-preview").textContent = buildYamlBlock();
  } catch {
    $("yaml-preview").textContent = "Complete the fields above to generate the YAML block.";
  }
}

function readSavedDashboard() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function saveSelectedDashboard(value) {
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Selection persistence is optional (private browsing can reject storage).
  }
}

async function loadSelected() {
  await Promise.all([defaultsPromise, weatherPromise, devicePromise]);
  const token = ++loadToken;
  const urlPath = selectedUrlPath();
  current = null;
  setSaveStatus("Loading dashboard…");
  showNotice("notice", "");
  showNotice("form-error", "");
  try {
    const data = await fetchJson(dashboardQuery(urlPath));
    if (token !== loadToken) return;
    current = data;
    baseConfig = clone(data.config || {});
    profiles = profilesFrom(baseConfig.device_profiles);
    profileIndex = -1;
    fillForm(baseConfig);
    setEditable(Boolean(data.editable));
    const dashboard = data.dashboard || {};
    $("dashboard-meta").textContent = `${dashboard.title || "Dashboard"} · ${dashboard.mode || "unknown"}`;
    showNotice("notice", data.editable ? "" : (data.reason || "This dashboard is read-only here."));
    setSaveStatus("");
  } catch (error) {
    if (token !== loadToken) return;
    current = null;
    baseConfig = {};
    profiles = [];
    profileIndex = -1;
    fillForm({});
    setEditable(false);
    $("dashboard-meta").textContent = "";
    showNotice("form-error", error.message || "Could not load the dashboard.");
    setSaveStatus("");
  }
}

async function loadDashboards() {
  await Promise.all([defaultsPromise, weatherPromise, devicePromise]);
  const select = $("dashboard");
  try {
    const data = await fetchJson("api/settings/dashboards");
    dashboards = Array.isArray(data.dashboards) ? data.dashboards : [];
    select.innerHTML = "";
    if (!dashboards.length) {
      const option = document.createElement("option");
      option.value = "";
      option.textContent = "No dashboards found";
      select.append(option);
      select.disabled = true;
      showNotice("form-error", "Home Assistant did not return any dashboards.");
      return;
    }
    for (const dashboard of dashboards) {
      const option = document.createElement("option");
      option.value = dashboard.url_path === null ? "__default__" : dashboard.url_path;
      option.textContent = dashboard.title + (dashboard.url_path ? ` (${dashboard.url_path})` : "");
      select.append(option);
    }
    select.disabled = false;
    const values = [...select.options].map((option) => option.value);
    const saved = readSavedDashboard();
    const chosen = saved && values.includes(saved)
      ? saved
      : values.includes("lovelace") ? "lovelace"
        : values.includes("__default__") ? "__default__" : values[0];
    select.value = chosen;
    await loadSelected();
  } catch (error) {
    select.disabled = true;
    showNotice("form-error", error.message || "Could not list dashboards.");
    setEditable(false);
  }
}

function fallbackCopy(text) {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } finally {
    area.remove();
  }
  if (!copied) throw new Error("Clipboard is not available");
}

async function copyYaml() {
  showNotice("form-error", "");
  let text;
  try {
    text = buildYamlBlock();
  } catch (error) {
    showNotice("form-error", error.message);
    return;
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        fallbackCopy(text);
      }
    } else {
      fallbackCopy(text);
    }
    setSaveStatus("YAML block copied.");
  } catch (error) {
    showNotice("form-error", `Could not copy the YAML block: ${error.message}`);
    setSaveStatus("");
  }
}

async function saveSettings() {
  showNotice("form-error", "");
  if (!current || !current.editable) return;
  let config;
  try {
    config = buildConfig();
  } catch (error) {
    showNotice("form-error", error.message);
    return;
  }

  $("save").disabled = true;
  setSaveStatus("Saving…");
  try {
    const result = await fetchJson("api/settings/dashboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url_path: current.dashboard ? current.dashboard.url_path : selectedUrlPath(),
        config,
        expected_hash: current.hash,
      }),
    });
    const selectedName = profileForEdit() ? $("profile-name").value.trim() : null;
    current.config = result.config ?? config;
    current.hash = result.hash;
    baseConfig = clone(current.config);
    profiles = profilesFrom(baseConfig.device_profiles);
    profileIndex = selectedName
      ? profiles.findIndex((profile) => profile.name === selectedName)
      : -1;
    if (profileIndex < 0) profileIndex = -1;
    fillForm(profileIndex >= 0 ? profileViewConfig(profiles[profileIndex]) : baseConfig);
    setEditable(Boolean(current.editable));
    setSaveStatus(result.backup ? `Saved. Backup: ${result.backup}` : "Saved.");
  } catch (error) {
    if (error.status === 409 && error.code === "conflict") {
      showNotice("form-error", "The dashboard changed since it was loaded. Click Reload, then apply your changes again.");
    } else {
      showNotice("form-error", error.message || "Could not save the dashboard.");
    }
    setSaveStatus("");
  } finally {
    $("save").disabled = !(current && current.editable);
  }
}

function captureCurrentState() {
  if (!editable) return;
  if (profileForEdit()) {
    const profile = profiles[profileIndex];
    profile.name = $("profile-name").value.trim();
    profile.match = $("profile-match").value.trim();
    profile.device = $("profile-device").value.trim();
    profile.settings = buildProfileSettings(profile.settings);
  } else {
    baseConfig = buildConfig();
  }
}

function init() {
  $("setup").addEventListener("click", () => postAction("api/setup", "Starting setup…"));
  $("videos").addEventListener("click", () => postAction("api/videos", "Starting download…"));
  $("dashboard").addEventListener("change", () => {
    saveSelectedDashboard($("dashboard").value);
    loadSelected();
  });
  $("reload").addEventListener("click", () => {
    showNotice("form-error", "");
    weatherPromise = loadWeatherOptions();
    devicePromise = loadDeviceOptions();
    loadSelected();
  });
  $("profile").addEventListener("change", () => {
    showNotice("form-error", "");
    const raw = $("profile").value;
    const next = raw === "" ? -1 : Number(raw);
    const target = Number.isInteger(next) && next >= 0 && profiles[next] ? next : -1;
    if (target === profileIndex) return;
    if (editable) {
      try {
        captureCurrentState();
      } catch (error) {
        showNotice("form-error", error.message);
        $("profile").value = profileIndex >= 0 ? String(profileIndex) : "";
        return;
      }
    }
    profileIndex = target;
    if (profileIndex >= 0) fillForm(profileViewConfig(profiles[profileIndex]));
    else fillForm(baseConfig);
  });
  $("add-profile").addEventListener("click", () => {
    if (!editable) return;
    showNotice("form-error", "");
    try {
      captureCurrentState();
    } catch (error) {
      showNotice("form-error", error.message);
      return;
    }
    const existing = new Set(profiles.map((profile) => String(profile.name || "").trim().toLowerCase()));
    let number = 1;
    let name = "";
    do {
      name = `Profile ${number++}`;
    } while (existing.has(name.toLowerCase()));
    // New profiles start from Default, never from another device's profile.
    profileIndex = -1;
    fillForm(baseConfig);
    const settings = clone(baseConfig);
    for (const key of PROFILE_EXCLUDED_KEYS) delete settings[key];
    applyProfileFields(settings);
    const profile = { name, match: "", device: "", settings };
    profiles.push(profile);
    profileIndex = profiles.length - 1;
    fillForm(profileViewConfig(profile));
  });
  $("delete-profile").addEventListener("click", () => {
    if (!editable || profileIndex < 0) return;
    showNotice("form-error", "");
    profiles.splice(profileIndex, 1);
    profileIndex = -1;
    fillForm(baseConfig);
  });
  $("profile-name").addEventListener("input", () => {
    const option = $("profile").selectedOptions[0];
    if (!option || profileIndex < 0) return;
    option.textContent = $("profile-name").value.trim() || `Profile ${profileIndex + 1}`;
  });
  $("add-state").addEventListener("click", () => {
    if (!urlsEditable()) return;
    stateRows.push({ state: "", urls: "" });
    renderStateRows();
    updateYamlPreview();
    const selects = $("state-rows").querySelectorAll("select.state-select");
    if (selects.length) selects[selects.length - 1].focus();
  });
  $("save").addEventListener("click", saveSettings);
  $("copy").addEventListener("click", copyYaml);
  $("settings-form").addEventListener("submit", (event) => event.preventDefault());
  $("settings-form").addEventListener("input", () => {
    updatePanels();
    updateYamlPreview();
  });
  $("settings-form").addEventListener("change", () => {
    updatePanels();
    updateYamlPreview();
  });
  defaultsPromise = loadVideoDefaults();
  weatherPromise = loadWeatherOptions();
  devicePromise = loadDeviceOptions();
  refreshStatus();
  setInterval(refreshStatus, 3000);
  loadDashboards();
}

init();
