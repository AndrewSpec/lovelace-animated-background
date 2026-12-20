const { test, before, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { setImmediate: tick } = require('node:timers/promises');

let createPreview;
before(async () => { ({ createPreview } = await import('../src/preview.mjs')); });
const key = 'animated-background-startup-v1:/dashboard/home';
const scene = { url: '/a.mp4', kind: 'video', config: { video_cache: { enabled: true } } };
const video = { videoWidth: 3840, videoHeight: 2160, currentTime: 0 };
// Marker fixtures test JPEG framing, not decoding.
const bytes = size => Buffer.concat([Buffer.from([255, 216, 255]), Buffer.alloc(size), Buffer.from([255, 217])]);
const blob = (size = 10) => new Blob([bytes(size)], { type: 'image/jpeg' });
const entry = (url = scene.url, size = 10) => ({ url, data: 'data:image/jpeg;base64,' + bytes(size).toString('base64'), quality: 2, width: 1920, height: 1080 });
let storage, store, container, errors, draws, qualities, saved;
function start() { return createPreview(container, scene, store, (...args) => errors.push(args)); }
beforeEach(() => {
  storage = new Map();
  global.window = { location: { pathname: '/dashboard/home' }, localStorage: {
    getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v)
  } };
  errors = []; draws = []; qualities = []; saved = [];
  store = { poster: async () => null, savePoster: async image => saved.push(image) };
  container = { style: { backgroundImage: '' } };
  global.document = { createElement(name) {
    assert.equal(name, 'canvas');
    return {
      getContext: () => ({ drawImage: (...args) => draws.push(args) }),
      toBlob(fn, type, q) { assert.equal(type, 'image/jpeg'); qualities.push(q); fn(blob()); }
    };
  } };
});
afterEach(() => { delete global.window; delete global.document; });

test('images and disabled videos have no side effects', async () => {
  let calls = 0;
  store.poster = () => { calls++; };
  for (const item of [{ ...scene, kind: 'image' }, { ...scene, config: { video_cache: { enabled: false } } }]) {
    const p = createPreview(container, item, store);
    await p.capture(video); p.reveal(); p.dispose();
  }
  assert.equal(calls + storage.size + draws.length, 0);
});

test('exact local hit paints synchronously, with no cache read; reveal restores prior background', () => {
  let calls = 0;
  store.poster = () => { calls++; };
  storage.set(key, JSON.stringify([entry('/other', 20), entry()]));
  storage.set(key + ':selected', '/other');
  container.style.backgroundImage = 'url(old)';
  const p = start();
  assert.equal(container.style.backgroundImage, `url("${entry().data}")`);
  assert.equal(storage.get(key + ':selected'), scene.url);
  assert.equal(calls, 0);
  p.reveal(); p.dispose();
  assert.equal(container.style.backgroundImage, 'url(old)');
});

test('enabled by default; fresh capture replaces stale content at the same URL', async () => {
  const stale = entry(scene.url, 20);
  storage.set(key, JSON.stringify([stale]));
  const p = createPreview(container, { ...scene, config: {} }, store);
  assert.equal(container.style.backgroundImage, `url("${stale.data}")`);
  await p.capture(video);
  assert.deepEqual(JSON.parse(storage.get(key)), [entry()]);
  assert.equal(saved.length, 1);
  p.dispose();
});

test('invalid local entries miss; valid scoped poster displays and is revoked once', async t => {
  const revoke = t.mock.method(URL, 'revokeObjectURL');
  storage.set(key, JSON.stringify([entry('/other'), { ...entry(), quality: 1 }, { ...entry(), height: 0 },
    { ...entry(), data: 'data:image/jpeg;base64,xxxx' }, entry(scene.url, 760000)]));
  store.poster = async () => blob();
  const p = start();
  assert.equal(container.style.backgroundImage, '');
  await tick();
  assert.match(container.style.backgroundImage, /^url\("blob:/);
  p.dispose(); p.dispose();
  assert.equal(revoke.mock.callCount(), 1);
  assert.equal(container.style.backgroundImage, '');
});

test('neither a late poster nor a mislabeled blob can cover media', async t => {
  const create = t.mock.method(URL, 'createObjectURL');
  for (const end of ['reveal', 'dispose']) {
    const pending = Promise.withResolvers();
    store.poster = () => pending.promise;
    start()[end]();
    pending.resolve(blob());
    await tick();
  }
  store.poster = async () => new Blob(['not a jpeg'], { type: 'image/jpeg' });
  start(); await tick();
  assert.equal(create.mock.callCount(), 0);
});

test('draws the original zero-time frame before playback, saves once even after reveal, bounds entries', async () => {
  storage.set(key, JSON.stringify([entry('b'), entry('c'), entry('d')]));
  const p = start();
  await p.capture({ ...video, currentTime: 1 });
  const pending = p.capture(video);
  assert.deepEqual(draws, [[video, 0, 0, 1920, 1080]]);
  p.reveal(); await pending; await p.capture(video);
  assert.deepEqual(qualities, [0.92]);
  assert.equal(saved.length, 1);
  assert.deepEqual(JSON.parse(storage.get(key)), [entry(), entry('b'), entry('c')]);
});

test('retries oversized JPEG and enforces aggregate startup budget', async () => {
  storage.set(key, JSON.stringify([entry('b', 500000), entry('c', 500000)]));
  const canvas = document.createElement('canvas');
  canvas.toBlob = (fn, type, q) => { qualities.push(q); fn(blob(q === 0.92 ? 800000 : 500000)); };
  document.createElement = () => canvas;
  await start().capture(video);
  assert.deepEqual(qualities, [0.92, 0.86]);
  assert.deepEqual(JSON.parse(storage.get(key)).map(x => x.url), [scene.url, 'b']);
  assert.equal(saved[0].size, 500005);
});

test('quota failure does not prevent poster storage; tainted canvas reports without throwing', async () => {
  const quota = new DOMException('full', 'QuotaExceededError');
  window.localStorage.setItem = () => { throw quota; };
  await start().capture(video);
  assert.equal(saved.length, 1);
  assert.equal(errors.at(-1)[1], quota);
  const taint = new DOMException('tainted', 'SecurityError');
  const canvas = document.createElement('canvas');
  canvas.toBlob = () => { throw taint; };
  document.createElement = () => canvas;
  await start().capture(video);
  assert.equal(errors.at(-1)[1], taint);
  assert.equal(saved.length, 1);
});
