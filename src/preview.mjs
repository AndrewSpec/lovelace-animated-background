const maxData = 1_000_000;
const maxTotal = 1_600_000;
const maxSide = 1920;
const jpeg = 'image/jpeg';
const prefix = 'data:image/jpeg;base64,';

function validEntry(entry) {
  if (!entry || typeof entry.url !== 'string' || !entry.url || entry.quality !== 2 ||
      ![entry.width, entry.height].every(n => Number.isInteger(n) && n > 0 && n <= maxSide)) return false;
  const { data } = entry;
  if (typeof data !== 'string' || data.length > maxData || !data.startsWith(prefix + '/9j/')) return false;
  const encoded = data.slice(prefix.length);
  return encoded.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(encoded) &&
    atob(encoded.slice(-8)).endsWith('\xff\xd9');
}

function readEntries(key, report) {
  try {
    const entries = JSON.parse(window.localStorage.getItem(key) || '[]');
    return Array.isArray(entries) ? entries.filter(validEntry) : [];
  } catch (error) {
    report('Cannot read startup previews', error);
    return [];
  }
}

function remember(key, entry, report) {
  const entries = [entry];
  let total = entry.data.length;
  for (const old of readEntries(key, report)) {
    if (entries.length === 3) break;
    if (entries.some(item => item.url === old.url) || total + old.data.length > maxTotal) continue;
    entries.push(old);
    total += old.data.length;
  }
  while (entries.length) {
    try {
      window.localStorage.setItem(key, JSON.stringify(entries));
      return;
    } catch (error) {
      if (error.name !== 'QuotaExceededError' || entries.length === 1) {
        report('Cannot store startup preview', error);
        return;
      }
      entries.pop();
    }
  }
}

async function isJpeg(blob) {
  if (blob?.type !== jpeg || blob.size < 5) return false;
  const start = new Uint8Array(await blob.slice(0, 3).arrayBuffer());
  const end = new Uint8Array(await blob.slice(-2).arrayBuffer());
  return start[0] === 255 && start[1] === 216 && start[2] === 255 && end[0] === 255 && end[1] === 217;
}

async function encode(canvas, quality) {
  const blob = await new Promise(resolve => canvas.toBlob(resolve, jpeg, quality));
  if (!await isJpeg(blob)) throw new Error('Canvas did not produce a JPEG');
  return blob;
}

export function createPreview(container, scene, store, report = () => {}) {
  if (scene.kind !== 'video' || scene.config?.video_cache?.enabled === false) {
    return { capture() {}, reveal() {}, dispose() {} };
  }
  const { url } = scene;
  const key = 'animated-background-startup-v1:' + window.location.pathname;
  const hit = readEntries(key, report).find(entry => entry.url === url);
  let visible = true;
  let disposed = false;
  let captured = false;
  let objectUrl;
  let previous;
  let painted;

  function show(src) {
    const { style } = container;
    previous = { backgroundImage: style.backgroundImage, backgroundSize: style.backgroundSize,
      backgroundPosition: style.backgroundPosition, backgroundRepeat: style.backgroundRepeat };
    style.backgroundImage = `url("${src}")`;
    style.backgroundSize = 'cover';
    style.backgroundPosition = 'center';
    style.backgroundRepeat = 'no-repeat';
    painted = style.backgroundImage;
  }

  async function restore() {
    try {
      const blob = await store.poster();
      if (!visible || !blob) return;
      if (!await isJpeg(blob) || !visible) return;
      objectUrl = URL.createObjectURL(blob);
      show(objectUrl);
    } catch (error) {
      if (visible) report('Cannot restore cached poster', error);
    }
  }

  if (hit) show(hit.data);
  else void restore();
  try {
    window.localStorage.setItem(key + ':selected', url);
  } catch (error) {
    report('Cannot store preview selection', error);
  }

  async function capture(video) {
    if (disposed || captured || video.currentTime !== 0 || !video.videoWidth || !video.videoHeight) return;
    captured = true;
    try {
      // Snapshot synchronously: playback can advance as soon as loadeddata returns.
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
      const width = canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      const height = canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      canvas.getContext('2d').drawImage(video, 0, 0, width, height);
      let blob = await encode(canvas, 0.92);
      if (disposed) return;
      const fits = image => prefix.length + 4 * Math.ceil(image.size / 3) <= maxData;
      if (!fits(blob)) blob = await encode(canvas, 0.86);
      if (disposed) return;
      if (fits(blob)) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        if (disposed) return;
        let binary = '';
        for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
        remember(key, { url, data: prefix + btoa(binary), quality: 2, width, height }, report);
      }
      await store.savePoster(blob);
    } catch (error) {
      if (!disposed) report('Cannot capture or save video preview', error);
    }
  }

  function reveal() {
    visible = false;
    if (previous && container.style.backgroundImage === painted) Object.assign(container.style, previous);
    previous = null;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }

  return { capture, reveal, dispose() { disposed = true; reveal(); } };
}
