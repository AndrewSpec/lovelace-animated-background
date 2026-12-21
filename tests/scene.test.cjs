const { test, before } = require('node:test');
const assert = require('node:assert/strict');

let resolveScene;
before(async () => { ({ resolveScene } = await import('../src/scene.mjs')); });

const stamp = '2026-03-01T22:00:00Z';
const hass = {
  user: { name: 'Ada', id: '42' },
  states: {
    'weather.home': { state: 'cloudy', last_updated: stamp },
    'sensor.home': { state: 'rainy' },
  },
};
const source = { entity: 'weather.home', state_url: { cloudy: '/clouds.mp4' }, default_url: '/default.jpg' };
const views = [{ path: 'home' }, { path: 'office' }, { animated_background: 'sleep' }, { animated_background: 'none' }];
const dashboard = {
  ...source, opacity: 0.6, transparent_panel: true, background: 'center', renderer: 'media',
  video_cache: { enabled: true, max_entries: 32 },
  views: [
    { path: 'office', config: { default_url: '/desk.jpg', opacity: 0 } },
    { path: '2', config: { default_url: '/wrong.jpg' } },
  ],
  groups: [{ name: 'sleep', config: { default_url: '/night.webm' } }],
};

function scene(root, pathname = '/dashboard/', overrides = {}) {
  return resolveScene({
    lovelace: { config: { animated_background: root, views } }, hass, pathname,
    userAgent: 'Mozilla Tablet/1', now: new Date('2026-03-01T23:59:59Z'), ...overrides,
  });
}

test('dashboard, named path, zero-based index, group precedence and none', () => {
  for (const [path, url] of [
    ['/dashboard', '/clouds.mp4'], ['/dashboard/home', '/clouds.mp4'],
    ['/dashboard/office/', '/desk.jpg'], ['/dashboard/1', '/desk.jpg'],
    ['/dashboard/2', '/night.webm'], ['/dashboard/3', undefined],
  ]) assert.equal(scene(dashboard, path)?.url, url, path);
  const lovelace = { config: { animated_background: dashboard, views }, current_view: 1 };
  assert.equal(scene(dashboard, '/dashboard', { lovelace }).url, '/desk.jpg');
  assert.equal(scene(dashboard, '/dashboard/2', { lovelace }).url, '/night.webm');
  assert.equal(scene({ views: [{ path: 'home', config: { default_url: 'first.jpg' } }] }).url, 'first.jpg');
});

test('local sources do not inherit entity, state_url or default_url; presentation is inherited', () => {
  assert.deepEqual(scene(dashboard, '/dashboard/office'), {
    kind: 'image', url: '/desk.jpg', stamp: undefined,
    config: { default_url: '/desk.jpg', opacity: 0, transparent_panel: true, background: 'center',
      renderer: 'media', video_cache: dashboard.video_cache },
  });
  assert.equal(scene({ ...source, views: [{ path: 'home', config: { entity: 'sensor.home' } }] }), null);
  assert.equal(scene(dashboard).stamp, stamp);
});

test('numeric override on named view merges nested cache settings without changing root', () => {
  const config = { default_url: 'office.jpg', video_cache: { enabled: false, refresh_hours: 5 } };
  const root = { ...dashboard, views: [{ path: 1, config }] };
  for (const route of ['/dashboard/office', '/dashboard/1']) {
    const result = scene(root, route);
    assert.equal(result.url, 'office.jpg');
    assert.deepEqual(result.config.video_cache, { enabled: false, max_entries: 32, refresh_hours: 5 });
  }
  assert.deepEqual(root.video_cache, { enabled: true, max_entries: 32 });
});

test('malformed lists and entries do not throw', () => {
  const root = { ...source, groups: {}, views: false, included_users: 'Ada', excluded_devices: {} };
  assert.equal(scene(root, '/dashboard/2').url, '/clouds.mp4');
  const mixed = { ...root, groups: [null], views: [null, 2], included_devices: [null, {}, 'Tablet'] };
  assert.equal(scene(mixed, '/dashboard/2').url, '/clouds.mp4');
  const lovelace = { config: { animated_background: mixed, views: {} } };
  assert.equal(scene(mixed, '/dashboard', { lovelace }).url, '/clouds.mp4');
  assert.equal(scene({ ...source, views: [{ path: 'home', config: [] }] }), null);
});

test('disabled, absent and empty sources', () => {
  assert.equal(resolveScene({}), null);
  for (const root of [undefined, {}, { default_url: [] }, { default_url: 'none' },
    { ...dashboard, enabled: false }, { ...source, state_url: { cloudy: 'none' } },
    { ...source, views: [{ path: 'home', config: { ...source, enabled: false } }] },
  ]) assert.equal(scene(root), null);
});

test('fallback and media classification preserve the complete URL', () => {
  for (const [url, kind] of [['a.MP4?token=abc#t=1', 'video'], ['b.WeBm#t=1', 'video'],
    ['a.png?ref=.mp4', 'image'], ['a.mp4.png', 'image']]) {
    const result = scene({ ...source, entity: 'sensor.home', default_url: url });
    assert.equal(result.kind, kind);
    assert.equal(result.url, url);
  }
  assert.equal(scene(source, '/', { hass: {} }).url, '/default.jpg');
  assert.equal(scene({ ...source, state_url: { cloudy: [] } }).url, '/default.jpg');
});

test('name and case-insensitive device substring filters, including local replacement', () => {
  for (const [filters, visible] of [
    [{ included_users: [], excluded_users: [] }, false], [{ included_devices: [] }, false],
    [{ included_users: ['aDA'], included_devices: ['tAbLe'] }, true],
    [{ excluded_users: ['ADA'] }, false], [{ included_users: ['ad'] }, false],
    [{ included_users: ['42'] }, false], [{ excluded_users: ['Ada'] }, false],
    [{ excluded_devices: ['TABLET'] }, false], [{ included_devices: ['Phone'] }, false],
  ]) assert.equal(Boolean(scene({ ...source, ...filters })), visible);
  const root = { ...source, excluded_users: ['Ada'], included_devices: ['TV'], views: [
    { path: 'home', config: { ...source, included_users: ['Ada'], excluded_devices: ['Phone'] } },
    { path: 'office', config: { ...source, included_users: ['Ada'] } },
  ] };
  assert.equal(scene(root).url, '/clouds.mp4');
  assert.equal(scene(root, '/dashboard/office'), null);
});

test('daily selection uses unsigned rolling hash and UTC date, not browser midnight', () => {
  const urls = Array.from({ length: 7 }, (_, i) => `${i}.jpg`);
  const root = { ...source, state_url: { cloudy: urls } };
  assert.equal(scene(root).url, '3.jpg');
  assert.equal(scene(root, '/', { now: new Date('2026-03-02T00:01:00+01:00') }).url, '3.jpg');
  assert.equal(scene(root, '/', { now: new Date('2026-03-02T00:00:00Z') }).url, '4.jpg');
  assert.equal(scene({ default_url: urls }).url, '6.jpg');
  assert.equal(scene({ entity: 'weather.home', default_url: urls }).url, '6.jpg');
  assert.equal(scene({ ...root, state_url: { cloudy: [] }, default_url: urls }).url, '6.jpg');
});

test('Cielo requires an existing weather entity and passes renderer options and stamp', () => {
  const config = { renderer: 'cielo', entity: 'weather.home', scenery: 'mountains' };
  assert.deepEqual(scene(config), { kind: 'cielo', url: null, stamp, config });
  assert.deepEqual(scene({ ...config, renderer: 'CiELO' }), scene(config));
  for (const entity of ['sensor.home', 'weather.missing', undefined]) {
    assert.equal(scene({ ...config, entity }), null);
  }
});

test('downloaded CDN videos are swapped for local copies', () => {
  const id = 'ypy8bw9fgw1zv2b4htp2';
  const cdn = `https://cdn.flixel.com/flixel/${id}.hd.mp4`;
  const localVideos = { has: value => value === id };
  const root = { ...source, state_url: { cloudy: cdn }, default_url: cdn };
  const before = JSON.parse(JSON.stringify(root));

  const resolved = scene(root, '/', { localVideos });
  assert.equal(resolved.kind, 'video');
  assert.equal(resolved.url, `/local/animated-background/${id}.hd.mp4`);
  assert.equal(resolved.config.state_url.cloudy, cdn);
  assert.deepEqual(root, before);

  // Without the id in the manifest the CDN URL stays in place.
  assert.equal(scene(root, '/', { localVideos: { has: () => false } }).url, cdn);
  assert.equal(scene(root, '/', { localVideos: null }).url, cdn);
  // Plain HTTP CDN URLs are localized too; other shapes are left untouched.
  const httpUrl = `http://cdn.flixel.com/flixel/${id}.hd.mp4`;
  assert.equal(
    scene({ ...source, state_url: { cloudy: httpUrl }, default_url: httpUrl }, '/', { localVideos }).url,
    `/local/animated-background/${id}.hd.mp4`,
  );
  // Only exact Flixel HD URLs for a downloaded id are rewritten.
  for (const url of [
    `https://cdn.flixel.com/flixel/${id}.hd.mp4?x=1`,
    `https://example.com/flixel/${id}.hd.mp4`,
    `https://cdn.flixel.com/flixel/${id.toUpperCase()}.hd.mp4`,
    `/local/animated-background/${id}.hd.mp4`,
    'https://cdn.flixel.com/flixel/other.lh.mp4',
  ]) {
    assert.equal(scene({ ...source, state_url: { cloudy: url }, default_url: url }, '/', { localVideos }).url, url);
  }
});

test('local rewrite runs after daily selection and works for defaults and lists', () => {
  const id = 'ypy8bw9fgw1zv2b4htp2';
  const cdn = `https://cdn.flixel.com/flixel/${id}.hd.mp4`;
  const remote = 'https://example.com/remote.mp4';
  const localVideos = { has: value => value === id };
  const seed = 'cloudy|2026-03-01';
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (31 * hash + seed.charCodeAt(i)) >>> 0;
  const urls = [cdn, remote];
  const chosen = urls[hash % urls.length];
  const root = { ...source, state_url: { cloudy: urls } };
  const resolved = scene(root, '/', { localVideos });
  assert.equal(resolved.url, chosen === cdn ? `/local/animated-background/${id}.hd.mp4` : chosen);

  // default_url is localized when a weather entity has no state mapping for its state.
  const fallback = scene({ ...source, entity: 'weather.other', default_url: cdn }, '/', { localVideos });
  assert.equal(fallback.url, `/local/animated-background/${id}.hd.mp4`);
  assert.equal(fallback.kind, 'video');
});

test('device profiles override presentation settings and keep Default URLs', () => {
  const root = {
    ...source,
    renderer: 'cielo',
    entity: 'weather.home',
    quality: 'cinema',
    opacity: 0.2,
    transparent_panel: true,
    video_cache: { enabled: true, max_entries: 32 },
    device_profiles: [
      {
        name: 'Tablet',
        match: 'iPad',
        settings: {
          enabled: true,
          renderer: 'cielo',
          entity: 'weather.home',
          quality: 'lite',
          opacity: 0.9,
          transparent_panel: false,
          max_fps: 24,
          video_cache: { enabled: false, max_entries: 8 },
          default_url: '/profile-should-not-win.jpg',
          state_url: { cloudy: '/profile-should-not-win.mp4' },
        },
      },
      {
        name: 'Galaxy',
        match: 'SM-S928B',
        settings: { renderer: 'video', entity: 'weather.home', opacity: 0.5 },
      },
    ],
  };

  const tablet = scene(root, '/dashboard/', { userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0)' });
  assert.equal(tablet.kind, 'cielo');
  assert.equal(tablet.config.renderer, 'cielo');
  assert.equal(tablet.config.quality, 'lite');
  assert.equal(tablet.config.opacity, 0.9);
  assert.equal(tablet.config.transparent_panel, false);
  assert.equal(tablet.config.max_fps, 24);
  assert.deepEqual(tablet.config.video_cache, { enabled: false, max_entries: 8 });
  assert.equal(tablet.config.default_url, '/default.jpg');
  assert.deepEqual(tablet.config.state_url, source.state_url);
  assert.equal(tablet.config.device_profiles, undefined);

  const galaxy = scene(root, '/dashboard/', { userAgent: 'Mozilla/5.0 (SM-S928B)' });
  assert.equal(galaxy.kind, 'video');
  assert.equal(galaxy.url, '/clouds.mp4');
  assert.equal(galaxy.config.renderer, 'video');
  assert.equal(galaxy.config.quality, undefined, 'missing profile keys use app defaults, not Default settings');
  assert.equal(galaxy.config.transparent_panel, undefined);
  assert.equal(galaxy.config.max_fps, undefined);

  const unmatched = scene(root, '/dashboard/', { userAgent: 'Mozilla/5.0 (Pixel)' });
  assert.equal(unmatched.kind, 'cielo');
  assert.equal(unmatched.config.quality, 'cinema');
  assert.equal(unmatched.config.opacity, 0.2);
});

test('device profiles use the longest case-insensitive match and can override a disabled Default', () => {
  const root = {
    ...source,
    enabled: false,
    device_profiles: [
      { name: 'Tablet', match: 'ipad', settings: { enabled: true } },
      { name: 'Tablet Pro', match: 'iPad Pro', settings: { enabled: false } },
      { name: 'Invalid', match: '', settings: { enabled: true } },
    ],
  };
  assert.equal(scene(root, '/dashboard/', { userAgent: 'IPAD' }).config.enabled, true);
  assert.equal(scene(root, '/dashboard/', { userAgent: 'iPad Pro' }), null);
  assert.equal(scene(root, '/dashboard/', { userAgent: 'Desktop' }), null);
  assert.equal(scene({ ...source, enabled: false }, '/dashboard/'), null);
});

test('device profiles match Browser Mod entities and HA groups before User-Agent', () => {
  const groupHass = {
    ...hass,
    states: {
      ...hass.states,
      'group.tablets': { attributes: { entity_id: ['binary_sensor.other', 'sensor.tablet_browser_useragent'] } },
      'group.all_tablets': { attributes: { entity_id: 'group.tablets' } },
    },
  };
  const root = {
    ...source,
    quality: 'high',
    device_profiles: [
      { name: 'Tablet', device: 'binary_sensor.tablet_browser', settings: { quality: 'lite' } },
      { name: 'Tablets', device: 'group.all_tablets', settings: { quality: 'low' } },
      { name: 'Legacy', match: 'Tablet', settings: { quality: 'medium' } },
    ],
  };
  const direct = scene(root, '/dashboard/', {
    hass: groupHass,
    userAgent: 'Mozilla Tablet/1',
    browserEntities: {
      activity: { entity_id: 'binary_sensor.tablet_browser', enabled: true },
      userAgent: { entity_id: 'sensor.tablet_browser_useragent', enabled: true },
    },
  });
  assert.equal(direct.config.quality, 'lite', 'direct entity target beats group and UA matches');

  const nestedGroup = scene(root, '/dashboard/', {
    hass: groupHass,
    userAgent: 'Mozilla Tablet/1',
    browserEntities: ['sensor.tablet_browser_useragent'],
  });
  assert.equal(nestedGroup.config.quality, 'low', 'nested group membership beats a UA match');

  const legacy = scene(root, '/dashboard/', { userAgent: 'Mozilla Tablet/1', browserEntities: [] });
  assert.equal(legacy.config.quality, 'medium');

  const none = scene(root, '/dashboard/', { userAgent: 'Mozilla Desktop/1', browserEntities: [] });
  assert.equal(none.config.quality, 'high');
});

test('device profile targets ignore malformed and include disabled Browser Mod entities', () => {
  const root = {
    ...source,
    opacity: 0.6,
    device_profiles: [
      { name: 'Invalid device', device: 42, settings: { opacity: 0.1 } },
      { name: 'Valid', device: 'binary_sensor.tablet_browser', settings: { opacity: 0.2 } },
    ],
  };
  for (const browserEntities of [null, undefined, 'binary_sensor.tablet_browser', [null, {}]]) {
    assert.equal(scene(root, '/dashboard/', { browserEntities }).config.opacity, 0.6);
  }
  assert.equal(scene(root, '/dashboard/', { browserEntities: [{ entity_id: 'binary_sensor.tablet_browser' }] }).config.opacity, 0.2);
  assert.equal(scene(root, '/dashboard/', { browserEntities: [{ entity_id: 'binary_sensor.tablet_browser', enabled: false }] }).config.opacity, 0.2);
});
