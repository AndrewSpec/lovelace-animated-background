const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const root = path.join(__dirname, '..');
const { cieloDir, cieloModules, readShaderSource } = require('./cielo-modules.cjs');
const cieloSource = cieloModules()
  .map(({ name, file }) => {
    const source = fs.readFileSync(file, 'utf8');
    // Expose the internal quality table and renderer class to the test without
    // adding any production hook.
    return name === '60-renderer.js'
      ? source + '\nglobalThis.__cieloTest = { QUALITY, SkyRenderer, resolveSizes };\n'
      : name === '90-card.js'
        ? source + '\nglobalThis.__cieloTest.PERF_WARMUP_MS = PERF_WARMUP_MS;\nglobalThis.__cieloTest.PERF_RETRY_MS = PERF_RETRY_MS;\n'
        : source;
  })
  .join('\n')
  .replaceAll('__VERSION__', '0.1.4-bg');
const backgroundSource = fs.readFileSync(path.join(root, 'vendor', 'cielo', 'background.js'), 'utf8');

function setup({ coarse = false, userAgent = 'Mozilla/5.0 (X11; Linux x86_64)', cores = 8, memory = 8, dpr = 2, fakeTimers = false } = {}) {
  const defined = new Map();
  const navigator = { userAgent, hardwareConcurrency: cores, deviceMemory: memory };
  const window = {
    devicePixelRatio: dpr,
    matchMedia: query => ({ matches: query === '(pointer: coarse)' ? coarse : false }),
    customElements: {
      define(name, klass) { defined.set(name, klass); },
      get(name) { return defined.get(name); }
    }
  };
  class HTMLElement {}
  const timers = [];
  let timerClock = 0;
  let nextTimerId = 1;
  const scheduleTimer = (fn, ms) => {
    const id = nextTimerId++;
    timers.push({ id, at: timerClock + Math.max(0, Number(ms) || 0), fn });
    return id;
  };
  const clearTimer = id => {
    const index = timers.findIndex(timer => timer.id === id);
    if (index !== -1) timers.splice(index, 1);
  };
  const advanceTimers = ms => {
    const end = timerClock + ms;
    for (;;) {
      let due = null;
      for (const timer of timers) {
        if (timer.at <= end && (!due || timer.at < due.at || (timer.at === due.at && timer.id < due.id))) due = timer;
      }
      if (!due) break;
      timers.splice(timers.indexOf(due), 1);
      timerClock = due.at;
      due.fn();
    }
    timerClock = end;
  };
  const ctx = vm.createContext({
    window, navigator, HTMLElement,
    customElements: window.customElements,
    console: { log() {}, warn() {}, error() {} },
    setTimeout: fakeTimers ? scheduleTimer : setTimeout,
    clearTimeout: fakeTimers ? clearTimer : clearTimeout,
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    document: { hidden: false, createElement() { return {}; } }
  });
  vm.runInContext('(function () {\n' + cieloSource + '\n' + backgroundSource + '\n})();', ctx);
  return {
    ctx,
    Background: defined.get('cielo-sky-background'),
    QUALITY: ctx.__cieloTest.QUALITY,
    SkyRenderer: ctx.__cieloTest.SkyRenderer,
    resolveSizes: ctx.__cieloTest.resolveSizes,
    PERF_WARMUP_MS: ctx.__cieloTest.PERF_WARMUP_MS,
    PERF_RETRY_MS: ctx.__cieloTest.PERF_RETRY_MS,
    timers: fakeTimers ? { advance: advanceTimers, pending: () => timers.slice() } : null
  };
}

function backgroundObject(Background, quality) {
  const obj = Object.create(Background.prototype);
  obj._config = { quality };
  obj._autoQuality = null;
  obj._still = false;
  obj._goStill = () => { obj._still = true; };
  return obj;
}

function perfObject(Background, quality, { autoQuality = quality === 'auto' ? 'medium' : null, rendererQuality, software = false } = {}) {
  const obj = Object.create(Background.prototype);
  obj._config = { quality };
  obj._autoQuality = autoQuality;
  obj._cinemaOff = false;
  obj._perf = { ema: 0, slowFor: 0 };
  obj._runFor = 0;
  obj._perfStill = false;
  obj._still = false;
  obj._connected = true;
  obj._visible = true;
  obj._skyTarget = {};
  obj._raf = 0;
  obj._lastTs = 0;
  obj._renderer = {
    quality: rendererQuality || (quality === 'auto' ? autoQuality : quality),
    software,
    failed: false,
    lost: false,
    setQuality(q) { this.quality = q; }
  };
  obj._layout = () => {};
  obj._requestStill = () => {};
  return obj;
}

test('explicit quality lite is accepted and the lite preset caps DPR at 1', () => {
  const { Background, QUALITY } = setup();
  const obj = backgroundObject(Background, 'lite');
  assert.equal(Background.prototype._qualityName.call(obj), 'lite');
  assert.equal(QUALITY.lite.dpr, 1);
  assert.equal(QUALITY.medium.dpr, undefined);
});

test('lite and low keep a 480x300-class sky while rendering precipitation at output resolution', () => {
  const { SkyRenderer, QUALITY, resolveSizes } = setup({ dpr: 2 });
  const plain = value => ({ ...value });
  const lite = plain(resolveSizes(QUALITY.lite, 1920, 1200, 2));
  assert.deepEqual(lite, { skyW: 480, skyH: 300, outW: 1131, outH: 707, split: true, px: 1 / 707 });
  const low = plain(resolveSizes(QUALITY.low, 1920, 1200, 2));
  assert.deepEqual(low, { skyW: 1306, skyH: 816, outW: 1131, outH: 707, split: true, px: 1 / 707 });
  const liteDpr1 = plain(resolveSizes(QUALITY.lite, 1280, 800, 1));
  assert.deepEqual(liteDpr1, { skyW: 320, skyH: 200, outW: 1131, outH: 707, split: true, px: 1 / 707 });
  const medium = plain(resolveSizes(QUALITY.medium, 1920, 1200, 2));
  assert.deepEqual(medium, { skyW: 1920, skyH: 1200, outW: 1920, outH: 1200, split: false, px: 1 / 1200 });

  function resize(quality) {
    const r = Object.create(SkyRenderer.prototype);
    r.failed = false;
    r.quality = quality;
    r.canvas = { width: 0, height: 0 };
    r.cssW = 0;
    r.cssH = 0;
    r.px = 0;
    r.split = quality === 'lite' || quality === 'low';
    r._sizeSky = () => true;
    r._splitUnsupported = false;
    SkyRenderer.prototype.resize.call(r, 1920, 1200);
    return { width: r.canvas.width, height: r.canvas.height, px: r.px, split: r.split };
  }
  assert.deepEqual(resize('lite'), { width: 1131, height: 707, px: 1 / 707, split: true });
  assert.deepEqual(resize('medium'), { width: 1920, height: 1200, px: 1 / 1200, split: false });
});

test('the precipitation composite shader and uniforms are present', () => {
  const shader = readShaderSource();
  assert.match(shader, /#ifndef SKY_ONLY/);
  assert.match(shader, /#ifdef COMPOSITE/);
  assert.match(shader, /uniform sampler2D uSky/);
  assert.match(shader, /uniform float uPx/);
  assert.match(shader, /const SKY_BLUR_FRAG/);
  assert.match(shader, /uniform vec2 uDir/);
});

test('foreground ground sway is relative so dark ground has no bright vertical bands', () => {
  const shader = readShaderSource();
  assert.match(shader, /g \*= 1\.0 \+ 0\.12 \* \(swayG - 0\.25\)/);
  assert.match(shader, /g \*= 1\.0 \+ 0\.12 \* \(swayG - 0\.5\)/);
  assert.doesNotMatch(shader, /g \+= vec3\(0\.02, 0\.03, 0\.01\)/);
  assert.doesNotMatch(shader, /g \+= vec3\(0\.03, 0\.03, 0\.01\)/);
});

test('auto chooses lite on a touch tablet and keeps desktop selection unchanged', () => {
  const tablet = setup({ coarse: true, userAgent: 'Mozilla/5.0 (Linux; Android 12; Lenovo TB125FU) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36' });
  const mobile = backgroundObject(tablet.Background, 'auto');
  mobile._guessQuality({ software: false });
  assert.equal(mobile._autoQuality, 'lite');

  const uaTablet = setup({ coarse: false, userAgent: 'Mozilla/5.0 (Linux; Android 12; Lenovo TB125FU) AppleWebKit/537.36 Chrome/120 Safari/537.36' });
  const byUa = backgroundObject(uaTablet.Background, 'auto');
  byUa._guessQuality({ software: false });
  assert.equal(byUa._autoQuality, 'lite');

  const desktop = setup({ coarse: false, cores: 8, memory: 8 });
  const desk = backgroundObject(desktop.Background, 'auto');
  desk._guessQuality({ software: false });
  assert.equal(desk._autoQuality, 'medium');

  const constrained = setup({ coarse: false, cores: 4, memory: 8 });
  const low = backgroundObject(constrained.Background, 'auto');
  low._guessQuality({ software: false });
  assert.equal(low._autoQuality, 'low');
});

test('auto on a software renderer still goes to a still frame on tablets', () => {
  const { Background } = setup({ coarse: true });
  const obj = backgroundObject(Background, 'auto');
  obj._guessQuality({ software: true });
  assert.equal(obj._autoQuality, 'lite');
  assert.equal(obj._still, true);
});

test('precipitation intensity levels cap weather-driven amounts and shader layers', () => {
  const { Background } = setup();
  const cases = {
    auto: { cap: null, layers: 3 },
    off: { cap: 0, layers: 0 },
    light: { cap: 0.35, layers: 1 },
    medium: { cap: 0.65, layers: 2 },
    heavy: { cap: 1, layers: 3 },
  };
  for (const [level, expected] of Object.entries(cases)) {
    const obj = backgroundObject(Background, 'auto');
    obj._config = { rain_intensity: level };
    assert.equal(Background.prototype._precipLayers.call(obj, 'rain'), expected.layers);
    const target = Background.prototype._capPrecipitation.call(obj, { rain: 1, snow: 0.6, hail: 0.85 });
    assert.equal(target.rain, expected.cap === null ? 1 : expected.cap);
    assert.equal(target.snow, 0.6);
    assert.equal(target.hail, 0.85);
  }

  const obj = backgroundObject(Background, 'auto');
  obj._config = { snow_intensity: 'light', hail_intensity: 'off' };
  const target = Background.prototype._capPrecipitation.call(obj, { rain: 1, snow: 0.75, hail: 0.85 });
  assert.equal(target.rain, 1);
  assert.equal(target.snow, 0.35);
  assert.equal(target.hail, 0);
  assert.equal(Background.prototype._precipLayers.call(obj, 'snow'), 1);
  assert.equal(Background.prototype._precipLayers.call(obj, 'hail'), 0);
});

test('precipitation layer counts are uploaded as shader uniforms', () => {
  const { SkyRenderer } = setup();
  const calls = {};
  const gl = {
    uniform1f(name, value) { calls[name] = value; },
    uniform2f() {},
    uniform3f() {},
  };
  const renderer = Object.create(SkyRenderer.prototype);
  renderer.gl = gl;
  const u = { uPx: 'uPx', uRainLayers: 'uRainLayers', uSnowLayers: 'uSnowLayers', uHailLayers: 'uHailLayers' };
  const s = {};
  const v = { time: 0, wind: [0, 0], flash: 0, flashAz: 0, bolt: 0, boltSeed: 0, hfov: 2, hMin: -0.5, hMax: 0.6, front: 0, par: [0, 0], scenery: 1 };
  SkyRenderer.prototype._uniforms.call(renderer, u, s, v, 320, 200);
  assert.equal(calls.uPx, 1 / 200);
  assert.equal(calls.uRainLayers, 3);
  assert.equal(calls.uSnowLayers, 3);
  assert.equal(calls.uHailLayers, 2);
  SkyRenderer.prototype._uniforms.call(renderer, u, s, { ...v, rainLayers: 1, snowLayers: 2, hailLayers: 0 }, 320, 200);
  assert.equal(calls.uRainLayers, 1);
  assert.equal(calls.uSnowLayers, 2);
  assert.equal(calls.uHailLayers, 0);
});

test('meteor effect uploads the same uniform name the shader declares', () => {
  const { SkyRenderer } = setup();
  const calls = {};
  const gl = {
    uniform1f(name, value) { calls[name] = value; },
    uniform2f() {},
    uniform3f() {},
  };
  const renderer = Object.create(SkyRenderer.prototype);
  renderer.gl = gl;
  const u = { uMeteors: 'uMeteors' };
  const s = { meteors: 0.7 };
  const v = { time: 0, wind: [0, 0], flash: 0, flashAz: 0, bolt: 0, boltSeed: 0, hfov: 2, hMin: -0.5, hMax: 0.6, front: 0, par: [0, 0], scenery: 1 };
  SkyRenderer.prototype._uniforms.call(renderer, u, s, v, 320, 200);
  assert.equal(calls.uMeteors, 0.7);
  const shader = readShaderSource();
  assert.match(shader, /uniform float uMeteors;/);
  assert.doesNotMatch(shader, /uniform float uMeteor;/);
});

test('max_fps caps the quality preset frame rate and ignores invalid values', () => {
  const { Background } = setup();
  const obj = backgroundObject(Background, 'auto');
  obj._renderer = { quality: 'medium' };
  obj._config = {};
  assert.equal(Background.prototype._maxFps.call(obj), 30);
  obj._config = { max_fps: 10 };
  assert.equal(Background.prototype._maxFps.call(obj), 10);
  obj._config = { max_fps: 120 };
  assert.equal(Background.prototype._maxFps.call(obj), 30);
  obj._config = { max_fps: 0 };
  assert.equal(Background.prototype._maxFps.call(obj), 30);
  obj._renderer = { quality: 'lite' };
  obj._config = { max_fps: 8 };
  assert.equal(Background.prototype._maxFps.call(obj), 8);
});

test('tablet auto ignores startup jank during the performance warm-up', () => {
  const { Background, PERF_WARMUP_MS, timers } = setup({ coarse: true, fakeTimers: true });
  const obj = perfObject(Background, 'auto', { autoQuality: 'lite' });
  const minDt = 1000 / 15;
  for (let elapsed = 0; elapsed < 4000; elapsed += 200) obj._watchPerf(200, minDt);
  assert.equal(obj._still, false);
  assert.equal(obj._perfStill, false);
  assert.equal(obj._renderer.quality, 'lite');
  for (let elapsed = 0; elapsed < PERF_WARMUP_MS + 5000; elapsed += 100) obj._watchPerf(100, minDt);
  assert.equal(obj._still, false);
  assert.equal(obj._renderer.quality, 'lite');
  assert.equal(timers.pending().length, 0);
});

test('tablet auto recovers from a watchdog still fallback and keeps lite animation', () => {
  const { Background, PERF_WARMUP_MS, PERF_RETRY_MS, timers } = setup({ coarse: true, fakeTimers: true });
  const obj = perfObject(Background, 'auto', { autoQuality: 'lite' });
  const minDt = 1000 / 15;
  obj._runFor = PERF_WARMUP_MS;
  for (let elapsed = 0; elapsed < 3200; elapsed += 200) obj._watchPerf(200, minDt);
  assert.equal(obj._still, true);
  assert.equal(obj._perfStill, true);
  assert.equal(obj._renderer.quality, 'lite');
  assert.equal(timers.pending().length, 1);
  timers.advance(PERF_RETRY_MS);
  assert.equal(obj._perfStill, false);
  assert.equal(obj._still, false);
  assert.equal(obj._runFor, 0);
  assert.equal(obj._raf, 1);
  assert.equal(obj._renderer.quality, 'lite');
  assert.equal(timers.pending().length, 0);
  for (let elapsed = 0; elapsed < PERF_WARMUP_MS + 5000; elapsed += 100) obj._watchPerf(100, minDt);
  assert.equal(obj._still, false);
  assert.equal(obj._perfStill, false);
});

test('desktop auto still downgrades medium -> low -> lite before a recoverable still fallback', () => {
  const { Background, PERF_WARMUP_MS, timers } = setup({ fakeTimers: true });
  const obj = perfObject(Background, 'auto', { autoQuality: 'medium' });
  const minDt = 1000 / 30;
  obj._runFor = PERF_WARMUP_MS;
  const slowBurst = () => {
    for (let elapsed = 0; elapsed < 3200; elapsed += 200) obj._watchPerf(200, minDt);
  };
  slowBurst();
  assert.equal(obj._autoQuality, 'low');
  assert.equal(obj._renderer.quality, 'low');
  assert.equal(obj._still, false);
  slowBurst();
  assert.equal(obj._autoQuality, 'lite');
  assert.equal(obj._renderer.quality, 'lite');
  assert.equal(obj._still, false);
  slowBurst();
  assert.equal(obj._still, true);
  assert.equal(obj._perfStill, true);
  assert.equal(timers.pending().length, 1);
});

test('explicit quality and cinema keep their non-auto watchdog behavior', () => {
  const { Background, PERF_WARMUP_MS, timers } = setup({ fakeTimers: true });
  for (const quality of ['lite', 'low', 'medium', 'high']) {
    const obj = perfObject(Background, quality, { rendererQuality: quality });
    obj._runFor = PERF_WARMUP_MS;
    for (let elapsed = 0; elapsed < 4000; elapsed += 200) obj._watchPerf(200, 1000 / 15);
    assert.equal(obj._renderer.quality, quality);
    assert.equal(obj._still, false);
    assert.equal(obj._perfStill, false);
    assert.equal(timers.pending().length, 0);
  }
  const cinema = perfObject(Background, 'cinema', { rendererQuality: 'cinema' });
  cinema._runFor = PERF_WARMUP_MS;
  for (let elapsed = 0; elapsed < 3200; elapsed += 200) cinema._watchPerf(200, 1000 / 30);
  assert.equal(cinema._cinemaOff, true);
  assert.equal(cinema._renderer.quality, 'high');
  assert.equal(cinema._still, false);
  assert.equal(cinema._perfStill, false);
  assert.equal(timers.pending().length, 0);
});

test('software renderers keep the permanent still fallback without retrying', () => {
  const { Background, PERF_RETRY_MS, timers } = setup({ coarse: true, fakeTimers: true });
  const obj = perfObject(Background, 'auto', { autoQuality: 'lite', software: true });
  obj._guessQuality(obj._renderer);
  assert.equal(obj._autoQuality, 'lite');
  assert.equal(obj._still, true);
  assert.equal(obj._perfStill, true);
  assert.equal(timers.pending().length, 0);
  timers.advance(PERF_RETRY_MS * 2);
  assert.equal(obj._still, true);
  assert.equal(obj._perfStill, true);
  assert.equal(obj._raf, 0);
});

test('a pending perf recovery does not override disabled animations', () => {
  const { Background, PERF_WARMUP_MS, PERF_RETRY_MS, timers } = setup({ coarse: true, fakeTimers: true });
  const obj = perfObject(Background, 'auto', { autoQuality: 'lite' });
  obj._runFor = PERF_WARMUP_MS;
  for (let elapsed = 0; elapsed < 3200; elapsed += 200) obj._watchPerf(200, 1000 / 15);
  assert.equal(obj._still, true);
  obj._config.animations = false;
  timers.advance(PERF_RETRY_MS);
  assert.equal(obj._perfStill, false);
  assert.equal(obj._still, true);
  assert.equal(obj._raf, 0);
});

test('perf recovery waits while the page is hidden and starts when visible', () => {
  const { Background, PERF_WARMUP_MS, PERF_RETRY_MS, ctx, timers } = setup({ coarse: true, fakeTimers: true });
  const obj = perfObject(Background, 'auto', { autoQuality: 'lite' });
  obj._runFor = PERF_WARMUP_MS;
  for (let elapsed = 0; elapsed < 3200; elapsed += 200) obj._watchPerf(200, 1000 / 15);
  assert.equal(obj._still, true);
  ctx.document.hidden = true;
  timers.advance(PERF_RETRY_MS);
  assert.equal(obj._perfStill, false);
  assert.equal(obj._still, false);
  assert.equal(obj._raf, 0);
  ctx.document.hidden = false;
  obj._startLoop();
  assert.equal(obj._raf, 1);
  assert.equal(obj._runFor, 0);
});
