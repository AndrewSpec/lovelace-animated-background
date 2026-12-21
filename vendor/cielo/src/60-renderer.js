// WebGL host for the procedural sky shader.
// Renders a full-screen triangle at a scaled internal resolution and relies on compositor
// upscaling to keep fill-rate cost low. Cinema quality switches to WebGL 2, accumulating a
// reduced-resolution volumetric cloud pass in an RGBA16F history buffer before compositing.

const QUALITY = {
  lite: { scale: 0.25, steps: 12, light: 1, fps: 15, dpr: 1, fx: 1, out: { dpr: 1, maxPx: 800000 } },
  low: { scale: 0.34, steps: 16, light: 2, fps: 24, fx: 2, out: { dpr: 1, maxPx: 800000 } },
  medium: { scale: 0.5, steps: 26, light: 3, fps: 30, fx: 3 },
  high: { scale: 0.72, steps: 40, light: 4, fps: 60, fx: 4 },
  // cloud: cloud pass pixels per CSS pixel, whatever the screen density, up to maxCloudPx.
  cinema: { scale: 1, steps: 48, light: 5, fps: 30, dpr: 1.5, cloud: 0.75, maxCloudPx: 520000, fx: 5 },
};

// Chooses the low-resolution sky target and, for tiers with `out`, the output
// resolution of the precipitation composite pass. Exported only to the test
// harness through the vm wrapper in tests.
function resolveSizes(q, cssW, cssH, dpr) {
  const skyDpr = Math.min(dpr, q.dpr || 2);
  const skyW = Math.max(1, Math.round(cssW * skyDpr * q.scale));
  const skyH = Math.max(1, Math.round(cssH * skyDpr * q.scale));
  if (!q.out) {
    return { skyW, skyH, outW: skyW, outH: skyH, split: false, px: 1 / skyH };
  }
  const outDpr = Math.min(dpr, q.out.dpr || 1);
  let outW = Math.max(1, Math.round(cssW * outDpr));
  let outH = Math.max(1, Math.round(cssH * outDpr));
  if (outW * outH > q.out.maxPx) {
    const k = Math.sqrt(q.out.maxPx / (outW * outH));
    outW = Math.max(1, Math.round(outW * k));
    outH = Math.max(1, Math.round(outH * k));
  }
  // Particle sizes follow CSS pixels, with a floor of one output pixel so the
  // thinnest layer does not alias away when the pixel budget shrinks the pass.
  return { skyW, skyH, outW, outH, split: true, px: 1 / Math.min(cssH, outH) };
}

// Temporal blend factor for cinema cloud history (0.86 corresponds to ~7-frame exponential decay).
const CLOUD_HISTORY = 0.86;

function halton(i, base) {
  let f = 1;
  let r = 0;
  while (i > 0) {
    f /= base;
    r += f * (i % base);
    i = Math.floor(i / base);
  }
  return r;
}

class SkyRenderer {
  // Request WebGL 2 via options.webgl2 for cinema mode. Because a canvas locks in its
  // first context type permanently, the card selects this option before construction.
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.wantGL2 = !!options.webgl2;
    this._onLostCb = options.onLost || null;
    this._onRestoredCb = options.onRestored || null;
    this.failed = false;
    this.lost = false;
    this.quality = null;
    this._onLost = (ev) => {
      ev.preventDefault();
      this.lost = true;
      this._onLostCb?.();
    };
    this._onRestored = () => {
      this.lost = false;
      this._setup();
      const q = this.requested;
      this.quality = null;
      if (q) this.setQuality(q);
      this._onRestoredCb?.();
    };
    canvas.addEventListener("webglcontextlost", this._onLost);
    canvas.addEventListener("webglcontextrestored", this._onRestored);
    this._setup();
  }

  _setup() {
    const opts = {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: "low-power",
    };
    const types = this.wantGL2 ? ["webgl2", "webgl"] : ["webgl"];
    const open = (extra) => {
      for (const type of types) {
        let ctx = null;
        try {
          ctx = this.canvas.getContext(type, { ...opts, ...extra });
        } catch (e) {
          ctx = null;
        }
        if (ctx) return ctx;
      }
      return null;
    };
    // Probe for hardware acceleration first. When only a software renderer is available
    // (e.g. VMs or unaccelerated kiosks), fall back to a regular context and still-frame mode.
    let gl = open({ failIfMajorPerformanceCaveat: true });
    this.software = !gl;
    if (!gl) gl = open({});
    if (gl && !this.software) {
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      const name = String((info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || "");
      this.software = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
    }
    if (!gl) {
      this.failed = true;
      return;
    }
    this.gl = gl;
    this.gl2 = typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;
    // Cinema renders its history in RGBA16F, which needs a float/half-float color buffer extension.
    this.cinemaOK = this.gl2 && !this.software && !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    this.program = null;
    this.cloud = null;
    this.skyProgram = null;
    this.compProgram = null;
    this.blurProgram = null;
    this.skyTex = null;
    this.skyFbo = null;
    this.blurTex = null;
    this.blurFbo = null;
    this.skyW = this.skyH = 0;
    this.split = false;
    this._splitUnsupported = false;
    this.px = 0;
    this.shapeTex = this.detailTex = null;
    this.fbo = null;
    this.hist = null;
    this.histW = this.histH = 0;
    this.histIdx = 0;
    this._frameNo = 0;
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.texture = this._noiseTexture(gl);
  }

  // Packs two z-shifted copies of deterministic 256x256 noise into R and G so the
  // fragment shader can evaluate 3D value noise in a single bilinear lookup.
  _noiseTexture(gl) {
    const size = 256;
    const rnd = mulberry32(20261215);
    const r = new Uint8Array(size * size);
    for (let i = 0; i < r.length; i++) r[i] = (rnd() * 256) | 0;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        const j = ((y - 17) & 255) * size + ((x - 37) & 255);
        data[i * 4] = r[i];
        data[i * 4 + 1] = r[j];
        data[i * 4 + 2] = 0;
        data[i * 4 + 3] = 255;
      }
    }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    return tex;
  }

  // Cinema falls back to high when the context cannot run it; `quality` holds the tier in use.
  setQuality(name) {
    if (this.failed) return;
    this.requested = name;
    if (name === "cinema" && !this.cinemaOK) name = "high";
    if (this.quality === name) return;
    this.quality = name;
    this._compile(name);
  }

  _compile(name) {
    const gl = this.gl;
    if (!gl || gl.isContextLost()) return;
    const q = QUALITY[name] || QUALITY.medium;
    let defines = `#define STEPS ${q.steps}\n#define LSTEPS ${q.light}\n`;
    if (q.cloud) defines += "#define CLOUD_TEX\n#define SHAFT_STEPS 16\n";
    const main = this._program(SKY_VERT, defines + SKY_FRAG);
    let cloud = null;
    if (main && q.cloud) {
      cloud = this._program(SKY_VERT3, `#version 300 es\n${defines}${CLOUD_HEAD}${SKY_COMMON}${CLOUD_PASS}`);
      if (!cloud || !this._bakeNoise()) {
        console.warn("Cielo: cinema quality is not available here, using high");
        gl.deleteProgram(main.prog);
        if (cloud) gl.deleteProgram(cloud.prog);
        this.cinemaOK = false;
        this.quality = "high";
        this._compile("high");
        return;
      }
    }
    if (!main) {
      this.failed = true;
      return;
    }
    // Tiers with `out` run a reduced-resolution sky pass and a full-resolution
    // precipitation composite. Both programs use the same shader source with a
    // define selecting the pass; if either fails to compile, keep the legacy
    // single pass for this context.
    let sky = null;
    let comp = null;
    let blur = null;
    if (q.out && !this._splitUnsupported) {
      sky = this._program(SKY_VERT, defines + "#define SKY_ONLY\n" + SKY_FRAG);
      comp = sky ? this._program(SKY_VERT, defines + "#define COMPOSITE\n" + SKY_FRAG) : null;
      blur = comp ? this._program(SKY_VERT, SKY_BLUR_FRAG) : null;
      if (!sky || !comp) {
        if (sky) gl.deleteProgram(sky.prog);
        if (comp) gl.deleteProgram(comp.prog);
        if (blur) gl.deleteProgram(blur.prog);
        sky = comp = blur = null;
        this._splitUnsupported = true;
        console.warn("Cielo: precipitation composite shader unavailable, using single pass");
      }
    }
    if (this.program) gl.deleteProgram(this.program);
    if (this.cloud) gl.deleteProgram(this.cloud.prog);
    if (this.skyProgram) gl.deleteProgram(this.skyProgram);
    if (this.compProgram) gl.deleteProgram(this.compProgram);
    if (this.blurProgram) gl.deleteProgram(this.blurProgram);
    this.program = main.prog;
    this.u = main.u;
    this.cloud = cloud;
    this.skyProgram = sky ? sky.prog : null;
    this.skyU = sky ? sky.u : null;
    this.compProgram = comp ? comp.prog : null;
    this.compU = comp ? comp.u : null;
    this.blurProgram = blur ? blur.prog : null;
    this.blurU = blur ? blur.u : null;
    this.split = !!sky;
    this._reset = true;
    if (!cloud) this._dropHistory();
  }

  _program(vsSrc, fsSrc) {
    const gl = this.gl;
    const vs = this._shader(gl.VERTEX_SHADER, vsSrc);
    const fs = vs && this._shader(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, "aPos");
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn("Cielo: sky program did not link", gl.getProgramInfoLog(prog));
      gl.deleteProgram(prog);
      return null;
    }
    const u = {};
    const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(prog, i);
      const name = info.name.replace(/\[0\]$/, "");
      u[name] = gl.getUniformLocation(prog, info.name);
    }
    return { prog, u };
  }

  _shader(type, src) {
    const gl = this.gl;
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.warn("Cielo: sky shader did not compile", gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  _bindQuad() {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }

  // Bakes tileable 3D shape (128^3 RGBA8) and detail (64^3 mipmapped RGBA8) volumes once
  // per WebGL 2 context (~9 MB VRAM total), rendering one z-slice per draw call.
  _bakeNoise() {
    if (this.shapeTex) return true;
    const gl = this.gl;
    const bake = this._program(SKY_VERT3, NOISE_BAKE);
    if (!bake) return false;
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.useProgram(bake.prog);
    this._bindQuad();
    let ok = true;
    const make = (size, kind, mips) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_3D, tex);
      gl.texStorage3D(gl.TEXTURE_3D, mips ? Math.log2(size) + 1 : 1, gl.RGBA8, size, size, size);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, wrap, gl.REPEAT);
      gl.viewport(0, 0, size, size);
      gl.uniform1f(bake.u.uKind, kind);
      gl.uniform1f(bake.u.uSize, size);
      for (let z = 0; z < size && ok; z++) {
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, z);
        if (z === 0) ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        gl.uniform1f(bake.u.uZ, (z + 0.5) / size);
        if (ok) {
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          if ((z & 15) === 15) gl.flush();
        }
      }
      if (ok && mips) gl.generateMipmap(gl.TEXTURE_3D);
      return tex;
    };
    const shape = make(128, 0, false);
    const detail = ok ? make(64, 1, true) : null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    gl.deleteProgram(bake.prog);
    if (!ok) {
      gl.deleteTexture(shape);
      if (detail) gl.deleteTexture(detail);
      return false;
    }
    this.shapeTex = shape;
    this.detailTex = detail;
    return true;
  }

  // Allocates ping-pong RGBA16F history targets at cloud pass resolution.
  _sizeClouds(w, h) {
    if (this.hist && this.histW === w && this.histH === h) return true;
    const gl = this.gl;
    this._dropHistory();
    const make = () => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    };
    this.hist = [make(), make()];
    this.fbo = gl.createFramebuffer();
    // Explicitly zero both RGBA16F ping-pong targets to prevent driver-dependent garbage.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    let ok = true;
    for (const tex of this.hist) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) ok = false;
      else gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) {
      this._dropHistory();
      return false;
    }
    this.histW = w;
    this.histH = h;
    this.histIdx = 0;
    this._reset = true;
    return true;
  }

  _dropHistory() {
    const gl = this.gl;
    if (!gl) return;
    if (this.hist) for (const t of this.hist) gl.deleteTexture(t);
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    this.hist = null;
    this.fbo = null;
    this.histW = this.histH = 0;
  }

  resize(cssW, cssH) {
    if (this.failed) return;
    const q = QUALITY[this.quality] || QUALITY.medium;
    const size = resolveSizes(q, cssW, cssH, window.devicePixelRatio || 1);
    this.cssW = cssW;
    this.cssH = cssH;
    let w = size.skyW;
    let h = size.skyH;
    this.px = 1 / h;
    if (size.split && this.split) {
      if (this._sizeSky(size.skyW, size.skyH)) {
        w = size.outW;
        h = size.outH;
        this.px = size.px;
      } else {
        // A complete WebGL 1 framebuffer is required for the two-pass path.
        // Without one, keep the legacy single pass at the sky resolution.
        this.split = false;
        this._splitUnsupported = true;
        const gl = this.gl;
        if (gl) {
          if (this.skyProgram) gl.deleteProgram(this.skyProgram);
          if (this.compProgram) gl.deleteProgram(this.compProgram);
          if (this.blurProgram) gl.deleteProgram(this.blurProgram);
        }
        this.skyProgram = this.compProgram = this.blurProgram = null;
        this.skyU = this.compU = this.blurU = null;
      }
    }
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  _dropSky() {
    const gl = this.gl;
    if (gl) {
      if (this.skyTex) gl.deleteTexture(this.skyTex);
      if (this.blurTex) gl.deleteTexture(this.blurTex);
      if (this.skyFbo) gl.deleteFramebuffer(this.skyFbo);
      if (this.blurFbo) gl.deleteFramebuffer(this.blurFbo);
    }
    this.skyTex = this.blurTex = null;
    this.skyFbo = this.blurFbo = null;
    this.skyW = this.skyH = 0;
  }

  _sizeSky(w, h) {
    if (this.skyFbo && this.skyTex && this.blurFbo && this.blurTex && this.skyW === w && this.skyH === h) return true;
    const gl = this.gl;
    if (!gl) return false;
    this._dropSky();
    const make = () => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!ok) {
        gl.deleteFramebuffer(fbo);
        gl.deleteTexture(tex);
        return null;
      }
      return { tex, fbo };
    };
    const a = make();
    const b = a ? make() : null;
    if (!a || !b) {
      if (a) {
        gl.deleteTexture(a.tex);
        gl.deleteFramebuffer(a.fbo);
      }
      if (b) {
        gl.deleteTexture(b.tex);
        gl.deleteFramebuffer(b.fbo);
      }
      return false;
    }
    this.skyTex = a.tex;
    this.skyFbo = a.fbo;
    this.blurTex = b.tex;
    this.blurFbo = b.fbo;
    this.skyW = w;
    this.skyH = h;
    return true;
  }

  _uniforms(u, s, v, w, h, px) {
    const gl = this.gl;
    const f1 = (name, x) => u[name] && gl.uniform1f(u[name], x);
    const f2 = (name, x, y) => u[name] && gl.uniform2f(u[name], x, y);
    const f3 = (name, a) => u[name] && gl.uniform3f(u[name], a[0], a[1], a[2]);
    f2("uRes", w, h);
    f1("uPx", px === undefined ? 1 / h : px);
    f1("uTime", v.time);
    for (const k of SKY_VEC3) f3(`u${k[0].toUpperCase()}${k.slice(1)}`, s[k]);
    for (const k of SKY_FLOAT) f1(`u${k[0].toUpperCase()}${k.slice(1)}`, s[k]);
    f1("uMoonPhase", s.moonPhase);
    f2("uWind", v.wind[0], v.wind[1]);
    f1("uSlant", s.slant);
    f1("uFlash", v.flash);
    f1("uFlashAz", v.flashAz);
    f1("uBolt", v.bolt);
    f1("uBoltSeed", v.boltSeed);
    f1("uHfov", v.hfov);
    f1("uHMin", v.hMin);
    f1("uHMax", v.hMax);
    f1("uFront", v.front);
    f1("uRainLayers", v.rainLayers === undefined ? 3 : v.rainLayers);
    f1("uSnowLayers", v.snowLayers === undefined ? 3 : v.snowLayers);
    f1("uHailLayers", v.hailLayers === undefined ? 2 : v.hailLayers);
    f2("uPar", v.par[0], v.par[1]);
    f1("uScenery", v.scenery);
    const q = QUALITY[this.quality] || QUALITY.lite;
    f1("uFx", v.fx === undefined ? q.fx : v.fx);
    if (u.uLayerA && v.layerA && gl.uniform4fv) gl.uniform4fv(u.uLayerA, v.layerA);
    if (u.uLayerB && v.layerB && gl.uniform4fv) gl.uniform4fv(u.uLayerB, v.layerB);
    f1("uLayerCount", v.layerCount === undefined ? 0 : v.layerCount);
    f1("uSurface", v.surface === undefined ? 0 : v.surface);
    f3("uSceneTint", v.sceneTint || [1, 1, 1]);
  }

  // Cinema cloud pass. Static snapshots (v.snap) average eight Halton-jittered passes for
  // clean noise-free output; animation accumulates one reprojected pass per frame and
  // lowers history weight automatically while scrubbing or transitioning weather states.
  _drawClouds(s, v, w, h) {
    const gl = this.gl;
    const q = QUALITY[this.quality];
    let cw = Math.max(1, Math.round((this.cssW || w) * q.cloud));
    let ch = Math.max(1, Math.round((this.cssH || h) * q.cloud));
    // Cap offscreen cloud pixel count so large kiosk displays stay smooth at 30 FPS.
    if (q.maxCloudPx && cw * ch > q.maxCloudPx) {
      const k = Math.sqrt(q.maxCloudPx / (cw * ch));
      cw = Math.max(1, Math.round(cw * k));
      ch = Math.max(1, Math.round(ch * k));
    }
    if (!this._sizeClouds(cw, ch)) {
      console.warn("Cielo: cinema cloud framebuffer is unsupported here, using high");
      this.cinemaOK = false;
      this.quality = "high";
      this._compile("high");
      return false;
    }
    const view = `${v.hfov}|${v.hMin}|${v.hMax}`;
    if (view !== this._view) {
      this._view = view;
      this._reset = true;
    }
    const fresh = this._reset || v.snap || !this._prevWind;
    const wrap = (d) => (d > 2048 ? d - 4096 : d < -2048 ? d + 4096 : d);
    const dw = fresh ? [0, 0] : [wrap(v.wind[0] - this._prevWind[0]), wrap(v.wind[1] - this._prevWind[1])];
    const pp = fresh ? v.par : this._prevPar;
    // Detect rapid sky transitions (scrubbing or condition swaps) to suppress temporal ghosting.
    let histWeight = CLOUD_HISTORY;
    if (!fresh && this._prevSky) {
      const delta =
        Math.abs(s.cover - this._prevSky.cover) * 8 +
        Math.abs(s.dark - this._prevSky.dark) * 6 +
        Math.abs(Math.asin(clamp(s.sunDir[1], -1, 1)) - this._prevSky.sunAlt) * 23;
      if (delta > 0.02) histWeight = Math.max(0.25, CLOUD_HISTORY * Math.exp(-delta * 1.4));
    }
    const c = this.cloud;
    const u = c.u;
    gl.useProgram(c.prog);
    this._bindQuad();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, this.shapeTex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_3D, this.detailTex);
    if (u.uNoise) gl.uniform1i(u.uNoise, 0);
    if (u.uShape) gl.uniform1i(u.uShape, 1);
    if (u.uDetail) gl.uniform1i(u.uDetail, 2);
    if (u.uHistory) gl.uniform1i(u.uHistory, 3);
    this._uniforms(u, s, v, cw, ch);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, cw, ch);
    const passes = v.snap ? 8 : 1;
    for (let i = 0; i < passes; i++) {
      const src = this.hist[this.histIdx];
      const dst = this.hist[1 - this.histIdx];
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dst, 0);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, src);
      this._frameNo = (this._frameNo + 1) % 4096;
      const k = (this._frameNo % 16) + 1;
      // Apply Halton sub-pixel XY jitter only on multi-pass static snapshots; live animation
      // uses ray-depth golden-ratio jitter so screen-space cloud edges never wobble.
      const jx = v.snap ? halton(k, 2) - 0.5 : 0;
      const jy = v.snap ? halton(k, 3) - 0.5 : 0;
      gl.uniform2f(u.uJitter, jx, jy);
      if (u.uFrame) gl.uniform1f(u.uFrame, this._frameNo % 64);
      gl.uniform2f(u.uWindDelta, i ? 0 : dw[0], i ? 0 : dw[1]);
      gl.uniform2f(u.uPrevPar, (i ? v.par : pp)[0], (i ? v.par : pp)[1]);
      gl.uniform1f(u.uBlend, i === 0 && fresh ? 0 : v.snap ? i / (i + 1) : histWeight);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.histIdx = 1 - this.histIdx;
    }
    this._reset = false;
    this._prevPar = [v.par[0], v.par[1]];
    this._prevWind = [v.wind[0], v.wind[1]];
    // altDeg is not interpolated per frame, so the sun altitude comes from sunDir.
    this._prevSky = { cover: s.cover, dark: s.dark, sunAlt: Math.asin(clamp(s.sunDir[1], -1, 1)) };
  }

  _drawSplit(s, v, w, h) {
    const gl = this.gl;
    // Pass 1: low-resolution sky into the offscreen target.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.skyFbo);
    gl.viewport(0, 0, this.skyW, this.skyH);
    gl.useProgram(this.skyProgram);
    this._bindQuad();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    if (this.skyU.uNoise) gl.uniform1i(this.skyU.uNoise, 0);
    this._uniforms(this.skyU, s, v, this.skyW, this.skyH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // Pass 2-3: separable Gaussian over the sky target. This smooths the
    // low-resolution raymarch jitter before the composite upsamples it.
    if (this.blurProgram && this.blurFbo && this.blurTex) {
      gl.useProgram(this.blurProgram);
      this._bindQuad();
      gl.viewport(0, 0, this.skyW, this.skyH);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.skyTex);
      if (this.blurU.uTex) gl.uniform1i(this.blurU.uTex, 0);
      if (this.blurU.uRes) gl.uniform2f(this.blurU.uRes, this.skyW, this.skyH);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFbo);
      if (this.blurU.uDir) gl.uniform2f(this.blurU.uDir, 1 / this.skyW, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.skyFbo);
      gl.bindTexture(gl.TEXTURE_2D, this.blurTex);
      if (this.blurU.uDir) gl.uniform2f(this.blurU.uDir, 0, 1 / this.skyH);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    // Pass 4: composite precipitation at the output resolution.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.compProgram);
    this._bindQuad();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.skyTex);
    if (this.compU.uSky) gl.uniform1i(this.compU.uSky, 0);
    this._uniforms(this.compU, s, v, w, h, this.px);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Uploads smoothed sky state `s` and per-frame view/animation state `v`, then renders.
  draw(s, v) {
    const gl = this.gl;
    if (this.failed || this.lost || !gl || !this.program || gl.isContextLost()) return;
    const w = this.canvas.width;
    const h = this.canvas.height;
    if (this.cloud && this._drawClouds(s, v, w, h) === false) {
      if (this.failed || !this.program) return;
    }
    if (this.split && this.skyProgram && this.compProgram && this.skyFbo && this.skyTex) {
      this._drawSplit(s, v, w, h);
      return;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.program);
    this._bindQuad();
    const u = this.u;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    if (u.uNoise) gl.uniform1i(u.uNoise, 0);
    if (this.cloud && u.uClouds) {
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.hist[this.histIdx]);
      gl.uniform1i(u.uClouds, 3);
    }
    this._uniforms(u, s, v, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose() {
    this.canvas.removeEventListener("webglcontextlost", this._onLost);
    this.canvas.removeEventListener("webglcontextrestored", this._onRestored);
    const gl = this.gl;
    if (gl && !gl.isContextLost()) {
      if (this.program) gl.deleteProgram(this.program);
      if (this.cloud) gl.deleteProgram(this.cloud.prog);
      if (this.skyProgram) gl.deleteProgram(this.skyProgram);
      if (this.compProgram) gl.deleteProgram(this.compProgram);
      if (this.blurProgram) gl.deleteProgram(this.blurProgram);
      this._dropSky();
      if (this.texture) gl.deleteTexture(this.texture);
      if (this.shapeTex) gl.deleteTexture(this.shapeTex);
      if (this.detailTex) gl.deleteTexture(this.detailTex);
      this._dropHistory();
      if (this.buffer) gl.deleteBuffer(this.buffer);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
    this.gl = null;
    this.failed = true;
  }
}
