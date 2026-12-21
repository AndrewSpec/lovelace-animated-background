// HA retains provideHass receivers for the host's lifetime, without unsubscribe.
const providers = new WeakMap();

function providerFor(host) {
  if (!host?.provideHass) return;
  if (!providers.has(host)) {
    const provider = { listeners: new Set() };
    providers.set(host, provider);
    host.provideHass({
      set hass(value) {
        provider.value = value;
        for (const notify of provider.listeners) notify();
      },
    });
  }
  return providers.get(host);
}

// A definition might never arrive. Retain only the detachable wake-up handle.
function afterDefinition(name, wake) {
  window.customElements.whenDefined(name).then(() => wake.refresh?.());
}

const browserModEvents = ['browser-mod-ready', 'browser-mod-entities-update'];

export function watchDashboard(emit) {
  let frame, host, provider, panel, root, lovelace, config, shadow, browserMod;
  let dirty = true;
  const pending = new Set();
  const wake = { refresh };
  const observer = new MutationObserver(refresh);
  const events = ['location-changed', 'popstate', 'pageshow', 'browser-mod-bootstrap'];
  // Lit updates can replace config without changing any DOM nodes.
  const controller = {
    hostUpdated() {
      if (root.shadowRoot !== shadow || root.lovelace !== lovelace || root.lovelace?.config !== config) schedule();
    },
  };

  function schedule() {
    frame ??= window.requestAnimationFrame(render);
  }

  function refresh() {
    dirty = true;
    schedule();
  }

  function bindBrowserMod() {
    const next = window.browser_mod;
    if (next === browserMod) return;
    for (const event of browserModEvents) browserMod?.removeEventListener?.(event, schedule);
    browserMod = next;
    for (const event of browserModEvents) browserMod?.addEventListener?.(event, schedule);
  }

  const visibility = { attributeFilter: ['hidden', 'inert'] };
  function find(node) {
    if (node.hidden || node.inert) {
      observer.observe(node, visibility);
      return;
    }
    const name = node.localName;
    if (name?.includes('-') && !pending.has(name) && !window.customElements.get(name)) {
      pending.add(name);
      afterDefinition(name, wake);
    }
    if (name === 'hui-root') return node;
    if (node.shadowRoot) {
      observer.observe(node.shadowRoot, { childList: true, subtree: true });
      const match = find(node.shadowRoot);
      if (match) return match;
    }
    for (const child of node.children) {
      const match = find(child);
      if (match) return match;
    }
  }

  function discover() {
    dirty = false;
    observer.disconnect();
    host = document.querySelector('home-assistant');
    provider?.listeners.delete(schedule);
    provider = providerFor(host);
    provider?.listeners.add(schedule);
    observer.observe(document, { childList: true, subtree: true });
    const hiddenParent = host?.parentElement?.closest('[hidden], [inert]');
    if (hiddenParent) observer.observe(hiddenParent, visibility);
    panel = !hiddenParent && host ? find(host) : undefined;
    // Once mounted, watch only the path to the panel, never the view or cards.
    if (panel) {
      observer.disconnect();
      observer.observe(panel, visibility);
      for (let el = panel.parentNode; el; el = el.parentNode || el.host) {
        observer.observe(el, el.localName ? { childList: true, ...visibility } : { childList: true });
      }
    }
    if (root !== panel) {
      root?.removeController(controller);
      root = panel?.addController ? panel : undefined;
      root?.addController(controller);
    }
  }

  function render() {
    frame = undefined;
    if (dirty) discover();
    const { pathname } = window.location;
    const prefix = panel?.route?.prefix;
    const active = !prefix || pathname === prefix || pathname.startsWith(prefix + '/');
    shadow = panel?.shadowRoot;
    const target = active && shadow ? panel : null;
    lovelace = panel?.lovelace;
    config = lovelace?.config;
    bindBrowserMod();
    emit({
      target, lovelace: target?.lovelace, hass: provider?.value ?? host?.hass ?? target?.hass,
      pathname, userAgent: window.navigator.userAgent, now: new Date(),
      browserEntities: window.browser_mod?.browserEntities ?? null,
    });
  }

  for (const event of events) window.addEventListener(event, refresh);
  schedule();
  return () => {
    wake.refresh = null;
    for (const event of events) window.removeEventListener(event, refresh);
    for (const event of browserModEvents) browserMod?.removeEventListener?.(event, schedule);
    if (frame != null) window.cancelAnimationFrame(frame);
    observer.disconnect();
    root?.removeController(controller);
    provider?.listeners.delete(schedule);
  };
}
