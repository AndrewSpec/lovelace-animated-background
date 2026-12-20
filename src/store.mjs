const VIDEOS = 'animated-background-v1';
const POSTERS = 'animated-background-posters-v1';
const TIMESTAMP = 'X-Animated-Cached-At';
const BACKOFF = 5 * 60_000;

function cacheKey(url) {
  if (typeof url !== 'string' || !url.trim()) return null;
  try {
    const key = new URL(url, globalThis.document?.baseURI ?? globalThis.location?.href);
    if (!/^https?:$/.test(key.protocol) || key.username || key.password) return null;
    key.hash = '';
    return key.href;
  } catch {
    return null;
  }
}

async function read(response, kind) {
  if (response?.status !== 200 || response.headers.has('Content-Range')) return null;
  const blob = await response.blob();
  const binaryVideo = kind === 'video' && blob.type === 'application/octet-stream';
  return blob.size && (binaryVideo || blob.type.startsWith(kind + '/')) ? blob : null;
}

async function save(cache, key, blob, limit) {
  try {
    const headers = { 'Content-Type': blob.type, [TIMESTAMP]: String(Date.now()) };
    await cache.put(key, new Response(blob, { headers }));
    const keys = await cache.keys();
    // Cache.keys() is insertion ordered. Don't evict the entry just refreshed.
    let excess = keys.length - limit;
    for (const request of keys) {
      if (excess <= 0) break;
      if ((request.url ?? request) === key) continue;
      await cache.delete(request);
      excess--;
    }
  } catch {
    // Storage is best effort; a quota error must not discard a playable blob.
  }
}

export function createStore() {
  const pending = new Map();
  const retryAt = new Map();

  function refresh(cache, key, limit) {
    if (pending.has(key)) return pending.get(key).promise;
    const now = Date.now();
    if (retryAt.get(key) > now) return null;
    for (const [url, until] of retryAt) if (until <= now) retryAt.delete(url);

    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => controller.abort(), 20_000);
    const promise = Promise.resolve().then(async () => {
      try {
        const response = await fetch(key, { signal, cache: 'no-cache' });
        const blob = await read(response, 'video');
        if (!blob || signal.aborted) throw new Error('Invalid video');
        await save(cache, key, blob, limit);
        return blob;
      } catch {
        retryAt.set(key, Date.now() + BACKOFF);
        return null;
      } finally {
        clearTimeout(timer);
        pending.delete(key);
      }
    });
    pending.set(key, { promise, controller });
    return promise;
  }

  return function store(url, options = {}) {
    const { enabled = true, refresh_hours, max_entries } = options ?? {};
    const key = enabled && globalThis.isSecureContext && cacheKey(url);
    const limit = Number.isInteger(max_entries) && max_entries > 0 ? max_entries : 32;
    const hours = Number.isFinite(refresh_hours) && refresh_hours > 0 ? refresh_hours : 24;

    async function open(name) {
      if (!key) return null;
      try {
        return await globalThis.caches.open(name);
      } catch {
        return null;
      }
    }

    async function lookup(name, kind) {
      const cache = await open(name);
      if (!cache) return null;
      try {
        const hit = await cache.match(key);
        const blob = await read(hit, kind);
        if (kind === 'image') return blob;
        if (blob) {
          const stamp = Number(hit.headers.get(TIMESTAMP));
          const age = Date.now() - stamp;
          if (!stamp || age < 0 || age >= hours * 3_600_000) void refresh(cache, key, limit);
          return blob;
        }
      } catch {
        // Treat unreadable entries as misses.
      }
      return kind === 'video' ? refresh(cache, key, limit) : null;
    }

    return {
      video: () => lookup(VIDEOS, 'video'),
      poster: () => lookup(POSTERS, 'image'),
      async savePoster(blob) {
        if (!blob?.size || !blob.type?.startsWith('image/')) return;
        const cache = await open(POSTERS);
        if (cache) await save(cache, key, blob, limit);
      },
      async invalidate() {
        if (!key) return;
        const active = pending.get(key);
        if (active) {
          active.controller.abort();
          await active.promise;
        }
        retryAt.delete(key);
        const cache = await open(VIDEOS);
        try {
          await cache?.delete(key);
        } catch {
          // Playback can still fall back to the original URL.
        }
      },
    };
  };
}
