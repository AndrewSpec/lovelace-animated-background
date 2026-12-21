// The downloader writes a manifest of locally installed videos next to them.
// It lets the dashboard swap Flixel CDN URLs for the local copies.
const MANIFEST_URL = '/local/animated-background/downloaded.txt';
const VIDEO_ID = /^[a-z0-9]{20}$/;

function manifestIds(text) {
  const ids = new Set();
  if (typeof text !== 'string') return ids;
  for (const line of text.split(/\r?\n/)) {
    const id = line.trim();
    if (VIDEO_ID.test(id)) ids.add(id);
  }
  return ids;
}

export function createLocalVideos({ url = MANIFEST_URL, fetchImpl } = {}) {
  let ids = new Set();
  const request = fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  const ready = request
    ? Promise.resolve()
      .then(() => request(url, { cache: 'no-store' }))
      .then(response => (response && response.ok ? response.text() : ''))
      .then(text => { ids = manifestIds(text); })
      .catch(() => { ids = new Set(); })
    : Promise.resolve();
  return {
    has(id) { return ids.has(id); },
    ready
  };
}
