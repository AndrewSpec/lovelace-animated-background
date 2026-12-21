const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const root = path.join(__dirname, '..');
const cieloDir = path.join(root, 'vendor', 'cielo', 'src');

function loadSkyModel() {
  const exported = [
    '40-sky-model.js',
    '45-scenes.js',
  ];
  const source = fs.readdirSync(cieloDir)
    .filter(name => name.endsWith('.js'))
    .sort()
    .map(name => {
      const text = fs.readFileSync(path.join(cieloDir, name), 'utf8');
      if (name === '40-sky-model.js') {
        return text + '\nglobalThis.__cieloScenesTest = { buildSkyTarget, CONDITION_LOOK };\n';
      }
      if (name === '45-scenes.js') {
        return text + '\nglobalThis.__cieloScenesTest.scenes = { SCENES, SCENE_NAMES, SCENE_SURFACES, EFFECT_KEYS, EFFECT_DEFAULTS, EFFECT_LEVELS, seasonInfo, sceneState };\n';
      }
      return text;
    })
    .join('\n')
    .replaceAll('__VERSION__', '0.1.4-bg');
  assert.ok(exported.length);
  class HTMLElement {}
  const window = {
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: false }),
    customElements: {
      define() {},
      get() { return undefined; },
    },
  };
  const ctx = vm.createContext({
    window,
    navigator: { userAgent: 'test', hardwareConcurrency: 8, deviceMemory: 8 },
    HTMLElement,
    customElements: window.customElements,
    console: { log() {}, warn() {}, error() {} },
    setTimeout,
    clearTimeout,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    document: { hidden: false, createElement() { return {}; } },
  });
  vm.runInContext('(function () {\n' + source + '\n})();', ctx);
  return ctx.__cieloScenesTest;
}

const NOON = Date.UTC(2026, 5, 15, 12, 0, 0);
const MIDNIGHT = Date.UTC(2026, 0, 15, 0, 0, 0);

function base(overrides = {}) {
  return {
    t: NOON,
    lat: 50,
    lon: 0,
    hfov: 2,
    cond: 'sunny',
    cloud: 10,
    precip: 0,
    windMs: 1,
    bearing: 270,
    tempC: 18,
    ...overrides,
  };
}

test('scene registry exposes the legacy three scenes and eight new ones with valid layers', () => {
  const { scenes } = loadSkyModel();
  const names = Object.keys(scenes.SCENES);
  for (const name of ['mountains', 'hills', 'none', 'lake', 'coast', 'dunes', 'forest', 'city', 'arctic', 'canyon', 'savanna']) {
    assert.ok(names.includes(name), `missing scene ${name}`);
  }
  assert.deepEqual([...scenes.SCENE_NAMES].sort(), [...names].sort());
  for (const [name, scene] of Object.entries(scenes.SCENES)) {
    assert.ok(scene.surface in scenes.SCENE_SURFACES, `${name} surface`);
    assert.ok(scene.layers.length <= 4, `${name} layer count`);
    for (const layer of scene.layers) {
      assert.ok(['terrain', 'dune', 'mesa', 'conifer', 'city', 'acacia'].includes(layer.kind), `${name} kind`);
      assert.ok(Number.isFinite(layer.base) && Number.isFinite(layer.amp) && Number.isFinite(layer.freq), `${name} layer numbers`);
    }
  }
  assert.equal(scenes.SCENES.none.layers.length, 0);
});

test('season follows the date and flips between hemispheres', () => {
  const { scenes } = loadSkyModel();
  const july = Date.UTC(2026, 6, 15);
  const january = Date.UTC(2026, 0, 15);
  const october = Date.UTC(2026, 9, 15);
  assert.equal(scenes.seasonInfo(july, 50).name, 'summer');
  assert.equal(scenes.seasonInfo(july, -33).name, 'winter');
  assert.equal(scenes.seasonInfo(january, 50).name, 'winter');
  assert.equal(scenes.seasonInfo(january, -33).name, 'summer');
  assert.equal(scenes.seasonInfo(october, 50).name, 'autumn');
  assert.equal(scenes.seasonInfo(october, -33).name, 'spring');
});

test('automatic effects need matching weather and can be disabled', () => {
  const { buildSkyTarget } = loadSkyModel();
  const clearNight = buildSkyTarget(base({ t: MIDNIGHT, cond: 'clear-night', cloud: 2, tempC: 0 }));
  assert.ok(clearNight.aurora > 0, 'aurora on clear cold night');
  assert.ok(clearNight.meteors > 0, 'meteors on clear night');
  assert.equal(buildSkyTarget(base({ t: MIDNIGHT, cond: 'clear-night', cloud: 2, effects: { aurora: 'off', meteors: 'off' } })).aurora, 0);
  assert.equal(buildSkyTarget(base({ t: MIDNIGHT, cond: 'clear-night', cloud: 2, effects: { meteors: 'off' } })).meteors, 0);

  const rainDawn = buildSkyTarget(base({ t: Date.UTC(2026, 5, 15, 5, 0), cond: 'rainy', cloud: 40, precip: 2 }));
  assert.ok(rainDawn.rainbow > 0, 'rainbow with low sun and rain');
  assert.ok(rainDawn.puddles > 0, 'puddles with rain');
  assert.equal(buildSkyTarget(base({ cond: 'rainy', precip: 2, effects: { rainbow: 'off' } })).rainbow, 0);

  const heavyRain = buildSkyTarget(base({ cond: 'pouring', precip: 10 }));
  assert.ok(heavyRain.windowDrops > 0, 'window drops in heavy rain');
  assert.ok(heavyRain.puddles > 0);

  const fog = buildSkyTarget(base({ cond: 'fog', cloud: 60 }));
  assert.ok(fog.mist > 0, 'mist in fog');

  const windy = buildSkyTarget(base({ cond: 'windy', windMs: 12 }));
  assert.ok(windy.windEffects > 0, 'wind particles in strong wind');
  assert.ok(windy.cloudType <= 2);
});

test('effect levels cap automatic amount and "off" removes it', () => {
  const { buildSkyTarget } = loadSkyModel();
  const auto = buildSkyTarget(base({ cond: 'pouring', precip: 10 }));
  const light = buildSkyTarget(base({ cond: 'pouring', precip: 10, effects: { window_drops: 'light' } }));
  const off = buildSkyTarget(base({ cond: 'pouring', precip: 10, effects: { window_drops: 'off' } }));
  assert.ok(auto.windowDrops > 0.35, 'auto amount exceeds light cap');
  assert.ok(light.windowDrops > 0 && light.windowDrops <= 0.35);
  assert.equal(off.windowDrops, 0);
  assert.ok(buildSkyTarget(base({ cond: 'pouring', precip: 10, effects: { puddles: 'medium' } })).puddles <= 0.65);
});

test('season override sets the mode and always-on surfaces map to the right ids', () => {
  const { buildSkyTarget, scenes } = loadSkyModel();
  const winter = buildSkyTarget(base({ t: MIDNIGHT, effects: { season: 'winter' } }));
  assert.equal(winter.season, 1);
  assert.equal(winter.seasonMode, 4);
  const off = buildSkyTarget(base({ t: MIDNIGHT, effects: { season: 'off' } }));
  assert.equal(off.season, 0);
  assert.equal(scenes.sceneState('city').surface, 4);
  assert.equal(scenes.sceneState('lake').surface, 6);
  assert.equal(scenes.sceneState('none').layerCount, 0);
  assert.equal(scenes.sceneState('mountains').layerCount, scenes.SCENES.mountains.layers.length);
  assert.equal(scenes.sceneState('city').layerCount, scenes.SCENES.city.layers.length);
});
