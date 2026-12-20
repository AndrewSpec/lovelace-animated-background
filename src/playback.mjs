const FRAME_INTERVAL = 1000 / 30;
const MAX_EDGE = 1280;

function surface(tag) {
  const element = document.createElement(tag);
  Object.assign(element.style, {
    position: 'absolute', inset: '0', width: '100%', height: '100%',
    objectFit: 'cover', pointerEvents: 'none', visibility: 'hidden',
  });
  return element;
}

export function playMedia(container, scene, store, preview, report) {
  const controller = new AbortController();
  const { signal } = controller;
  const image = scene.kind === 'image';
  const output = surface(image ? 'img' : 'canvas');
  const context = image ? null : output.getContext('2d');
  let video = null;
  let objectUrl = null;
  let cancelFrame = null;
  let lastDraw = -Infinity;
  let drawFailed = false;
  let captured = false;
  let revealed = false;

  function reveal() {
    output.style.visibility = 'visible';
    if (!revealed) {
      revealed = true;
      preview.reveal();
    }
  }

  function hide() {
    output.style.visibility = 'hidden';
    cancelFrame?.();
    cancelFrame = null;
    lastDraw = -Infinity;
  }

  function releaseDecoder() {
    hide();
    const old = video;
    video = null;
    if (old) {
      old.pause();
      old.removeAttribute('src');
      old.load();
      old.remove();
    }
    if (objectUrl !== null) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
  }

  function draw(decoder) {
    const { videoWidth: width, videoHeight: height } = decoder;
    if (decoder.readyState < 2 || !width || !height || decoder.seeking) return false;
    // Size once: resizing would erase the last good frame before a draw can fail.
    if (!revealed) {
      const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
      output.width = Math.max(1, Math.round(width * scale));
      output.height = Math.max(1, Math.round(height * scale));
    }
    context.drawImage(decoder, 0, 0, output.width, output.height);
    reveal();
    return true;
  }

  function schedule(decoder) {
    if (!context || cancelFrame || decoder !== video || signal.aborted) return;
    const native = typeof decoder.requestVideoFrameCallback === 'function';
    const cancel = () => {
      if (native) decoder.cancelVideoFrameCallback(id);
      else cancelAnimationFrame(id);
    };
    const tick = now => {
      if (signal.aborted || decoder !== video || cancelFrame !== cancel) return;
      cancelFrame = null;
      if (decoder.paused) return hide();
      if (now - lastDraw >= FRAME_INTERVAL - 0.001) {
        try {
          if (draw(decoder)) {
            lastDraw = now;
            drawFailed = false;
          }
        } catch (error) {
          // A decoder may temporarily lack a drawable frame during a loop.
          lastDraw = now;
          if (!drawFailed) report('Video frame rendering failed', error);
          drawFailed = true;
        }
      }
      schedule(decoder);
    };
    const id = native ? decoder.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
    cancelFrame = cancel;
  }

  function startDecoder() {
    const decoder = document.createElement('video');
    video = decoder;
    decoder.muted = true;
    decoder.playsInline = true;
    decoder.loop = true;
    decoder.preload = 'auto';
    decoder.style.display = 'none';
    const current = () => !signal.aborted && video === decoder;
    const on = (name, handler, once = false) => {
      decoder.addEventListener(name, () => { if (current()) handler(); }, { signal, once });
    };

    function rejected(error) {
      if (!current()) return;
      hide();
      report('Video playback rejected', error);
    }

    // A data-saving browser may wait for play() before decoding any frames.
    let requested = false;
    function begin() {
      if (requested || !current()) return;
      requested = true;
      try {
        decoder.play()?.catch(rejected);
      } catch (error) {
        rejected(error);
      }
    }
    const fallback = setTimeout(begin, 1200);
    signal.addEventListener('abort', () => clearTimeout(fallback), { once: true });
    on('loadeddata', () => {
      clearTimeout(fallback);
      if (!captured) {
        captured = true;
        try {
          preview.capture(decoder);
        } catch (error) {
          report('Preview capture failed', error);
        }
      }
      begin();
    }, true);
    on('playing', () => schedule(decoder));
    on('pause', hide);
    on('error', () => {
      const cached = objectUrl !== null;
      const error = decoder.error;
      releaseDecoder();
      report('Video loading failed', error);
      if (cached && !signal.aborted) {
        store.invalidate().catch(reason => {
          if (!signal.aborted) report('Video cache invalidation failed', reason);
        });
        startDecoder();
      }
    }, true);
    container.append(decoder);
    decoder.src = objectUrl ?? scene.url;
  }

  async function loadVideo() {
    try {
      const blob = await store.video();
      if (signal.aborted) return;
      if (blob) objectUrl = URL.createObjectURL(blob);
    } catch (error) {
      if (!signal.aborted) report('Video cache unavailable', error);
    }
    if (!signal.aborted) startDecoder();
  }

  container.append(output);
  if (image) {
    output.alt = '';
    output.addEventListener('load', reveal, { signal, once: true });
    output.addEventListener('error', error => {
      hide();
      report('Image loading failed', error);
    }, { signal });
    output.src = scene.url;
  } else {
    loadVideo();
  }

  return {
    update() {},
    dispose() {
      if (signal.aborted) return;
      controller.abort();
      releaseDecoder();
      if (image) output.removeAttribute('src');
      output.remove();
      preview.dispose();
    },
  };
}
