#!/usr/bin/env node
// Records the Cielo parameter gallery on a dedicated Home Assistant test
// dashboard. It needs an admin token so it can create the hidden dashboard and
// inject a deterministic weather state / clock into the browser session.
//
// Usage:
//   HA_URL=http://homeassistant.local:8123 \
//   HA_TOKEN_FILE=../.ha-credentials/access-token \
//   CIELO_ENTITY=weather.home \
//   node tools/capture-cielo-gifs.mjs
//
// Env:
//   HA_URL, HA_TOKEN or HA_TOKEN_FILE (required)
//   CIELO_ENTITY (required, weather.*)
//   CIELO_DASHBOARD (default: cielo-preview)
//   OUT_DIR (default: docs/images/cielo)
//   ONLY (comma separated scene ids), STILL=1 (PNG probes), QUALITY override
//   FPS (default 5), WIDTH/HEIGHT (default 800x450), GIF_WIDTH (default 640)
//   BRAVE_BIN (default brave-browser), SETUP_ONLY=1
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, rm, readdir } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const WORKSPACE = path.resolve(ROOT, '..');
const HA = process.env.HA_URL?.replace(/\/$/, '');
const ENTITY = process.env.CIELO_ENTITY;
if (!HA) throw new Error('HA_URL is required');
if (!ENTITY) throw new Error('CIELO_ENTITY is required');
const token = process.env.HA_TOKEN || (await readFile(
  process.env.HA_TOKEN_FILE || path.join(WORKSPACE, '.ha-credentials/access-token'),
  'utf8',
)).trim();
const DASHBOARD = process.env.CIELO_DASHBOARD || 'cielo-preview';
const VIEW = 'cielo';
const OUT_DIR = path.resolve(ROOT, process.env.OUT_DIR || 'docs/images/cielo');
const WORK_DIR = path.join(WORKSPACE, '.work/cielo-gif');
const STILL_DIR = path.join(WORK_DIR, 'preview');
const FRAMES_DIR = path.join(WORK_DIR, 'frames');
const FPS = Number(process.env.FPS || 5);
const WIDTH = Number(process.env.WIDTH || 800);
const HEIGHT = Number(process.env.HEIGHT || 450);
const GIF_WIDTH = Number(process.env.GIF_WIDTH || 640);
const GIF_HEIGHT = Math.round(GIF_WIDTH * 9 / 16);
const STILL = process.env.STILL === '1';
const QUALITY_OVERRIDE = process.env.QUALITY || '';
const BRAVE = process.env.BRAVE_BIN || 'brave-browser';

const BASE_OPTIONS = {
  renderer: 'cielo',
  entity: ENTITY,
  transparent_panel: true,
  quality: 'high',
  animations: true,
  scenery: 'mountains',
  parallax: true,
  rain_intensity: 'auto',
  snow_intensity: 'auto',
  hail_intensity: 'auto',
  aurora: 'off',
  meteors: 'off',
  rainbow: 'off',
  halo: 'off',
  birds: 'off',
  puddles: 'off',
  window_drops: 'off',
  mist: 'off',
  season: 'off',
  wind_effects: 'off',
  snow_cover: 'off',
  heat_shimmer: 'off',
  max_fps: 60,
};

const PARTLY = { cond: 'partlycloudy', temp: 18, wind: 12, humidity: 55, cloud: 35, precip: 0 };
const CLEAR = { cond: 'sunny', temp: 23, wind: 8, humidity: 48, cloud: 5, precip: 0 };
const NIGHT = { cond: 'clear-night', temp: 5, wind: 5, humidity: 50, cloud: 0, precip: 0 };
const RAIN = { cond: 'pouring', temp: 11, wind: 16, humidity: 95, cloud: 100, precip: 3 };
const WINTER = { cond: 'snowy', temp: -5, wind: 8, humidity: 82, cloud: 90, precip: 2 };

const sceneries = [[
  'mountains', 'hills', 'none', 'lake', 'coast', 'dunes', 'forest', 'city',
  'arctic', 'canyon', 'savanna',
].map((scenery) => ({ label: `scenery: ${scenery}`, options: { scenery } }))];
const SCENERY_SCENE = {
  id: 'scenery',
  ts: '2026-06-21T10:00:00Z',
  weather: PARTLY,
  quality: 'medium',
  durationMs: 1600,
  variants: sceneries[0],
};

const effects = [
  {
    id: 'effect-aurora',
    ts: '2026-01-15T21:00:00Z',
    weather: { cond: 'clear-night', temp: -12, wind: 4, humidity: 45, cloud: 0, precip: 0 },
    quality: 'high',
    durationMs: 4200,
    variants: [{ label: 'aurora: heavy', options: { scenery: 'arctic', aurora: 'heavy' } }],
  },
  {
    id: 'effect-meteors',
    ts: '2026-01-15T21:00:00Z',
    weather: { cond: 'clear-night', temp: 2, wind: 4, humidity: 45, cloud: 0, precip: 0 },
    quality: 'high',
    durationMs: 4200,
    variants: [{ label: 'meteors: auto', options: { scenery: 'hills', meteors: 'auto', parallax: false } }],
  },
  {
    id: 'effect-rainbow',
    ts: '2026-06-21T03:00:00Z',
    weather: { cond: 'rainy', temp: 14, wind: 8, humidity: 90, cloud: 60, precip: 2 },
    quality: 'high',
    durationMs: 4200,
    variants: [{ label: 'rainbow: auto', options: { scenery: 'hills', rainbow: 'auto', rain_intensity: 'light' } }],
  },
  {
    id: 'effect-halo',
    ts: '2026-06-21T10:00:00Z',
    weather: { cond: 'partlycloudy', temp: 10, wind: 6, humidity: 70, cloud: 35, precip: 0 },
    quality: 'high',
    durationMs: 3800,
    variants: [{ label: 'halo: auto', options: { scenery: 'hills', halo: 'auto' } }],
  },
  {
    id: 'effect-birds',
    ts: '2026-06-21T10:00:00Z',
    weather: CLEAR,
    quality: 'high',
    durationMs: 3800,
    variants: [{ label: 'birds: auto', options: { scenery: 'hills', birds: 'auto' } }],
  },
  {
    id: 'effect-puddles',
    ts: '2026-10-15T11:00:00Z',
    weather: RAIN,
    quality: 'high',
    durationMs: 3800,
    variants: [{ label: 'puddles: heavy', options: { scenery: 'city', puddles: 'heavy', rain_intensity: 'light' } }],
  },
  {
    id: 'effect-window-drops',
    ts: '2026-10-15T11:00:00Z',
    weather: RAIN,
    quality: 'high',
    durationMs: 3800,
    variants: [{ label: 'window_drops: auto', options: { scenery: 'forest', window_drops: 'auto', rain_intensity: 'medium' } }],
  },
  {
    id: 'effect-mist',
    ts: '2026-06-21T03:30:00Z',
    weather: { cond: 'fog', temp: 8, wind: 2, humidity: 98, cloud: 60, precip: 0 },
    quality: 'high',
    durationMs: 3800,
    variants: [{ label: 'mist: heavy', options: { scenery: 'forest', mist: 'heavy' } }],
  },
  {
    id: 'effect-season',
    ts: '2026-06-21T10:00:00Z',
    weather: { cond: 'sunny', temp: 15, wind: 8, humidity: 55, cloud: 10, precip: 0 },
    quality: 'high',
    durationMs: 1800,
    variants: ['spring', 'summer', 'autumn', 'winter'].map((season) => ({
      label: `season: ${season}`,
      options: { scenery: 'forest', season },
    })),
  },
  {
    id: 'effect-wind',
    ts: '2026-06-21T10:00:00Z',
    weather: { cond: 'partlycloudy', temp: 17, wind: 45, humidity: 55, cloud: 30, precip: 0 },
    quality: 'high',
    durationMs: 3800,
    variants: [{ label: 'wind_effects: auto', options: { scenery: 'savanna', wind_effects: 'auto' } }],
  },
  {
    id: 'effect-snow-cover',
    ts: '2026-01-15T10:00:00Z',
    weather: WINTER,
    quality: 'high',
    durationMs: 3800,
    variants: [{ label: 'snow_cover: auto', options: { scenery: 'hills', snow_cover: 'auto' } }],
  },
  {
    id: 'effect-heat-shimmer',
    ts: '2026-07-15T11:00:00Z',
    weather: { cond: 'sunny', temp: 38, wind: 4, humidity: 25, cloud: 0, precip: 0 },
    quality: 'high',
    durationMs: 3800,
    variants: [{ label: 'heat_shimmer: auto', options: { scenery: 'canyon', heat_shimmer: 'auto' } }],
  },
];

const intensities = [
  ['rain', RAIN, 'rain_intensity', '2026-10-15T11:00:00Z', 'mountains'],
  ['snow', WINTER, 'snow_intensity', '2026-01-15T10:00:00Z', 'hills'],
  ['hail', { cond: 'hail', temp: 13, wind: 10, humidity: 85, cloud: 95, precip: 2 }, 'hail_intensity', '2026-06-21T10:00:00Z', 'city'],
].map(([name, weather, key, ts, scenery]) => ({
  id: `intensity-${name}`,
  ts,
  weather,
  quality: 'medium',
  durationMs: 1600,
  variants: ['off', 'light', 'medium', 'heavy'].map((level) => ({
    label: `${key}: ${level}`,
    options: { scenery, [key]: level },
  })),
}));

const QUALITY_SCENE = {
  id: 'quality',
  ts: '2026-01-15T21:00:00Z',
  weather: { cond: 'clear-night', temp: -10, wind: 4, humidity: 45, cloud: 0, precip: 0 },
  quality: 'high',
  durationMs: 1700,
  variants: ['lite', 'low', 'medium', 'high', 'cinema'].map((quality) => ({
    label: `quality: ${quality}`,
    options: { scenery: 'hills', aurora: 'heavy', meteors: 'auto', parallax: false },
    quality,
  })),
};

const SCENES = [SCENERY_SCENE, ...effects, ...intensities, QUALITY_SCENE];
const only = (process.env.ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);
const selected = only.length ? SCENES.filter((scene) => only.includes(scene.id)) : SCENES;

const dashboardConfig = {
  title: 'Cielo Preview',
  animated_background: {
    renderer: 'cielo',
    entity: ENTITY,
    transparent_panel: true,
    quality: 'medium',
    animations: true,
    scenery: 'mountains',
    parallax: true,
  },
  views: [
    {
      title: 'Cielo',
      path: VIEW,
      type: 'sections',
      max_columns: 2,
      sections: [
        {
          type: 'grid',
          cards: [
            {
              type: 'markdown',
              content: '# Cielo Preview\n**Test dashboard for the parameter gallery.**\n\nWeather and time are simulated while the demo clips are recorded. Normal use follows the weather entity below.',
            },
            { type: 'weather-forecast', entity: ENTITY, forecast_type: 'daily', show_current: true, name: 'Warsaw' },
          ],
        },
        {
          type: 'grid',
          cards: [
            { type: 'entities', title: 'Sun', entities: ['sun.sun'] },
            {
              type: 'markdown',
              content: '**Sceneries** `mountains` `hills` `none` `lake` `coast` `dunes` `forest` `city` `arctic` `canyon` `savanna`\n\n**Effects** `aurora` `meteors` `rainbow` `halo` `birds` `puddles` `window_drops` `mist` `season` `wind_effects` `snow_cover` `heat_shimmer`\n\n**Quality** `auto` `lite` `low` `medium` `high` `cinema`',
            },
          ],
        },
      ],
    },
  ],
};

async function haClient() {
  const base = HA.replace(/^http/, 'ws');
  const ws = new WebSocket(`${base}/api/websocket`);
  let id = 1;
  const pending = new Map();
  await new Promise((resolve, reject) => {
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === 'auth_required') ws.send(JSON.stringify({ type: 'auth', access_token: token }));
      else if (msg.type === 'auth_ok') resolve();
      else if (msg.type === 'auth_invalid') reject(new Error('Home Assistant rejected the token'));
      else if (msg.type === 'result') {
        const p = pending.get(msg.id);
        if (!p) return;
        pending.delete(msg.id);
        msg.success ? p.resolve(msg.result) : p.reject(new Error(JSON.stringify(msg.error)));
      }
    });
    ws.addEventListener('error', reject);
  });
  const call = (type, extra = {}) => new Promise((resolve, reject) => {
    const i = id++;
    pending.set(i, { resolve, reject });
    ws.send(JSON.stringify({ id: i, type, ...extra }));
  });
  return { call, close: () => ws.close() };
}

async function ensureDashboard(h) {
  const list = await h.call('lovelace/dashboards/list');
  let item = list.find((d) => d.url_path === DASHBOARD);
  if (!item) {
    const created = await h.call('lovelace/dashboards/create', {
      url_path: DASHBOARD,
      title: 'Cielo Preview',
      icon: 'mdi:weather-partly-cloudy',
      show_in_sidebar: false,
      require_admin: false,
      mode: 'storage',
    });
    item = created?.id ? { id: created.id } : (await h.call('lovelace/dashboards/list')).find((d) => d.url_path === DASHBOARD);
    console.log('dashboard created:', DASHBOARD, item?.id);
  }
  if (!item?.id) throw new Error(`dashboard ${DASHBOARD} could not be resolved`);
  await h.call('lovelace/config/save', { url_path: DASHBOARD, config: dashboardConfig });
  console.log('dashboard ready:', `${HA}/${DASHBOARD}/${VIEW}`, item.id);
}

if (process.env.SETUP_ONLY === '1') {
  const h = await haClient();
  await ensureDashboard(h);
  h.close();
  process.exit(0);
}

async function setupDashboard() {
  const h = await haClient();
  try { await ensureDashboard(h); } finally { h.close(); }
}
await setupDashboard();

await mkdir(WORK_DIR, { recursive: true });
await mkdir(STILL_DIR, { recursive: true });
await mkdir(FRAMES_DIR, { recursive: true });
await mkdir(OUT_DIR, { recursive: true });
if (!STILL) {
  const existing = await readdir(OUT_DIR);
  const selectedFiles = new Set(selected.map((scene) => `${scene.id}.gif`));
  for (const f of existing) if (selectedFiles.has(f)) await rm(path.join(OUT_DIR, f), { force: true });
}

const port = 9400 + Math.floor(Math.random() * 500);
const profile = path.join(WORK_DIR, `brave-profile-${process.pid}`);
const home = path.join(WORK_DIR, 'brave-home');
await rm(profile, { recursive: true, force: true });
let brave = null;
let ws = null;
let nextId = 1;
const pending = new Map();
let captureFrames = [];
const logs = [];

async function cleanup() {
  try { ws?.close(); } catch {}
  try { brave?.kill('SIGTERM'); } catch {}
  await sleep(300);
  try { await rm(profile, { recursive: true, force: true }); } catch {}
}

function cdp(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evalv(expression) {
  const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) return { exception: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result?.value;
}

const FIND_EXPR = `(() => {
  let sky = null;
  const deep = (r) => {
    if (!r) return;
    for (const el of r.querySelectorAll('*')) {
      if (el.tagName === 'CIELO-SKY-BACKGROUND') sky = el;
      if (el.shadowRoot) deep(el.shadowRoot);
    }
  };
  deep(document);
  if (!sky) return { error: 'no sky', href: location.href, title: document.title };
  const canvas = sky._els?.canvas;
  return {
    href: location.href, hasRenderer: !!sky._renderer, failed: sky._renderer?.failed,
    quality: sky._renderer?.quality, requested: sky._renderer?.requested,
    software: sky._renderer?.software, canvas: canvas && [canvas.width, canvas.height],
    view: sky._view && [sky._view.w, sky._view.h], still: sky._still, perfStill: sky._perfStill,
    raf: !!sky._raf, time: sky._time, cond: sky._model?.cur?.cond,
  };
})()`;

const HIDE_CHROME_EXPR = `(() => {
  const hidden = [];
  const deep = (r) => {
    if (!r) return;
    for (const el of r.querySelectorAll('*')) {
      if (el.tagName === 'HA-SIDEBAR') { el.style.display = 'none'; hidden.push('HA-SIDEBAR'); }
      if (el.tagName === 'HA-TOP-APP-BAR-FIXED') { el.style.display = 'none'; hidden.push('TOP_BAR'); }
      if (el.tagName === 'PARTIAL-PANEL-RESOLVER') {
        el.style.setProperty('width', '100%', 'important');
        el.style.setProperty('margin', '0', 'important');
        el.style.setProperty('padding', '0', 'important');
        hidden.push('PPR');
      }
      if (el.tagName === 'HA-DRAWER' && el.shadowRoot && !el.shadowRoot.querySelector('#cielo-capture-drawer')) {
        const st = document.createElement('style');
        st.id = 'cielo-capture-drawer';
        st.textContent = '.layout{display:block!important}.sidebar-shell{display:none!important}.app-content{width:100%!important;margin:0!important;padding:0!important}';
        el.shadowRoot.appendChild(st);
        hidden.push('DRAWER_CSS');
      }
      if (el.tagName === 'HUI-ROOT' && el.shadowRoot && !el.shadowRoot.querySelector('#cielo-capture-header')) {
        const st = document.createElement('style');
        st.id = 'cielo-capture-header';
        st.textContent = '.header{display:none!important}.toolbar{display:none!important}';
        el.shadowRoot.appendChild(st);
        hidden.push('HUI_ROOT_HEADER');
      }
      if (el.shadowRoot) deep(el.shadowRoot);
    }
  };
  deep(document);
  return hidden;
})()`;

const HIDE_CARDS_EXPR = `(() => {
  const tags = ['HUI-CARD', 'HUI-SECTION', 'HUI-GRID-SECTION', 'HUI-VIEW', 'HUI-SECTIONS-VIEW'];
  const hidden = [];
  const deep = (r) => {
    if (!r) return;
    for (const el of r.querySelectorAll(tags.join(','))) {
      if (el.tagName === 'CIELO-SKY-BACKGROUND') continue;
      el.style.setProperty('display', 'none', 'important');
      hidden.push(el.tagName);
      if (el.shadowRoot) hidden.push('SHADOW:' + el.tagName);
    }
    for (const el of r.querySelectorAll('*')) if (el.shadowRoot) deep(el.shadowRoot);
  };
  deep(document);
  return [...new Set(hidden)];
})()`;

const LABEL_EXPR = (text) => `(() => {
  let el = document.getElementById('cielo-demo-label');
  if (!el) {
    el = document.createElement('div');
    el.id = 'cielo-demo-label';
    el.style.cssText = 'position:fixed;left:28px;bottom:28px;z-index:2147483647;pointer-events:none;padding:12px 18px;border-radius:10px;background:rgba(4,8,18,0.66);color:#fff;font:600 ${Math.max(18, Math.round(WIDTH / 56))}px/1.2 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;letter-spacing:0.01em;box-shadow:0 4px 18px rgba(0,0,0,0.25);border:1px solid rgba(255,255,255,0.14);backdrop-filter:blur(6px);';
    document.documentElement.appendChild(el);
  }
  el.textContent = 'Cielo · ' + ${JSON.stringify(text)};
  return el.textContent;
})()`;

const APPLY_EXPR = (spec) => `(() => {
  const spec = ${JSON.stringify(spec)};
  let sky = null;
  const deep = (r) => {
    if (!r) return;
    for (const el of r.querySelectorAll('*')) {
      if (el.tagName === 'CIELO-SKY-BACKGROUND') sky = el;
      if (el.shadowRoot) deep(el.shadowRoot);
    }
  };
  deep(document);
  if (!sky) return { error: 'no sky' };
  if (!window.__cieloOrigHass) window.__cieloOrigHass = sky._hass;
  const origHass = window.__cieloOrigHass;
  const origState = origHass.states[spec.entity];
  if (!origState) return { error: 'no weather state' };
  const t = spec.ts;
  const forecast = [0, 1].map((i) => ({
    datetime: new Date(t + i * 3600000).toISOString(),
    condition: spec.weather.cond,
    temperature: spec.weather.temp,
    precipitation: spec.weather.precip ?? 0,
    humidity: spec.weather.humidity ?? 50,
    cloud_coverage: spec.weather.cloud ?? 0,
    wind_speed: spec.weather.wind ?? 0,
    wind_bearing: spec.weather.bearing ?? 270,
    is_daytime: !String(spec.weather.cond).includes('night'),
  }));
  const attributes = {
    ...origState.attributes,
    temperature: spec.weather.temp,
    humidity: spec.weather.humidity ?? 50,
    wind_speed: spec.weather.wind ?? 0,
    wind_bearing: spec.weather.bearing ?? 270,
    cloud_coverage: spec.weather.cloud ?? 0,
    precipitation: spec.weather.precip ?? 0,
    dew_point: spec.weather.dew ?? (spec.weather.temp - 4),
    forecast,
  };
  const fake = {
    ...origHass,
    states: {
      ...origHass.states,
      [spec.entity]: { ...origState, state: spec.weather.cond, attributes },
    },
  };
  Object.defineProperty(sky, 'hass', { configurable: true, get() { return window.__cieloFakeHass || fake; }, set(v) {} });
  window.__cieloFakeHass = fake;
  sky._hass = fake;
  Date.now = () => spec.ts;
  const config = { ...sky._config, ...spec.options };
  sky.setConfig(config);
  sky._hass = fake;
  sky._still = false;
  sky._perfStill = false;
  sky._sky = null;
  sky._time = 0;
  sky._wind = [0, 0];
  try { sky._updateAll(); } catch (e) { window.__cieloErr = String(e); }
  if (sky._renderer) {
    const wanted = spec.options.quality || sky._config.quality;
    if (wanted && wanted !== 'auto') sky._renderer.setQuality(wanted);
  }
  sky._sky = null;
  try { sky._frame(0, true); } catch (e) { window.__cieloErr = String(e); }
  sky._startLoop();
  const tgt = sky._skyTarget || {};
  return {
    err: window.__cieloErr || null, cond: sky._model?.cur?.cond,
    quality: sky._renderer?.quality, requested: sky._renderer?.requested,
    software: sky._renderer?.software, failed: sky._renderer?.failed,
    altDeg: tgt.altDeg, cover: tgt.cover, rain: tgt.rain, snow: tgt.snow, hail: tgt.hail,
    aurora: tgt.aurora, meteors: tgt.meteors, rainbow: tgt.rainbow, halo: tgt.halo,
    birds: tgt.birds, puddles: tgt.puddles, windowDrops: tgt.windowDrops, mist: tgt.mist,
    season: tgt.season, seasonMode: tgt.seasonMode, windEffects: tgt.windEffects,
    snowCover: tgt.snowCover, heatShimmer: tgt.heatShimmer,
    precip: sky._model?.cur?.precip,
  };
})()`;

function slug(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

async function resample(frames, fps) {
  const sorted = [...frames].sort((a, b) => a.ts - b.ts);
  if (!sorted.length) return [];
  const t0 = sorted[0].ts;
  const tEnd = sorted[sorted.length - 1].ts;
  const count = Math.max(1, Math.round((tEnd - t0) * fps));
  const out = [];
  let fi = 0;
  for (let i = 0; i < count; i++) {
    const target = t0 + i / fps;
    while (fi + 1 < sorted.length && sorted[fi + 1].ts <= target) fi++;
    out.push(sorted[fi]);
  }
  return out;
}

try {
  brave = spawn(BRAVE, [
    '--headless=new', '--no-sandbox', '--disable-crash-reporter', '--hide-scrollbars',
    '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', `--window-size=${WIDTH},${HEIGHT}`,
    '--no-first-run', '--password-store=basic', '--disable-dev-shm-usage',
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank',
  ], {
    env: { ...process.env, HOME: home, XDG_CONFIG_HOME: `${home}/.config`, XDG_CACHE_HOME: `${home}/.cache`, XDG_DATA_HOME: `${home}/.local/share` },
    stdio: 'ignore',
  });
  let up = false;
  for (let i = 0; i < 100; i++) {
    try { await fetch(`http://127.0.0.1:${port}/json/version`); up = true; break; } catch {}
    await sleep(200);
  }
  if (!up) throw new Error('Brave DevTools endpoint did not start');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page');
  if (!page) throw new Error('No page target');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id) {
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result);
    } else if (msg.method === 'Page.screencastFrame') {
      const f = msg.params;
      captureFrames.push({ data: f.data, ts: f.metadata.timestamp });
      ws.send(JSON.stringify({ id: nextId++, method: 'Page.screencastFrameAck', params: { sessionId: f.sessionId } }));
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      logs.push('EXC ' + (d?.exception?.description || d?.text || '').slice(0, 300));
    } else if (msg.method === 'Runtime.consoleAPICalled') {
      const txt = msg.params.args.map((a) => a.value || a.description || '').join(' ');
      if (/Cielo|error|failed|warn/i.test(txt)) logs.push(msg.params.type + ' ' + txt.slice(0, 300));
    }
  });
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Network.enable');
  await cdp('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await cdp('Page.addScriptToEvaluateOnNewDocument', {
    source: `try{localStorage.setItem('hassTokens',JSON.stringify({access_token:${JSON.stringify(token)},token_type:'Bearer',hassUrl:${JSON.stringify(HA)},expires_in:315360000,refresh_token:'',clientId:${JSON.stringify(HA + '/')},expires:Date.now()+315360000000}));localStorage.removeItem('selectedTheme');}catch(e){}`,
  });
  await cdp('Page.navigate', { url: `${HA}/${DASHBOARD}/${VIEW}` });

  let ready = false;
  for (let i = 0; i < 140; i++) {
    const info = await evalv(FIND_EXPR);
    if (info && info.hasRenderer && info.canvas?.[0] > 0) {
      ready = true;
      console.log('renderer ready', JSON.stringify(info));
      break;
    }
    if (i % 20 === 0) console.log('waiting', JSON.stringify(info));
    await sleep(250);
  }
  if (!ready) throw new Error('Cielo renderer did not become ready');
  console.log('chrome hidden', JSON.stringify(await evalv(HIDE_CHROME_EXPR)));
  await sleep(1200);
  console.log('cards hidden', JSON.stringify(await evalv(HIDE_CARDS_EXPR)));
  if (process.env.INSPECT === '1') {
    const dom = await evalv(`(() => {
      const out = [];
      const deep = (r) => {
        if (!r) return;
        for (const el of r.querySelectorAll('*')) {
          const tag = el.tagName;
          const rect = el.getBoundingClientRect();
          if (!rect.width || !rect.height) continue;
          const interesting = rect.top < 90 || /^(HUI-|CIELO-|HA-DRAWER|HA-PANEL|HOME-ASSISTANT)/.test(tag);
          if (interesting && rect.height < 920 && !/^(HA-ICON|HA-SVG|HA-RIPPLE|HA-BUTTON|HA-ICON-BUTTON|HA-TOOLTIP|HA-DROPDOWN|HA-LIST)/.test(tag)) {
            out.push({ tag, id: el.id, cls: typeof el.className === 'string' ? el.className.slice(0, 80) : '', rect: [Math.round(rect.x), Math.round(rect.y), Math.round(rect.width), Math.round(rect.height)], shadow: !!el.shadowRoot });
          }
          if (el.shadowRoot) deep(el.shadowRoot);
        }
      };
      deep(document);
      return out.slice(0, 80);
    })()`);
    console.log('DOM', JSON.stringify(dom, null, 1));
  }

  await sleep(1000);
  for (const scene of selected) {
    const framesDir = path.join(FRAMES_DIR, scene.id);
    await rm(framesDir, { recursive: true, force: true });
    await mkdir(framesDir, { recursive: true });
    let frameNo = 0;
    let variantIndex = 0;
    for (const variant of scene.variants) {
      const quality = QUALITY_OVERRIDE || variant.quality || scene.quality || 'high';
      const options = { ...BASE_OPTIONS, ...variant.options, quality };
      const spec = {
        entity: ENTITY,
        ts: Date.parse(variant.ts || scene.ts),
        weather: { ...scene.weather, ...(variant.weather || {}) },
        options,
      };
      const applied = await evalv(APPLY_EXPR(spec));
      if (applied?.err) console.log(scene.id, 'apply error', applied.err);
      console.log(scene.id, variant.label, 'tgt', JSON.stringify(applied));
      await evalv(HIDE_CHROME_EXPR);
      await evalv(HIDE_CARDS_EXPR);
      const actualQuality = applied?.quality || quality;
      const label = variant.label.startsWith('quality:') && actualQuality !== quality
        ? `${variant.label} → ${actualQuality}`
        : variant.label;
      await evalv(LABEL_EXPR(label));
      await sleep(1200);

      if (STILL) {
        const shot = await cdp('Page.captureScreenshot', { format: 'png' });
        const suffix = scene.variants.length > 1 ? `--${slug(variant.label)}` : '';
        const file = path.join(STILL_DIR, `${scene.id}${suffix}.png`);
        await writeFile(file, Buffer.from(shot.data, 'base64'));
        console.log('still', file);
      } else {
        captureFrames = [];
        await cdp('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: WIDTH, maxHeight: HEIGHT, everyNthFrame: 1 });
        await sleep(scene.durationMs || 2800);
        await cdp('Page.stopScreencast');
        await sleep(180);
        const picked = await resample(captureFrames, FPS);
        if (!picked.length) throw new Error(`no frames for ${scene.id} ${variant.label}`);
        for (const frame of picked) {
          await writeFile(path.join(framesDir, `frame-${String(frameNo++).padStart(4, '0')}.jpg`), Buffer.from(frame.data, 'base64'));
        }
        console.log(scene.id, 'segment', variantIndex, 'frames', picked.length, 'total', frameNo);
      }
      variantIndex++;
    }

    if (!STILL) {
      const gif = path.join(OUT_DIR, `${scene.id}.gif`);
      const ff = spawn('ffmpeg', [
        '-y', '-loglevel', 'error', '-framerate', String(FPS),
        '-i', path.join(framesDir, 'frame-%04d.jpg'),
        '-vf', `scale=${GIF_WIDTH}:${GIF_HEIGHT}:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=96:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
        '-loop', '0', gif,
      ], { stdio: ['ignore', 'ignore', 'inherit'] });
      const code = await new Promise((resolve) => ff.on('close', resolve));
      if (code !== 0) throw new Error(`ffmpeg failed for ${scene.id}`);
      console.log('wrote', gif);
    }
  }
  if (logs.length) console.log('logs tail:', JSON.stringify(logs.slice(-15)));
} finally {
  await cleanup();
}
