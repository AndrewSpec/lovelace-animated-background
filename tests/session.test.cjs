const { test, before } = require('node:test');
const assert = require('node:assert/strict');

let createSession;
before(async () => { ({ createSession } = await import('../src/session.mjs')); });

function dashboard() {
  const children = [];
  return {
    ownerDocument: {
      createElement(tag) {
        return {
          tag,
          style: { setProperty(name, value) { this[name] = value; } },
          setAttribute(name, value) { this[name] = value; },
          remove() {
            if (this.parentNode) children.splice(children.indexOf(this), 1);
            this.parentNode = null;
          },
        };
      },
    },
    isConnected: true,
    shadowRoot: {
      children,
      append(...nodes) {
        for (const node of nodes) node.parentNode = this;
        children.push(...nodes);
      },
    },
  };
}

function fixture(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const target = dashboard();
  const mounts = [];
  const session = createSession((container, scene, hass) => {
    const renderer = { container, scene, hass, update: t.mock.fn(), dispose: t.mock.fn() };
    mounts.push(renderer);
    return renderer;
  });
  t.after(session.dispose);
  return { target, mounts, ...session };
}

const video = { kind: 'video', url: '/sky.mp4', config: {}, stamp: 'a' };

test('scopes styles and overlay to the active shadow root without restarting playback', t => {
  const { target, mounts, reconcile } = fixture(t);
  reconcile(video, target, {});
  const [style, container] = target.shadowRoot.children;
  assert.equal(style.tag, 'style');
  assert.match(style.textContent, /:host.*isolation: isolate/);
  assert.match(style.textContent, /:host.*--lovelace-background: transparent !important/);
  for (const opacity of [0, -1, 99, 100]) {
    reconcile({ ...video, config: { opacity } }, target);
    assert.match(style.textContent, /#view \{ opacity: 1 /);
  }
  assert.match(style.textContent, /position: fixed; inset: 0; z-index: -1/);
  assert.match(style.textContent, /pointer-events: none/);
  assert.match(style.textContent, /#view, hui-view-background, hui-view/);
  assert.match(style.textContent, /#view \{ opacity: 1 /);
  assert.doesNotMatch(style.textContent, /toolbar/);
  assert.equal(container.tag, 'div');
  assert.equal(container['aria-hidden'], 'true');
  assert.equal(container, mounts[0].container);
  const config = { background: 'rgba(0,0,0,.4)', transparent_panel: true, opacity: 35 };
  reconcile({ ...video, config, stamp: 'b' }, target, {});
  assert.match(style.textContent, /#view \{ opacity: 0.35 /);
  assert.match(style.textContent, /header.*toolbar/);
  assert.equal(container.style['--animated-background-overlay'], config.background);
  reconcile(video, target, {});
  assert.equal(container.style['--animated-background-overlay'], 'transparent');
  assert.doesNotMatch(style.textContent, /toolbar/);
  assert.equal(mounts.length, 1);
});

test('remounts on source, video cache, type or target changes; supports repeated cleanup and reuse', t => {
  const { target, mounts, reconcile, dispose } = fixture(t);
  const next = dashboard();
  const image = { ...video, kind: 'image' };
  reconcile(video, target);
  reconcile({ ...video, url: '/sun.mp4' }, target);
  reconcile({ ...video, url: '/sun.mp4', config: { video_cache: true } }, target);
  reconcile(image, target);
  reconcile({ ...image, config: { video_cache: true } }, target);
  reconcile(image, next);
  assert.equal(mounts.length, 5);
  assert.equal(target.shadowRoot.children.length, 0);
  assert.equal(next.shadowRoot.children.length, 2);
  reconcile(null, next);
  assert.equal(next.shadowRoot.children.length, 0);
  reconcile(video, target);
  reconcile(video, null);
  assert.equal(target.shadowRoot.children.length, 0);
  reconcile(video, target);
  dispose();
  dispose();
  assert.equal(mounts.length, 7);
  for (const mount of mounts) assert.equal(mount.dispose.mock.callCount(), 1);
});

test('Cielo receives hass updates, ignores media refresh, remounts on renderer options', t => {
  const { target, mounts, reconcile } = fixture(t);
  const config = { entity: 'weather.a', refresh_interval: 1, refresh_on_update: true };
  const sky = { kind: 'cielo', config, stamp: 'a' };
  const hass = {};
  reconcile(sky, target, {});
  reconcile({ ...sky, stamp: 'b', config: { ...config } }, target, hass);
  t.mock.timers.tick(120000);
  assert.equal(mounts.length, 1);
  assert.equal(mounts[0].update.mock.calls[0].arguments[0], hass);
  for (const [key, value] of Object.entries({
    entity: 'weather.b',
    quality: 'high',
    animations: false,
    parallax: true,
    scenery: 'sea',
    rain_intensity: 'light',
    snow_intensity: 'off',
    hail_intensity: 'medium',
    max_fps: 12,
  })) {
    config[key] = value;
    reconcile(sky, target, hass);
  }
  assert.equal(mounts.length, 10);
});

for (const kind of ['video', 'image']) {
  test(`${kind}: interval follows minutes, keeps deadline and latest inputs, cancels on leave`, t => {
    const { target, mounts, reconcile } = fixture(t);
    const scene = { ...video, kind, config: { refresh_interval: 2 } };
    reconcile(scene, target, {});
    t.mock.timers.tick(119999);
    const latest = { ...scene, stamp: 'b' };
    const hass = {};
    reconcile(latest, target, hass);
    assert.equal(mounts.length, 1);
    t.mock.timers.tick(1);
    assert.equal(mounts[1].scene, latest);
    assert.equal(mounts[1].hass, hass);
    t.mock.timers.tick(120000);
    assert.equal(mounts.length, 3);
    reconcile({ ...latest, config: {} }, target);
    t.mock.timers.tick(120000);
    assert.equal(mounts.length, 3);
    reconcile(scene, target);
    reconcile(null, target);
    t.mock.timers.tick(120000);
    assert.equal(mounts.length, 3);
    assert.equal(target.shadowRoot.children.length, 0);
  });

  test(`${kind}: stamp refresh is opt-in and fires once per change`, t => {
    const { target, mounts, reconcile } = fixture(t);
    const scene = { ...video, kind };
    reconcile(scene, target);
    scene.stamp = 'b';
    reconcile(scene, target);
    scene.config = { refresh_on_update: true };
    reconcile(scene, target);
    assert.equal(mounts.length, 1);
    scene.stamp = 'c';
    reconcile(scene, target);
    reconcile(scene, target);
    assert.equal(mounts.length, 2);
  });
}

test('repairs removed style or container on the same dashboard', t => {
  const { target, mounts, reconcile } = fixture(t);
  reconcile(video, target);
  for (const index of [0, 1]) {
    const previous = mounts.at(-1);
    target.shadowRoot.children[index].remove();
    reconcile(video, target);
    assert.equal(previous.dispose.mock.callCount(), 1);
    assert.equal(target.shadowRoot.children.length, 2);
    assert.equal(target.shadowRoot.children[1], mounts.at(-1).container);
  }
  assert.equal(mounts.length, 3);
});

test('scheduled refresh cleans up rather than remounting a detached dashboard', t => {
  const { target, mounts, reconcile } = fixture(t);
  reconcile({ ...video, config: { refresh_interval: 1 } }, target);
  target.isConnected = false;
  t.mock.timers.tick(60000);
  assert.equal(mounts.length, 1);
  assert.equal(mounts[0].dispose.mock.callCount(), 1);
  assert.equal(target.shadowRoot.children.length, 0);
});

test('failed mount leaves no shadow nodes', () => {
  const target = dashboard();
  const session = createSession(() => { throw new Error('mount failed'); });
  assert.throws(() => session.reconcile(video, target), /mount failed/);
  assert.equal(target.shadowRoot.children.length, 0);
});
