const { test } = require('node:test');
const assert = require('node:assert/strict');

function dom(t) {
  const frames = new Map(), watched = new Map(), definitions = new Map();
  let notify, count = 0, id = 0;
  class Observer {
    constructor(fn) { count++; notify = fn; }
    observe(node, options) {
      assert.ok(options.childList || options.attributeFilter);
      if (options.attributeFilter) {
        assert.deepEqual(options.attributeFilter, ['hidden', 'inert']);
        assert.ok(!options.subtree);
      }
      watched.set(node, options);
    }
    disconnect() { watched.clear(); }
  }
  function element(localName, shadow = false) {
    const node = { localName, children: [], toggle(name) {
      node[name] = !node[name];
      if (watched.get(node)?.attributeFilter?.includes(name)) notify();
    }, replace(...children) {
      node.children = children;
      for (const child of children) child.parentNode = node;
      for (let el = node; el; el = el.parentNode) {
        if (el === node ? watched.get(el)?.childList : watched.get(el)?.subtree) notify();
      }
    } };
    if (shadow) node.shadowRoot = Object.assign(element(), { host: node });
    return node;
  }
  const document = element();
  document.querySelector = name => document.children.find(el => el.localName === name);
  const window = Object.assign(new EventTarget(), {
    location: { pathname: '/dash/one' }, navigator: { userAgent: 'test' },
    requestAnimationFrame(fn) { frames.set(++id, fn); return id; },
    cancelAnimationFrame(key) { frames.delete(key); },
    customElements: {
      get: name => !definitions.has(name),
      whenDefined: name => definitions.get(name).promise,
    },
  });
  Object.assign(globalThis, { document, window, MutationObserver: Observer });
  t.after(() => {
    delete globalThis.document;
    delete globalThis.window;
    delete globalThis.MutationObserver;
    assert.equal(count, 1);
    assert.equal(watched.size, 0);
    assert.equal(frames.size, 0);
  });
  function flush() {
    assert.equal(frames.size, 1);
    const [frame] = frames.values();
    frames.clear();
    frame();
    assert.equal(frames.size, 0);
  }
  function host() {
    const el = element('home-assistant', true);
    el.receivers = [];
    el.provideHass = receiver => { el.receivers.push(receiver); receiver.hass = { ready: true }; };
    return el;
  }
  function panel() {
    const el = element('hui-root', true);
    el.lovelace = { config: {} };
    el.route = { prefix: '/dash' };
    el.addController = c => { el.controller = c; };
    el.removeController = c => { assert.equal(c, el.controller); delete el.controller; };
    Object.defineProperty(el.shadowRoot, 'children', { get() { assert.fail('visited cards'); } });
    return el;
  }
  return { document, window, host, panel, element, definitions, flush, frames, watched };
}

test('late host, shadow upgrade, editor update, navigation and cleanup', async t => {
  const { watchDashboard } = await import('../src/dashboard.mjs');
  const { document, window, host, panel, element, definitions, flush, frames, watched } = dom(t);
  const results = [];
  const stop = watchDashboard(value => results.push(value));
  flush();
  assert.equal(results.at(-1).target, null);
  const app = host(), shell = element('late-shell'), view = panel();
  definitions.set('late-shell', Promise.withResolvers());
  app.shadowRoot.replace(shell);
  document.replace(app);
  flush();
  shell.shadowRoot = Object.assign(element(), { host: shell });
  definitions.get('late-shell').resolve();
  await Promise.resolve();
  flush();
  shell.shadowRoot.replace(view);
  flush();
  const snapshot = results.at(-1);
  assert.equal(snapshot.target, view);
  assert.equal(snapshot.lovelace, view.lovelace);
  assert.deepEqual(snapshot.hass, { ready: true });
  assert.equal(snapshot.userAgent, 'test');
  assert.ok(snapshot.now instanceof Date);
  assert.ok(!watched.has(view.shadowRoot));
  view.controller.hostUpdated();
  assert.equal(frames.size, 0);
  view.lovelace = { config: { changed: true } };
  view.controller.hostUpdated();
  flush();
  assert.equal(results.at(-1).lovelace, view.lovelace);
  window.location.pathname = '/dash/two';
  window.dispatchEvent(new Event('location-changed'));
  app.receivers[0].hass = { updated: true };
  flush();
  assert.equal(results.at(-1).pathname, '/dash/two');
  assert.deepEqual(results.at(-1).hass, { updated: true });
  window.location.pathname = '/settings';
  window.dispatchEvent(new Event('popstate'));
  flush();
  assert.equal(results.at(-1).target, null);
  window.location.pathname = '/dash';
  window.dispatchEvent(new Event('pageshow'));
  flush();
  assert.equal(results.at(-1).target, view);
  assert.equal(app.receivers.length, 1);
  window.dispatchEvent(new Event('pageshow'));
  stop();
  assert.equal(view.controller, undefined);
  app.receivers[0].hass = {};
  window.dispatchEvent(new Event('popstate'));
});

test('hidden panel and inert ancestor can return without a child mutation', async t => {
  const { watchDashboard } = await import('../src/dashboard.mjs');
  const { document, host, panel, element, flush, frames } = dom(t);
  const app = host(), box = element('div'), view = panel();
  document.replace(app);
  app.shadowRoot.replace(box);
  box.replace(view);
  view.hidden = true;
  let target;
  const stop = watchDashboard(value => { target = value.target; });
  flush();
  assert.equal(target, null);
  view.toggle('hidden');
  flush();
  assert.equal(target, view);
  view.toggle('style');
  assert.equal(frames.size, 0);
  for (const [node, attr] of [[box, 'inert'], [view, 'hidden']]) {
    node.toggle(attr);
    flush();
    assert.equal(target, null);
    node.toggle(attr);
    flush();
    assert.equal(target, view);
  }
  stop();
});

test('replace panel and host, detach old receivers, reuse a returning host', async t => {
  const { watchDashboard } = await import('../src/dashboard.mjs');
  const { document, host, panel, flush, frames } = dom(t);
  const a = host(), b = host(), first = panel(), second = panel();
  a.shadowRoot.replace(first);
  document.replace(a);
  let result;
  const stop = watchDashboard(value => { result = value; });
  flush();
  a.shadowRoot.replace(second);
  flush();
  assert.equal(result.target, second);
  assert.equal(first.controller, undefined);
  document.replace(b);
  flush();
  assert.equal(result.target, null);
  assert.equal(second.controller, undefined);
  a.receivers[0].hass = { inactive: true };
  assert.equal(frames.size, 0);
  document.replace(a);
  flush();
  assert.equal(result.target, second);
  assert.equal(a.receivers.length, 1);
  a.shadowRoot.replace();
  flush();
  assert.equal(result.target, null);
  stop();
});

test('Browser Mod entity updates trigger a fresh snapshot', async t => {
  const { watchDashboard } = await import('../src/dashboard.mjs');
  const { document, window, host, panel, flush, frames } = dom(t);
  const app = host(), view = panel();
  app.shadowRoot.replace(view);
  document.replace(app);
  const mod = new EventTarget();
  mod.browserEntities = { activity: { entity_id: 'binary_sensor.tablet' } };
  window.browser_mod = mod;
  let result;
  const stop = watchDashboard(value => { result = value; });
  flush();
  assert.deepEqual(result.browserEntities, mod.browserEntities);
  mod.browserEntities = { activity: { entity_id: 'binary_sensor.other' } };
  mod.dispatchEvent(new Event('browser-mod-entities-update'));
  flush();
  assert.equal(result.browserEntities.activity.entity_id, 'binary_sensor.other');
  stop();
  mod.dispatchEvent(new Event('browser-mod-entities-update'));
  assert.equal(frames.size, 0);
});
