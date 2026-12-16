const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const root = path.join(__dirname, '..');
const cieloDir = path.join(root, 'vendor', 'cielo', 'src');
const cieloSource = fs.readdirSync(cieloDir)
  .filter(name => name.endsWith('.js'))
  .sort()
  .map(name => {
    const source = fs.readFileSync(path.join(cieloDir, name), 'utf8');
    // Expose the internal quality table and renderer class to the test without
    // adding any production hook.
    return name === '60-renderer.js'
      ? source + '\nglobalThis.__cieloTest = { QUALITY, SkyRenderer };\n'
      : source;
  })
  .join('\n')
  .replaceAll('__VERSION__', '0.1.4-bg');
const backgroundSource = fs.readFileSync(path.join(root, 'vendor', 'cielo', 'background.js'), 'utf8');

function setup({ coarse = false, userAgent = 'Mozilla/5.0 (X11; Linux x86_64)', cores = 8, memory = 8, dpr = 2 } = {}) {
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
  const ctx = vm.createContext({
    window, navigator, HTMLElement,
    customElements: window.customElements,
    console: { log() {}, warn() {}, error() {} },
    setTimeout, clearTimeout, requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    document: { createElement() { return {}; } }
  });
  vm.runInContext('(function () {\n' + cieloSource + '\n' + backgroundSource + '\n})();', ctx);
  return {
    ctx,
    Background: defined.get('cielo-sky-background'),
    QUALITY: ctx.__cieloTest.QUALITY,
    SkyRenderer: ctx.__cieloTest.SkyRenderer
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

test('explicit quality lite is accepted and the lite preset caps DPR at 1', () => {
  const { Background, QUALITY } = setup();
  const obj = backgroundObject(Background, 'lite');
  assert.equal(Background.prototype._qualityName.call(obj), 'lite');
  assert.equal(QUALITY.lite.dpr, 1);
  assert.equal(QUALITY.medium.dpr, undefined);
});

test('lite renders 480x300 on a 1920x1200 HiDPI screen and medium stays 1920x1200', () => {
  const { SkyRenderer } = setup({ dpr: 2 });
  function resize(quality) {
    const r = Object.create(SkyRenderer.prototype);
    r.failed = false;
    r.quality = quality;
    r.canvas = { width: 0, height: 0 };
    r.cssW = 0;
    r.cssH = 0;
    SkyRenderer.prototype.resize.call(r, 1920, 1200);
    return r.canvas;
  }
  assert.deepEqual(resize('lite'), { width: 480, height: 300 });
  assert.deepEqual(resize('medium'), { width: 1920, height: 1200 });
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
