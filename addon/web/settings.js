const $ = (id) => document.getElementById(id);
const STORAGE_KEY = "ab-settings-dashboard";
const SELECT_VALUES = {
  renderer: ["video", "cielo"],
  quality: ["auto", "lite", "low", "medium", "high", "cinema"],
  scenery: ["mountains", "hills", "none"],
  rain_intensity: ["auto", "off", "light", "medium", "heavy"],
  snow_intensity: ["auto", "off", "light", "medium", "heavy"],
  hail_intensity: ["auto", "off", "light", "medium", "heavy"],
};

let dashboards = [];
let current = null;
let baseConfig = {};
let stateRows = [];
let editable = false;
let loadToken = 0;
let videoDefaults = null;
let defaultsPromise = Promise.resolve();

const clone = (value) => JSON.parse(JSON.stringify(value ?? {}));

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
  $("save").disabled = !editable;
  $("add-state").disabled = !editable;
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
    const stateInput = document.createElement("input");
    stateInput.type = "text";
    stateInput.placeholder = "clear-night";
    stateInput.value = row.state;
    stateInput.spellcheck = false;
    stateInput.disabled = !editable;
    stateInput.addEventListener("input", () => {
      row.state = stateInput.value;
      updateYamlPreview();
    });
    stateLabel.append(stateTitle, stateInput);

    const urlsLabel = document.createElement("label");
    urlsLabel.className = "field";
    const urlsTitle = document.createElement("span");
    urlsTitle.textContent = "URL or URLs (one per line)";
    const urlsInput = document.createElement("textarea");
    urlsInput.rows = 2;
    urlsInput.placeholder = "/local/animated-background/<id>.hd.mp4";
    urlsInput.value = row.urls;
    urlsInput.spellcheck = false;
    urlsInput.disabled = !editable;
    urlsInput.addEventListener("input", () => {
      row.urls = urlsInput.value;
      updateYamlPreview();
    });
    urlsLabel.append(urlsTitle, urlsInput);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "secondary remove-state";
    remove.textContent = "Remove";
    remove.disabled = !editable;
    remove.addEventListener("click", () => {
      stateRows.splice(index, 1);
      renderStateRows();
      updateYamlPreview();
    });

    wrapper.append(stateLabel, urlsLabel, remove);
    container.append(wrapper);
  });
}

function fillForm(config) {
  $("enabled").checked = config.enabled !== false;
  $("renderer").value = optionValue(config, "renderer", "video");
  $("entity").value = typeof config.entity === "string" ? config.entity : "";
  $("transparent_panel").checked = config.transparent_panel === true;
  $("opacity").value = config.opacity ?? 99;
  $("refresh_on_update").checked = config.refresh_on_update === true;
  $("background").value = typeof config.background === "string" ? config.background : "";

  const useDefaults = !hasVideoSource(config) && defaultsUsable();
  $("default_url").value = typeof config.default_url === "string" && config.default_url.trim() !== ""
    ? config.default_url
    : useDefaults ? String(videoDefaults.default_url || "") : "";
  showNotice(
    "defaults-hint",
    useDefaults ? "Wstawiono domyślne wideo Animated Background — zapisz, aby je zastosować." : "",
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
  $("animations").checked = config.animations !== false;
  $("parallax").checked = config.parallax !== false;

  stateRows = stateRowsFrom(useDefaults ? videoDefaults.state_url : config.state_url);
  renderStateRows();
  updatePanels();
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

function updateVideoCache(next) {
  const existing = baseConfig.video_cache && typeof baseConfig.video_cache === "object" && !Array.isArray(baseConfig.video_cache)
    ? baseConfig.video_cache
    : {};
  const cache = { ...existing, enabled: $("cache_enabled").checked };
  const hours = parseNumber("cache_hours", "Cache refresh", { min: 1 });
  if (hours !== null) cache.refresh_hours = hours;
  const entries = parseNumber("cache_entries", "Maximum cached entries", { min: 1, integer: true });
  if (entries !== null) cache.max_entries = entries;
  next.video_cache = cache;
}

function hasCieloKeys(config) {
  return [
    "quality", "animations", "scenery", "parallax",
    "rain_intensity", "snow_intensity", "hail_intensity", "max_fps",
  ].some((key) => Object.prototype.hasOwnProperty.call(config, key));
}

function buildConfig() {
  const next = clone(baseConfig);
  next.enabled = $("enabled").checked;
  next.renderer = $("renderer").value;
  setOrDelete(next, "entity", $("entity").value.trim());
  next.transparent_panel = $("transparent_panel").checked;
  const opacity = parseNumber("opacity", "Opacity", { min: 0, max: 100 });
  if (opacity === null) delete next.opacity;
  else next.opacity = opacity;
  next.refresh_on_update = $("refresh_on_update").checked;
  setOrDelete(next, "background", $("background").value.trim());

  if (next.renderer === "video") {
    setOrDelete(next, "default_url", $("default_url").value.trim());
    const interval = parseNumber("refresh_interval", "Refresh interval", { min: 0 });
    if (interval === null) delete next.refresh_interval;
    else next.refresh_interval = interval;
    const mapping = parseStateMap();
    if (Object.keys(mapping).length) next.state_url = mapping;
    else delete next.state_url;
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
    const maxFps = parseNumber("max_fps", "Max FPS", { min: 1, max: 60, integer: true });
    if (maxFps === null) delete next.max_fps;
    else next.max_fps = maxFps;
  }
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
  await defaultsPromise;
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
    fillForm({});
    setEditable(false);
    $("dashboard-meta").textContent = "";
    showNotice("form-error", error.message || "Could not load the dashboard.");
    setSaveStatus("");
  }
}

async function loadDashboards() {
  await defaultsPromise;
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
    current.config = result.config ?? config;
    current.hash = result.hash;
    baseConfig = clone(current.config);
    fillForm(baseConfig);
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

function init() {
  $("setup").addEventListener("click", () => postAction("api/setup", "Starting setup…"));
  $("videos").addEventListener("click", () => postAction("api/videos", "Starting download…"));
  $("dashboard").addEventListener("change", () => {
    saveSelectedDashboard($("dashboard").value);
    loadSelected();
  });
  $("reload").addEventListener("click", () => {
    showNotice("form-error", "");
    loadSelected();
  });
  $("add-state").addEventListener("click", () => {
    if (!editable) return;
    stateRows.push({ state: "", urls: "" });
    renderStateRows();
    updateYamlPreview();
    const inputs = $("state-rows").querySelectorAll("input");
    if (inputs.length) inputs[inputs.length - 1].focus();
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
  refreshStatus();
  setInterval(refreshStatus, 3000);
  loadDashboards();
}

init();
