'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const flush = () => new Promise(resolve => setImmediate(resolve));
const url = '/local/scene.mp4';
const cached = new Blob(['video'], { type: 'video/mp4' });

// Model one-shot browser frame callbacks, including callbacks already dequeued
// by the browser when a scene is disposed.
function frames() {
  const pending = new Map();
  let id = 0;
  return {
    pending,
    request(fn) { pending.set(++id, fn); return id; },
    cancel(key) { pending.delete(key); },
    tick(now) {
      const batch = [...pending.values()];
      pending.clear();
      for (const fn of batch) fn(now, { mediaTime: now / 1000 });
    }
  };
}

async function setup(t, { kind = 'video', blob = null, fallback = false, rejectPlay } = {}) {
  const { playMedia } = await import('../src/playback.mjs');
  const animation = frames();
  const decoded = frames();
  const events = [];
  const reports = [];
  const revoked = [];
  const draws = [];
  const children = [];
  const container = {
    children,
    append(...nodes) { children.push(...nodes); },
    appendChild(node) { children.push(node); return node; },
    removeChild(node) { node.remove(); return node; }
  };
  const find = tag => children.find(node => node.localName === tag);
  function createElement(tag) {
    const node = Object.assign(new EventTarget(), {
      localName: tag, tagName: tag.toUpperCase(), style: {}, src: '',
      setAttribute(name, value) {
        if (name === 'playsinline') this.playsInline = true;
        else if (name === 'muted') this.defaultMuted = true;
        else if (name === 'loop' || name === 'hidden') this[name] = true;
        else this[name] = value;
      },
      removeAttribute(name) { this[name] = ''; },
      remove() {
        const i = children.indexOf(this);
        if (i !== -1) children.splice(i, 1);
      },
      emit(type) { this.dispatchEvent(new Event(type)); }
    });
    if (tag === 'video') {
      Object.assign(node, {
        videoWidth: 1920, videoHeight: 1080, currentTime: 0, readyState: 0, paused: true,
        load() {},
        pause() { this.paused = true; },
        play() {
          events.push('play');
          if (rejectPlay) return Promise.reject(rejectPlay);
          this.paused = false;
          return Promise.resolve();
        }
      });
      if (!fallback) {
        node.requestVideoFrameCallback = decoded.request;
        node.cancelVideoFrameCallback = decoded.cancel;
      }
    }
    if (tag === 'canvas') {
      const ctx = {
        drawImage(...args) { draws.push(args); events.push('draw'); },
        clearRect() { events.push('clear'); }
      };
      node.getContext = type => type === '2d' ? ctx : null;
    }
    return node;
  }
  const globals = {
    document: Object.assign(new EventTarget(), { createElement, hidden: false }),
    requestAnimationFrame: animation.request, cancelAnimationFrame: animation.cancel
  };
  for (const [name, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => previous ? Object.defineProperty(globalThis, name, previous) : delete globalThis[name]);
  }
  t.mock.method(URL, 'createObjectURL', data => {
    assert.equal(data, cached);
    return 'blob:cached';
  });
  t.mock.method(URL, 'revokeObjectURL', value => revoked.push(value));
  const store = {
    async video() { events.push('lookup'); return blob; },
    async invalidate() { events.push('invalidate'); }
  };
  const preview = {
    capture(video) { events.push(['capture', video === find('video'), video.currentTime]); },
    reveal() { events.push('reveal'); },
    dispose() { events.push('dispose'); }
  };
  const scene = { kind, url: kind === 'image' ? '/local/scene.jpg' : url, config: {} };
  const player = playMedia(container, scene, store, preview, (...args) => reports.push(args));
  assert.equal(typeof player.update, 'function');
  assert.equal(typeof player.dispose, 'function');
  t.after(() => player.dispose());
  await flush();
  return { player, children, find, events, draws, reports, revoked, animation, decoded };
}

test('starts even when preload is suppressed, without replaying on late loadeddata', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { events, find } = await setup(t);
  t.mock.timers.tick(1500);
  assert.deepEqual(events, ['lookup', 'play']);
  find('video').emit('loadeddata');
  assert.equal(events.filter(item => item === 'play').length, 1);
});

function start(video) {
  video.readyState = 2;
  video.emit('loadeddata');
  video.readyState = 4;
  video.emit('playing');
}

test('captures the zero frame before play and reveals only after painting a scaled frame', async t => {
  const { player, find, events, draws, decoded, animation } = await setup(t);
  const video = find('video');
  const canvas = find('canvas');
  assert.equal(video.src, url);
  assert.equal(video.muted, true);
  assert.equal(video.playsInline, true);
  assert.equal(video.loop, true);
  assert.ok(video.hidden || video.style.display === 'none' || video.style.visibility === 'hidden' || video.style.opacity === '0');
  assert.deepEqual(events, ['lookup']);
  start(video);
  assert.deepEqual(events, ['lookup', ['capture', true, 0], 'play']);
  assert.equal(animation.pending.size, 0);
  decoded.tick(100);
  assert.deepEqual(events.slice(-2), ['draw', 'reveal']);
  assert.equal(draws[0][0], video);
  assert.deepEqual([canvas.width, canvas.height], [1280, 720]);
  assert.equal(canvas.style.visibility, 'visible');
  player.update();
  assert.equal(find('video'), video);
  decoded.tick(116);
  assert.equal(draws.length, 1);
  decoded.tick(134);
  assert.equal(draws.length, 2);
});

test('animation-frame fallback retains the last picture while buffering and resumes without upscaling', async t => {
  const { find, animation, events, draws, player } = await setup(t, { fallback: true });
  const video = find('video');
  const canvas = find('canvas');
  Object.assign(video, { videoWidth: 640, videoHeight: 360 });
  start(video);
  animation.tick(100);
  assert.deepEqual([canvas.width, canvas.height], [640, 360]);
  assert.equal(draws.length, 1);
  video.readyState = 1;
  video.emit('waiting');
  video.emit('stalled');
  animation.tick(200);
  assert.equal(draws.length, 1);
  assert.equal(canvas.style.visibility, 'visible');
  assert.notEqual(events.at(-1), 'clear');
  video.readyState = 4;
  video.emit('playing');
  animation.tick(300);
  assert.equal(draws.length, 2);
  player.dispose();
  assert.equal(animation.pending.size, 0);
});

test('a transient drawImage failure retains the last frame and retries on the next frame', async t => {
  const { find, decoded, draws, events } = await setup(t);
  const canvas = find('canvas');
  start(find('video'));
  decoded.tick(100);
  assert.equal(draws.length, 1);
  const ctx = canvas.getContext('2d');
  const draw = t.mock.method(ctx, 'drawImage');
  draw.mock.mockImplementationOnce(() => { throw new DOMException('frame unavailable', 'InvalidStateError'); });
  const before = events.length;
  decoded.tick(140);
  assert.equal(draw.mock.callCount(), 1);
  assert.equal(draws.length, 1);
  assert.equal(events.slice(before).includes('clear'), false);
  assert.equal(canvas.style.visibility, 'visible');
  decoded.tick(180);
  assert.equal(draws.length, 2);
  assert.equal(canvas.style.visibility, 'visible');
});

test('autoplay rejection leaves the canvas hidden and reports the original error', async t => {
  const error = new DOMException('blocked', 'NotAllowedError');
  const { find, reports, events, decoded } = await setup(t, { rejectPlay: error });
  const video = find('video');
  video.readyState = 2;
  video.emit('loadeddata');
  await flush();
  assert.equal(find('canvas').style.visibility, 'hidden');
  assert.equal(events.includes('reveal'), false);
  assert.equal(decoded.pending.size, 0);
  assert.ok(reports.some(([message, cause]) => message && cause === error));
});

test('bad cached video is invalidated and retried directly only once', async t => {
  const { find, events, revoked, reports } = await setup(t, { blob: cached });
  const first = find('video');
  assert.equal(first.src, 'blob:cached');
  first.emit('error');
  await flush();
  const direct = find('video');
  assert.equal(direct.src, url);
  assert.deepEqual(revoked, ['blob:cached']);
  const before = reports.length;
  direct.emit('error');
  await flush();
  assert.equal(events.filter(e => e === 'invalidate').length, 1);
  assert.equal(events.filter(e => e === 'lookup').length, 1);
  assert.ok(reports.length > before);
  assert.ok(!find('video') || find('video') === direct);
});

test('dispose releases media once and stale events and queued frames are inert', async t => {
  const { player, children, find, decoded, events, revoked, reports } = await setup(t, { blob: cached });
  const video = find('video');
  start(video);
  decoded.tick(100);
  const [late] = decoded.pending.values();
  player.dispose();
  player.dispose();
  assert.equal(video.paused, true);
  assert.equal(video.src, '');
  assert.equal(decoded.pending.size, 0);
  assert.equal(events.filter(e => e === 'dispose').length, 1);
  const snapshot = events.slice();
  late(200, { mediaTime: 0.2 });
  start(video);
  video.emit('error');
  await flush();
  assert.deepEqual(events, snapshot);
  assert.deepEqual(reports, []);
  assert.deepEqual(revoked, ['blob:cached']);
  assert.equal(children.length, 0);
  assert.equal(decoded.pending.size, 0);
});

test('a cache lookup resolving after disposal cannot attach a decoder', async t => {
  let finishLookup;
  const blob = new Promise(resolve => { finishLookup = resolve; });
  const { player, children, events, reports } = await setup(t, { blob });
  player.dispose();
  finishLookup(cached);
  await flush();
  assert.deepEqual(events, ['lookup', 'dispose']);
  assert.deepEqual(children, []);
  assert.deepEqual(reports, []);
});

test('images reveal on load without video cache access and detach on dispose', async t => {
  const { player, find, children, events } = await setup(t, { kind: 'image' });
  const image = find('img');
  assert.equal(image.src, '/local/scene.jpg');
  assert.equal(image.style.objectFit, 'cover');
  assert.equal(image.style.visibility, 'hidden');
  assert.deepEqual(events, []);
  image.emit('load');
  assert.equal(image.style.visibility, 'visible');
  assert.deepEqual(events, ['reveal']);
  player.dispose();
  image.emit('load');
  assert.deepEqual(events, ['reveal', 'dispose']);
  assert.equal(children.length, 0);
});
