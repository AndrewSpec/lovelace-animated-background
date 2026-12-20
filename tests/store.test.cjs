const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setImmediate: tick } = require('node:timers/promises');

const url = 'https://ha.test/media/bg.mp4?v=1';
const stamp = 'X-Animated-Cached-At';
const video = (body = 'movie', headers = {}, status = 200) => new Response(body, {
  headers: { 'Content-Type': 'video/mp4', ...headers }, status,
});
const image = new Blob(['poster'], { type: 'image/webp' });

function memoryCache() {
  const data = new Map();
  return {
    data,
    async match(key) { return data.get(key)?.clone(); },
    async put(key, response) { data.set(key, response); },
    async keys() { return Array.from(data.keys(), key => new Request(key)); },
    async delete(key) { return data.delete(key.url ?? key); },
  };
}

async function setup(t) {
  const { createStore } = await import('../src/store.mjs');
  const videos = memoryCache();
  const posters = memoryCache();
  const open = t.mock.fn(async name => ({
    'animated-background-v1': videos,
    'animated-background-posters-v1': posters,
  })[name]);
  const fetch = t.mock.fn(async () => video());
  const globals = { fetch, caches: { open }, isSecureContext: true, document: { baseURI: 'https://ha.test/dashboard/' }, location: new URL('https://other.test/') };
  for (const [name, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
    t.after(() => previous ? Object.defineProperty(globalThis, name, previous) : delete globalThis[name]);
  }
  return { store: createStore(), videos, posters, fetch, open };
}

test('disabled, insecure and non-HTTP stores never touch storage or network', async t => {
  const { store, fetch, open } = await setup(t);
  async function bypass(entry) {
    assert.equal(await entry.video(), null);
    assert.equal(await entry.poster(), null);
    await entry.savePoster(image);
    await entry.invalidate();
  }
  await bypass(store(url, { enabled: false }));
  await bypass(store('blob:https://ha.test/id'));
  await bypass(store(''));
  globalThis.isSecureContext = false;
  await bypass(store(url));
  assert.equal(open.mock.callCount(), 0);
  assert.equal(fetch.mock.callCount(), 0);
});

test('canonical concurrent misses share fetch; fresh video and poster stay independent', async t => {
  const { store, videos, posters, fetch } = await setup(t);
  const a = store('../media/bg.mp4?v=1#t=4');
  const b = store(url);
  const blobs = await Promise.all([a.video(), b.video()]);
  for (const blob of blobs) assert.equal(await blob.text(), 'movie');
  assert.equal(fetch.mock.calls[0].arguments[0], url);
  assert.ok(+videos.data.get(url).headers.get(stamp) > 0);
  await a.savePoster(image);
  assert.ok(posters.data.has(url));
  assert.equal((await b.video()).type, 'video/mp4');
  assert.equal(fetch.mock.callCount(), 1);
  await a.invalidate();
  assert.equal(videos.data.size, 0);
  assert.equal(await (await b.poster()).text(), 'poster');
});

test('default 24h expiry returns stale immediately and shares background refresh', async t => {
  const { store, videos, fetch } = await setup(t);
  const next = Promise.withResolvers();
  fetch.mock.mockImplementation(() => next.promise);
  videos.data.set(url, video('old', { [stamp]: Date.now() - 24 * 3_600_000 }));
  const entry = store(url);
  assert.equal(await (await entry.video()).text(), 'old');
  assert.equal(await (await entry.video()).text(), 'old');
  assert.equal(fetch.mock.callCount(), 1);
  next.resolve(video('new'));
  await tick();
  assert.equal(await (await entry.video()).text(), 'new');
  assert.equal(fetch.mock.callCount(), 1);
});

test('rejects empty, non-video, partial and failing responses; retries after five minutes', async t => {
  const { store, videos, fetch } = await setup(t);
  const now = Date.now();
  const clock = t.mock.method(Date, 'now', () => now);
  const bad = [video(''), new Response('html'), video('x', {}, 206), video('x', { 'Content-Range': 'bytes 0-0/5' }), video('x', {}, 503)];
  for (const [i, response] of bad.entries()) {
    fetch.mock.mockImplementationOnce(async () => response);
    assert.equal(await store(url + i).video(), null);
    assert.equal(await store(url + i).video(), null);
  }
  assert.equal(videos.data.size, 0);
  assert.equal(fetch.mock.callCount(), bad.length);
  clock.mock.mockImplementation(() => now + 300_000);
  assert.equal(await (await store(url + 0).video()).text(), 'movie');
});

test('timeout aborts stalled fetch at 20s and backs off', async t => {
  const { store, fetch } = await setup(t);
  const started = Promise.withResolvers();
  fetch.mock.mockImplementation((key, { signal }) => new Promise((resolve, reject) => {
    started.resolve(signal);
    signal.addEventListener('abort', () => reject(signal.reason));
  }));
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const result = store(url).video();
  const signal = await started.promise;
  t.mock.timers.tick(19_999);
  assert.equal(signal.aborted, false);
  t.mock.timers.tick(1);
  assert.equal(signal.aborted, true);
  assert.equal(await result, null);
  assert.equal(await store(url).video(), null);
  assert.equal(fetch.mock.callCount(), 1);
});

test('failed refresh preserves stale data; quota failure still yields playable blob', async t => {
  const { store, videos, fetch } = await setup(t);
  videos.data.set(url, video('old', { [stamp]: Date.now() - 7_200_000 }));
  fetch.mock.mockImplementationOnce(async () => { throw new Error('offline'); });
  const entry = store(url, { refresh_hours: 1 });
  assert.equal(await (await entry.video()).text(), 'old');
  assert.equal(await (await entry.video()).text(), 'old');
  assert.equal(fetch.mock.callCount(), 1);
  videos.put = async () => { throw new DOMException('full', 'QuotaExceededError'); };
  assert.equal(await (await store(url + '2').video()).text(), 'movie');
  assert.deepEqual([...videos.data.keys()], [url]);
});

test('legacy binary video stays fresh with nonpositive refresh intervals', async t => {
  const { store, videos, fetch } = await setup(t);
  videos.data.set(url, video('old', { [stamp]: Date.now() - 3_600_000, 'Content-Type': 'application/octet-stream' }));
  for (const refresh_hours of [0, -1]) {
    assert.equal(await (await store(url, { refresh_hours }).video()).text(), 'old');
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('blocked storage yields misses without network access', async t => {
  const { store, fetch, open } = await setup(t);
  open.mock.mockImplementation(() => { throw new DOMException('blocked', 'SecurityError'); });
  const entry = store(url);
  assert.equal(await entry.video(), null);
  assert.equal(await entry.poster(), null);
  await entry.savePoster(image);
  await entry.invalidate();
  assert.equal(fetch.mock.callCount(), 0);
});

test('default limit keeps 32 entries', async t => {
  const { store, posters } = await setup(t);
  for (let i = 0; i < 33; i++) await store(url + i).savePoster(image);
  assert.equal(posters.data.size, 32);
  assert.equal(posters.data.has(url + 0), false);
});

test('evicts oldest entries in both caches', async t => {
  const { store, videos, posters } = await setup(t);
  for (const suffix of ['a', 'b', 'c']) {
    const entry = store(url + suffix, { max_entries: 2 });
    await entry.video();
    await entry.savePoster(image);
  }
  for (const cache of [videos, posters]) assert.deepEqual([...cache.data.keys()], [url + 'b', url + 'c']);
});
