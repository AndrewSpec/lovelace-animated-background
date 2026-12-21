// Single-pass procedural sky fragment shader (WebGL 1 / GLSL ES 1.00).
// Renders the atmospheric gradient, celestial bodies, raymarched volumetric clouds,
// lightning, layered parallax terrain with aerial perspective, fog, and precipitation.
// Raymarch sample counts (STEPS, LSTEPS) are injected as #define directives at compile time.
// With CLOUD_TEX defined (cinema tier) the clouds come from the accumulated cloud pass in
// 55-cinema.js instead of the inline raymarch, and light shafts are added on top.

const SKY_VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

// Separable 5-tap Gaussian used to smooth the low-resolution sky target before
// it is upsampled by the precipitation composite pass. Keeps the sky target at
// its cheap size while removing the per-pixel ray-march jitter pattern.
const SKY_BLUR_FRAG = `
precision highp float;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform vec2 uDir;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec4 c = texture2D(uTex, uv) * 0.375;
  c += (texture2D(uTex, uv + uDir) + texture2D(uTex, uv - uDir)) * 0.25;
  c += (texture2D(uTex, uv + uDir * 2.0) + texture2D(uTex, uv - uDir * 2.0)) * 0.0625;
  gl_FragColor = c;
}
`;

const SKY_PRECISION = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;

// Uniforms and helpers shared by the sky shader and the cinema cloud pass.
const SKY_COMMON = `
uniform vec2 uRes;
uniform float uTime;
uniform sampler2D uNoise;
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec3 uLightDir;
uniform vec3 uLightCol;
uniform vec3 uSunCol;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGlow;
uniform vec3 uAmbTop;
uniform vec3 uAmbBot;
uniform vec3 uRidge;
uniform float uSunset;
uniform float uSunVis;
uniform float uMoonVis;
uniform float uMoonPhase;
uniform float uMoonFrac;
uniform float uNight;
uniform float uCover;
uniform float uDark;
uniform float uRain;
uniform float uSnow;
uniform float uHail;
uniform float uRainLayers;
uniform float uSnowLayers;
uniform float uHailLayers;
uniform float uFog;
uniform float uHaze;
uniform float uExposure;
uniform vec2 uWind;
uniform float uSlant;
uniform float uFlash;
uniform float uFlashAz;
uniform float uBolt;
uniform float uBoltSeed;
uniform float uHfov;
uniform float uHMin;
uniform float uHMax;
uniform float uFront;
uniform vec2 uPar;
uniform float uScenery;
uniform vec4 uLayerA[4];
uniform vec4 uLayerB[4];
uniform float uLayerCount;
uniform float uSurface;
uniform vec3 uSceneTint;
uniform float uFx;
uniform float uCloudType;
uniform float uAurora;
uniform float uMeteors;
uniform float uRainbow;
uniform float uHalo;
uniform float uBirds;
uniform float uPuddles;
uniform float uWindowDrops;
uniform float uMist;
uniform float uSeason;
uniform float uSeasonMode;
uniform float uWindEffects;
uniform float uSnowCover;
uniform float uHeatShimmer;
// Inverse reference height used for screen-space precipitation widths. The
// single-pass shader passes 1/uRes.y; the two-pass renderer passes a CSS-pixel
// reference so drops stay thin when the sky is rendered at a reduced size.
uniform float uPx;
#ifdef COMPOSITE
uniform sampler2D uSky;
#endif

// Cloud slab altitude bounds [CB, CT] and maximum raymarch distance in world units.
const float CB = 1.0;
const float CT = 2.6;
const float TMAX = 44.0;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Single-lookup 3D value noise using a 256x256 RG noise atlas where G stores R shifted
// by (37, 17), encoding adjacent z-slices for hardware bilinear interpolation.
float noise3(vec3 x) {
  vec3 p = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  vec2 uv = (p.xy + vec2(37.0, 17.0) * p.z) + f.xy;
  vec2 rg = texture2D(uNoise, (uv + 0.5) / 256.0).yx;
  return mix(rg.x, rg.y, f.z);
}

float noise1(float x) {
  float i = floor(x);
  float f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(hash11(i), hash11(i + 1.0), f);
}

// 5-octave 1D fBM normalized to [0, 1]; ridged blends between rolling hills and sharp peaks.
float terrain(float x, float ridged) {
  float s = 0.0;
  float a = 0.5;
  float f = 1.0;
  for (int i = 0; i < 5; i++) {
    float n = noise1(x * f + float(i) * 17.31);
    n = mix(n, 1.0 - abs(2.0 * n - 1.0), ridged);
    s += a * n;
    a *= 0.5;
    f *= 2.13;
  }
  return s / 0.96875;
}

// Scene layer silhouettes. Every kind returns 0..1 and is evaluated in a fixed
// four-slot loop so switching scenery only changes uniforms.
float duneShape(float x) {
  float n = terrain(x, 0.0);
  return clamp(0.55 * n + 0.45 * (0.5 + 0.5 * sin(x * 2.1 + n * 5.0)), 0.0, 1.0);
}
float mesaShape(float x) {
  float m = terrain(x, 0.5);
  float t = floor(m * 5.0) / 5.0;
  return clamp(mix(t, m, 0.3) + 0.08 * sin(x * 3.0 + m * 2.0), 0.0, 1.0);
}
float coniferShape(float x) {
  float n = terrain(x, 0.4);
  float cell = floor(x * 4.0);
  float f = fract(x * 4.0);
  float cone = 1.0 - abs(f * 2.0 - 1.0);
  float h = 0.55 + 0.45 * hash11(cell + 3.1);
  float spike = cone * h * (0.7 + 0.3 * hash11(cell + 8.7));
  return clamp(0.22 + 0.55 * n + 0.23 * spike, 0.0, 1.0);
}
float cityShape(float x) {
  float cell = floor(x * 3.0);
  float f = fract(x * 3.0);
  float h = 0.35 + 0.65 * hash11(cell * 1.7 + 4.0);
  float roof = smoothstep(0.0, 0.08, f) * (1.0 - smoothstep(0.92, 1.0, f));
  return clamp(h * roof + 0.06 * noise1(x * 18.0), 0.0, 1.0);
}
float acaciaShape(float x) {
  float cell = floor(x * 2.4);
  float f = fract(x * 2.4) - 0.5;
  float h = 0.45 + 0.4 * hash11(cell + 5.2);
  float trunk = (1.0 - smoothstep(0.03, 0.07, abs(f))) * 0.45;
  float canopy = (1.0 - smoothstep(0.08, 0.42, abs(f))) * (0.85 - 0.5 * f * f) * h;
  return clamp(max(trunk, canopy) + 0.08 * noise1(x * 9.0), 0.0, 1.0);
}
float layerShape(float x, float kind, float ridged) {
  if (kind < 0.5) return terrain(x, ridged);
  if (kind < 1.5) return duneShape(x);
  if (kind < 2.5) return mesaShape(x);
  if (kind < 3.5) return coniferShape(x);
  if (kind < 4.5) return cityShape(x);
  return acaciaShape(x);
}

// Guarded 2D normalization that avoids NaN on degenerate zero-length horizontal projections.
vec2 safeNorm2(vec2 v) {
  float l = length(v);
  return l > 1e-5 ? v / l : vec2(0.0, 1.0);
}

// Henyey-Greenstein phase function for forward and backward cloud scattering.
float hg(float mu, float g) {
  float g2 = g * g;
  float denom = max(1.0 + g2 - 2.0 * g * clamp(mu, -1.0, 1.0), 1e-4);
  return (1.0 - g2) / (denom * sqrt(denom));
}

// Gaussian bump used by halo/rainbow arcs (safe for negative offsets).
float gauss(float x, float c, float w) {
  float t = (x - c) / w;
  return exp(-t * t);
}

// Exponential shoulder compressor above 0.8 linear to prevent harsh highlight clipping.
vec3 softClip(vec3 c) {
  vec3 hi = 1.0 - 0.2 * exp(-(c - 0.8) / 0.2);
  return mix(c, hi, step(0.8, c));
}

// Sky dome

// Evaluates background sky radiance. Setting sharp = 0 omits the tight solar corona
// so horizon samples reused for haze and fog do not stretch into a vertical glare band.
vec3 skyColor(vec3 rd, float sharp) {
  float y = clamp(rd.y, 0.0, 1.0);
  float hy = 1.0 - y;
  float hy2 = hy * hy;
  vec3 c = mix(uZenith, uHorizon, hy2 * hy2 * hy);
  float mu = clamp(dot(rd, uSunDir), 0.0, 1.0);
  if (mu > 0.0001) {
    float mu2 = mu * mu;
    float mu4 = mu2 * mu2;
    c += uGlow * (0.18 * mu4 + sharp * (0.45 * pow(mu, 32.0) + 1.2 * pow(mu, 512.0)));
  }
  if (uSunset > 0.001) {
    vec2 a = safeNorm2(rd.xz);
    vec2 b = safeNorm2(uSunDir.xz);
    float side = clamp(dot(a, b) * 0.5 + 0.5, 0.0, 1.0);
    if (side > 0.0001) c += uGlow * uSunset * pow(side, 2.5) * exp(-y * 9.0) * 0.9;
  }
  if (uMoonVis > 0.001 && uMoonFrac > 0.001) {
    float mm = clamp(dot(rd, uMoonDir), 0.0, 1.0);
    if (mm > 0.0001) c += vec3(0.5, 0.58, 0.75) * uMoonVis * uMoonFrac * (0.02 * pow(mm, 8.0) + 0.07 * pow(mm, 220.0));
  }
  if (rd.y < 0.0) c = mix(uHorizon, uHorizon * 0.55, clamp(-rd.y * 5.0, 0.0, 1.0));
  return c;
}
`;

const SKY_FRAG =
  SKY_PRECISION +
  SKY_COMMON +
  `
vec3 starField(float az, float hh) {
  vec2 g = vec2(az, hh) * 62.0;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float r = hash12(id);
  if (r > 0.075) return vec3(0.0);
  vec2 o = (vec2(hash12(id + 7.13), hash12(id + 3.71)) - 0.5) * 0.7;
  float pxPerCell = uRes.x / (uHfov * 62.0);
  float d = length(f - o) * pxPerCell;
  float b = hash12(id + 11.9);
  b = pow(b, 6.0) * 1.6 + 0.05;
  float tw = 0.7 + 0.3 * sin(uTime * (1.3 + r * 30.0) + r * 600.0);
  float s = (1.0 - smoothstep(0.0, 0.55 + b * 0.5, d)) * b * tw;
  vec3 c = mix(vec3(1.0, 0.86, 0.72), vec3(0.75, 0.84, 1.0), hash12(id + 5.3));
  return c * s;
}

vec3 milkyWay(float az, float hh) {
  float center = 0.32 + 0.28 * sin(az * 0.7 + 1.3);
  float band = exp(-pow((hh - center) / 0.13, 2.0));
  float n = noise3(vec3(az * 5.0, hh * 7.0, 2.0)) * 0.6 + noise3(vec3(az * 13.0, hh * 15.0, 5.0)) * 0.4;
  return vec3(0.75, 0.8, 1.0) * band * smoothstep(0.35, 0.8, n) * 0.022;
}

vec3 moonDisc(vec3 rd) {
  vec3 m = uMoonDir;
  if (dot(rd, m) < 0.9) return vec3(0.0);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), m));
  vec3 up = cross(m, right);
  float R = 0.038;
  vec2 q = vec2(dot(rd, right), dot(rd, up)) / R;
  float d = length(q);
  if (d > 1.1) return vec3(0.0);
  float z = sqrt(max(1.0 - d * d, 0.0));
  vec3 n = vec3(q, z);
  vec3 L = vec3(sin(uMoonPhase), 0.0, -cos(uMoonPhase));
  float lit = smoothstep(-0.06, 0.12, dot(n, L));
  float maria = noise3(vec3(q * 2.2 + 4.0, 3.0)) * 0.6 + noise3(vec3(q * 5.0 + 9.0, 7.0)) * 0.4;
  float tex = 0.7 + 0.3 * smoothstep(0.62, 0.38, maria);
  float edge = 1.0 - smoothstep(0.94, 1.0, d);
  return vec3(1.0, 0.96, 0.88) * (lit * tex * 1.3 + 0.03) * edge;
}

#ifndef CLOUD_TEX
// Volumetric clouds

float cloudField(vec3 q) {
  return noise3(q) * 0.52 + noise3(q * 2.07 + vec3(3.1, 1.7, 8.3)) * 0.3 + noise3(q * 4.33 + vec3(7.2, 4.1, 2.9)) * 0.18;
}

float density(vec3 p, float detail) {
  float h = (p.y - CB) / (CT - CB);
  if (h <= 0.0 || h >= 1.0) return 0.0;
  vec3 q = p * 0.45;
  if (uCloudType > 1.5) { q.x *= 0.35; q.z *= 1.8; }
  q.xz += uWind;
  q.y -= uTime * 0.01;
  float n = cloudField(q);
  float thr = mix(0.8, 0.27, uCover);
  float top = mix(0.6, 1.0, uCover * uCover);
  if (uCloudType > 0.5 && uCloudType < 1.5) { top *= 0.55; thr = mix(0.65, 0.3, uCover); }
  if (uCloudType > 1.5) { thr = mix(0.66, 0.4, uCover); top = mix(0.5, 0.85, uCover); }
  float prof = smoothstep(0.0, 0.14, h) * (1.0 - smoothstep(top * 0.45, top, h));
  float d = n - thr - (1.0 - prof) * 0.3;
  if (d <= 0.0) return 0.0;
  if (detail > 0.5) {
    float e = noise3(q * 6.1 + vec3(0.0, uTime * 0.05, 0.0)) * 0.62 + noise3(q * 13.7) * 0.38;
    d -= e * 0.085 * (1.0 + h);
    if (d <= 0.0) return 0.0;
  }
  if (uCloudType > 1.5) return min(d * 2.4, 0.6);
  return min(d * 5.0, 1.0);
}

float lightDepth(vec3 p) {
  float od = 0.0;
  for (int j = 0; j < LSTEPS; j++) {
    float s = (float(j) + 0.5) / float(LSTEPS);
    od += density(p + uLightDir * (0.06 + s * s * 1.3), 0.0);
  }
  float h = clamp((CT - p.y) / (CT - CB), 0.0, 1.0);
  float slab = max(uCover - 0.55, 0.0) * 6.0 * (1.0 + uDark) * h / max(uLightDir.y, 0.2);
  return od * 4.35 / float(LSTEPS) + slab;
}

// Raymarches the horizontal cloud slab with dual-lobe Henyey-Greenstein scattering,
// Beer-Lambert + powder attenuation, and per-pixel jitter to suppress banding.
vec4 clouds(vec3 rd, float jit, float az, out float dist) {
  dist = TMAX;
  if (rd.y < 0.012 || uCover < 0.01) return vec4(0.0);
  float t0 = CB / rd.y;
  if (t0 > TMAX) return vec4(0.0);
  float t1 = min(CT / rd.y, TMAX);
  float dt = (t1 - t0) / float(STEPS);
  float t = t0 + dt * jit;
  float T = 1.0;
  vec3 acc = vec3(0.0);
  float mu = dot(rd, uLightDir);
  float ph = 0.7 * hg(mu, 0.62) + 0.3 * hg(mu, -0.2);
  float flash = uFlash * exp(-abs(az - uFlashAz) * 3.2);
  float first = -1.0;
  float sigmaK = 3.4 + 2.6 * uDark;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = rd * t;
    float d = density(p, 1.0);
    if (d > 0.001) {
      if (first < 0.0) first = t;
      float h = clamp((p.y - CB) / (CT - CB), 0.0, 1.0);
      float od = lightDepth(p);
      float beer = exp(-od) * 0.8 + exp(-od * 0.22) * 0.25;
      float powder = 1.0 - 0.5 * exp(-d * 7.0);
      vec3 amb = mix(uAmbBot, uAmbTop, h * h);
      vec3 L = uLightCol * beer * (0.3 + 0.7 * ph) * powder + amb;
      L += vec3(0.8, 0.85, 1.0) * flash * (1.4 - h) * 0.9;
      float a = 1.0 - exp(-d * sigmaK * dt);
      acc += T * a * L;
      T *= 1.0 - a;
      if (T < 0.015) break;
    }
    t += dt;
  }
  if (first > 0.0) dist = first;
  float fade = 1.0 - smoothstep(TMAX * 0.5, TMAX, dist);
  return vec4(acc, 1.0 - T) * fade;
}
#else
uniform sampler2D uClouds;

// Crepuscular rays (screen-space radial light shafts). Marches from each pixel toward
// the sun over the accumulated cloud alpha: sunlit air crossing broken cloud gaps adds
// warm forward scatter, while completely clear or fully sealed skies stay unaffected.
vec3 shafts(vec2 uv, vec3 rd, float jit, float cover, float hh) {
  if (uSunVis < 0.001 || uCover < 0.12 || hh < uFront - 0.05) return vec3(0.0);
  float azS = atan(uSunDir.x, uSunDir.z);
  float hhS = uSunDir.y / max(length(uSunDir.xz), 0.001);
  vec2 sp = vec2((azS - uPar.x * 0.015) / uHfov + 0.5, (hhS - uPar.y * 0.012 - uHMin) / (uHMax - uHMin));
  float frame = 1.0 - smoothstep(0.6, 1.25, abs(sp.x - 0.5));
  float mu = clamp(dot(rd, uSunDir), 0.0, 1.0);
  if (frame <= 0.0 || mu < 0.001) return vec3(0.0);
  float halo = pow(mu, 4.0) * 0.6 + pow(mu, 32.0) * 0.4;
  if (halo < 0.002) return vec3(0.0);
  vec2 d = sp - uv;
  float len = length(d * vec2(uRes.x / uRes.y, 1.0));
  vec2 stepv = d * min(1.0, 0.85 / max(len, 0.001)) / float(SHAFT_STEPS);
  vec2 p = uv + stepv * jit;
  float open = 0.0;
  float wsum = 0.0;
  float w = 1.0;
  for (int i = 0; i < SHAFT_STEPS; i++) {
    open += (1.0 - texture2D(uClouds, p).a) * w;
    wsum += w;
    w *= 0.94;
    p += stepv;
  }
  open = clamp(open / wsum, 0.0, 1.0);
  // Require both cloud presence and sunlit gaps so clear skies stay unchanged.
  float breaks = smoothstep(0.12, 0.38, uCover) * (1.0 - smoothstep(0.88, 0.99, uCover));
  float beam = open > 0.001 ? pow(open, 2.2) * smoothstep(0.12, 0.65, open) : 0.0;
  float k = 0.42 * (0.45 + 1.05 * uSunset + 0.5 * uHaze + 0.35 * uFog) * uSunVis * frame * breaks;
  return uGlow * halo * k * beam * (1.0 - 0.6 * cover);
}
#endif

// Terrain silhouettes (uScenery: 0 = none, 1 = mountains, 2 = hills)

float crest0(float x) {
  if (uScenery < 1.5) return 0.035 + 0.2 * (terrain(x * 1.3 + 3.0, 0.7) - 0.45);
  return 0.012 + 0.06 * (terrain(x * 1.1 + 3.0, 0.0) - 0.5);
}
float crest1(float x) {
  if (uScenery < 1.5) return -0.005 + 0.13 * (terrain(x * 2.2 + 11.0, 0.5) - 0.45);
  return -0.012 + 0.05 * (terrain(x * 1.7 + 11.0, 0.0) - 0.5);
}
float crest2(float x) {
  if (uScenery < 1.5) return -0.045 + 0.075 * (terrain(x * 3.6 + 23.0, 0.25) - 0.45);
  return -0.04 + 0.04 * (terrain(x * 2.6 + 23.0, 0.0) - 0.5);
}
float crestFront(float x) {
  return uFront + 0.075 * (terrain(x * 1.6 + 41.0, 0.0) - 0.5);
}

vec3 ridgeColor(float c, float hh, float haze, vec3 hz, vec3 rd, float pxh) {
  float below = clamp((c - hh) * 5.0, 0.0, 1.0);
  float k = clamp(haze + below * 0.16 * (1.0 - haze) + uFog * 0.35 + uRain * 0.15 + uHaze * 0.15, 0.0, 0.97);
  vec3 col = mix(uRidge, hz, k);
  vec2 a = safeNorm2(rd.xz);
  vec2 b = safeNorm2(uSunDir.xz);
  float side = clamp(dot(a, b), 0.0, 1.0);
  float s2 = side * side;
  float rim = (1.0 - smoothstep(0.0, pxh * 3.0, c - hh)) * (s2 * s2 * s2) * (uSunset * 0.8 + 0.2 * uSunVis);
  return col + uGlow * rim * 0.6;
}

// Screen-space precipitation layers

float rainLayer(vec2 p, float scale, float speed, float amount, float px, float seed, float width) {
  p.x += p.y * uSlant;
  vec2 q = vec2(p.x * scale, p.y * scale * 0.18 + uTime * speed + seed);
  float cx = floor(q.x);
  q.y += hash11(cx + seed * 13.0) * 10.0;
  vec2 id = vec2(cx, floor(q.y));
  vec2 f = fract(q);
  if (hash12(id + seed) > amount * 0.9) return 0.0;
  float x0 = 0.15 + 0.7 * hash12(id + 7.7 + seed);
  float w = px * scale * width;
  float line = 1.0 - smoothstep(0.0, w, abs(f.x - x0));
  float len = 0.25 + 0.35 * hash12(id + 3.3);
  return line * (1.0 - smoothstep(0.0, len, f.y));
}

float flakeLayer(vec2 p, float scale, float speed, float amount, float px, float seed, float size, float sway) {
  p.x += p.y * uSlant * 0.6;
  vec2 q = p * scale;
  q.y += uTime * speed;
  vec2 id = floor(q);
  vec2 f = fract(q) - 0.5;
  float r = hash12(id + seed);
  if (r > amount) return 0.0;
  vec2 o = (vec2(hash12(id + 1.3 + seed), hash12(id + 5.1 + seed)) - 0.5) * 0.55;
  o.x += sin(uTime * (0.8 + r) + r * 40.0) * sway;
  float d = length(f - o) / (px * scale);
  return 1.0 - smoothstep(size * 0.35, size, d);
}

// Drops on a near window pane: sliding beads with a short vertical trail.
float windowDrops(vec2 p, float amount, float px) {
  vec2 q = p * 11.0;
  q.y += uTime * 0.05;
  vec2 id = floor(q);
  vec2 f = fract(q) - 0.5;
  float r = hash12(id + 4.2);
  if (r > amount * 0.85) return 0.0;
  vec2 o = (vec2(hash12(id + 1.1), hash12(id + 2.7)) - 0.5) * 0.45;
  float d = length((f - o) * vec2(1.0, 0.75));
  float drop = 1.0 - smoothstep(0.07 + 0.05 * r, 0.15 + 0.07 * r, d);
  float trail = (1.0 - smoothstep(0.0, 0.03, abs(f.x - o.x - sin(q.y * 7.0 + r * 20.0) * 0.02))) *
    (1.0 - smoothstep(0.05, 0.45, f.y)) * 0.35;
  return clamp(drop + trail, 0.0, 1.0);
}

// Tiny V-shaped bird silhouette in aspect-corrected screen coordinates.
float birdGlyph(vec2 uv, float aspect, vec2 pos, float size, float flap) {
  vec2 d = (uv - pos) * vec2(aspect, 1.0) / size;
  float wing = abs(d.x);
  float y = d.y + wing * wing * 0.55 - wing * 0.18 + flap * wing * 0.12;
  float body = 1.0 - smoothstep(0.0, 0.22, abs(y));
  return body * (1.0 - smoothstep(0.7, 1.0, wing));
}

#ifndef SKY_ONLY
vec3 precipMix(vec3 col, vec3 c, float a) {
#ifdef COMPOSITE
  // The sky target stores tone-mapped linear light, so match that domain for particles.
  c = softClip(max(c * uExposure, vec3(0.0)));
#endif
  return mix(col, c, a);
}

// Screen-space precipitation in linear light. sp is aspect-corrected screen
// position and px is the inverse reference height used for drop/flake sizes.
vec3 addPrecip(vec3 col, vec2 sp, float px) {
  if (uRain > 0.01 && uRainLayers > 0.5) {
    float r = rainLayer(sp, 13.0, 2.1, uRain, px, 0.0, 1.6) * 0.6;
    if (uRainLayers > 1.5) r += rainLayer(sp, 23.0, 2.7, uRain, px, 1.7, 1.2) * 0.42;
    if (uRainLayers > 2.5) r += rainLayer(sp, 38.0, 3.3, uRain, px, 3.3, 1.0) * 0.3;
    vec3 rc = mix(uHorizon, vec3(0.9), 0.55) * 0.8 + uAmbTop + vec3(0.6, 0.65, 0.8) * uFlash * 0.5;
    col = precipMix(col, rc, clamp(r, 0.0, 1.0) * 0.55);
  }
  if (uSnow > 0.01 && uSnowLayers > 0.5) {
    float s = flakeLayer(sp, 6.0, 1.6, uSnow * 0.55, px, 0.0, 3.4, 0.16);
    if (uSnowLayers > 1.5) s += flakeLayer(sp, 10.0, 1.8, uSnow * 0.6, px, 2.1, 2.4, 0.14) * 0.8;
    if (uSnowLayers > 2.5) s += flakeLayer(sp, 16.0, 2.0, uSnow * 0.65, px, 4.7, 1.7, 0.12) * 0.6;
    vec3 sc = clamp(uAmbTop * 2.5 + uLightCol * 0.4, vec3(0.16), vec3(1.0));
    col = precipMix(col, sc, clamp(s, 0.0, 1.0) * 0.9);
  }
  if (uHail > 0.01 && uHailLayers > 0.5) {
    float g = flakeLayer(sp, 9.0, 9.0, uHail * 0.45, px, 8.0, 2.8, 0.02);
    if (uHailLayers > 1.5) g += flakeLayer(sp, 15.0, 11.0, uHail * 0.5, px, 9.5, 2.0, 0.02) * 0.7;
    vec3 gc = clamp(uAmbTop * 2.8 + uLightCol * 0.5, vec3(0.2), vec3(1.0));
    col = precipMix(col, gc, clamp(g, 0.0, 1.0) * 0.85);
  }
  if (uSeason > 0.01) {
    if (uSeasonMode < 1.5) {
      float petal = flakeLayer(sp, 8.0, 0.6, 0.4, px, 12.0, 3.0, 0.55);
      col = precipMix(col, vec3(1.0, 0.8, 0.88) * (0.6 + 0.4 * (1.0 - uNight)), clamp(petal, 0.0, 1.0) * 0.7 * uSeason);
    } else if (uSeasonMode < 2.5) {
      if (uNight > 0.15) {
        float ff = flakeLayer(sp, 4.5, 0.08, 0.3, px, 14.0, 2.6, 0.6);
        float tw = 0.45 + 0.55 * sin(uTime * 2.2 + sp.x * 30.0);
        col += vec3(0.75, 0.95, 0.3) * ff * (0.5 + 0.5 * tw) * uSeason * uNight * 0.9;
      }
    } else if (uSeasonMode < 3.5) {
      float leaf = flakeLayer(sp, 7.0, 1.1, 0.45, px, 16.0, 3.4, 0.4);
      col = precipMix(col, vec3(0.9, 0.5, 0.22) * (0.55 + 0.45 * (1.0 - uNight)), clamp(leaf, 0.0, 1.0) * 0.75 * uSeason);
    } else {
      float dust = flakeLayer(sp, 9.0, 0.7, 0.4, px, 18.0, 2.4, 0.12);
      col = precipMix(col, vec3(0.92, 0.95, 1.0) * (0.5 + 0.5 * (1.0 - uNight)), clamp(dust, 0.0, 1.0) * 0.7 * uSeason);
    }
  }
  if (uWindowDrops > 0.001) {
    float wd = windowDrops(sp, uWindowDrops, px);
    col = precipMix(col, col * 0.8 + uAmbTop * 0.6 + vec3(0.15, 0.17, 0.2) * 0.4, wd * 0.75);
    if (uFx > 1.5) {
      float wd2 = windowDrops(sp * vec2(0.65, 0.8) + vec2(3.1, 1.7), uWindowDrops * 0.8, px / 0.75);
      col = precipMix(col, col * 0.85 + uAmbTop * 0.5, wd2 * 0.45);
    }
  }
  return col;
}
#endif

#ifdef COMPOSITE
// Second pass: upsample the low-resolution tone-mapped sky and draw the
// precipitation at the output resolution. This is the WebGL 1 path.
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 col = texture2D(uSky, uv).rgb;
  vec2 sp = vec2(gl_FragCoord.x / uRes.y, uv.y);
  col = addPrecip(col, sp, uPx);
  col = max(col, vec3(0.0));
  col = pow(col, vec3(1.0 / 2.2));
  col += (hash12(gl_FragCoord.xy + fract(uTime) * 17.0) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
#else
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float azB = (uv.x - 0.5) * uHfov;
  float az = azB + uPar.x * 0.015;
  float hh = mix(uHMin, uHMax, uv.y) + uPar.y * 0.012;
  vec3 rd = normalize(vec3(sin(az), hh, cos(az)));
  float pxh = (uHMax - uHMin) / uRes.y;
  // Interleaved gradient noise (Jimenez 2014) offsets the initial raymarch step per pixel.
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));

  vec3 col = skyColor(rd, 1.0);
  vec3 hz = skyColor(normalize(vec3(rd.x, 0.03, rd.z)), 0.0);

  if (uNight > 0.001 && hh > -0.05) {
    float above = smoothstep(-0.02, 0.12, hh);
    float azStar = az + uTime * 0.0008;
    col += (starField(azStar, hh) + milkyWay(azStar, hh)) * uNight * above;
  }
  if (uMoonVis > 0.001) col += moonDisc(rd) * uMoonVis;
  if (uSunVis > 0.001) {
    float mu = dot(rd, uSunDir);
    // Attenuate the solar disc under overcast skies while leaving a muted glow in fog.
    float veil = (1.0 - smoothstep(0.7, 0.92, uCover)) * (1.0 - 0.7 * uFog);
    col += uSunCol * smoothstep(0.9988, 0.99905, mu) * 9.0 * uSunVis * veil;
  }

  // Aurora curtains: one band everywhere, a second curtain on non-lite quality.
  if (uAurora > 0.001 && uNight > 0.02) {
    float n1 = noise1(azB * 1.6 + uTime * 0.03);
    float n2 = noise1(azB * 3.1 - uTime * 0.022 + 7.0);
    float ray = 0.55 + 0.45 * noise1(azB * 42.0 + uTime * 0.25);
    float y1 = 0.16 + 0.10 * n1 + 0.12 * sin(azB * 2.0 + n2 * 3.0);
    float d1 = (hh - y1) / 0.16;
    float band = exp(-d1 * d1) * ray;
    if (uFx > 1.5) {
      float n3 = noise1(azB * 2.3 + 4.0 - uTime * 0.04);
      float y2 = 0.30 + 0.14 * n3;
      float d2 = (hh - y2) / 0.22;
      band += exp(-d2 * d2) * (0.5 + 0.5 * noise1(azB * 30.0 - uTime * 0.2)) * 0.55;
    }
    float aMod = 0.35 + 0.65 * (0.5 + 0.5 * sin(azB * 1.3 + n1 * 4.0 + uTime * 0.02));
    vec3 ac = mix(vec3(0.15, 1.0, 0.55), vec3(0.45, 0.3, 0.95), smoothstep(0.15, 0.55, hh));
    col += ac * band * aMod * uAurora * uNight * smoothstep(0.02, 0.18, hh) * 0.55;
  }

  // Meteors: brief diagonal streaks, deterministic from time. Extra meteors need quality.
  if (uMeteors > 0.001 && uNight > 0.05) {
    vec2 mp = vec2(uv.x * uRes.x / uRes.y, uv.y);
    for (int i = 0; i < 3; i++) {
      if (float(i) == 0.0 || uFx > 3.5) {
        float fi = float(i);
        float period = 5.0 + 4.0 * fi;
        float t = fract(uTime / period + 0.37 * fi + 0.11);
        vec2 start = vec2(0.15 + 0.6 * hash11(fi * 3.7 + 1.0), 0.55 + 0.3 * hash11(fi * 5.1 + 2.0));
        vec2 dirv = normalize(vec2(0.75, -0.55));
        float prog = t * 1.4;
        vec2 head = start + dirv * prog * 0.6;
        vec2 tail = head - dirv * 0.16;
        vec2 pa = mp - tail;
        vec2 ba = head - tail;
        float hseg = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0);
        float md = length(pa - ba * hseg);
        float fade = smoothstep(0.0, 0.15, prog) * (1.0 - smoothstep(0.8, 1.2, prog));
        float streak = (1.0 - smoothstep(0.0, 0.0016 + 0.0012 * (1.0 - hseg), md)) * hseg * hseg * fade;
        col += vec3(0.85, 0.92, 1.0) * streak * uMeteors * uNight * 2.2;
      }
    }
  }

  // Rainbow opposite the sun (42 degree primary arc, faint secondary on higher quality).
  if (uRainbow > 0.001 && rd.y > 0.02) {
    float ca = acos(clamp(dot(rd, -uSunDir), -1.0, 1.0));
    float r1 = gauss(ca, 0.752, 0.010);
    float g1 = gauss(ca, 0.730, 0.011);
    float b1 = gauss(ca, 0.708, 0.012);
    vec3 rb = vec3(r1, g1, b1) * 0.55;
    if (uFx > 2.5) {
      rb += vec3(gauss(ca, 0.96, 0.02), gauss(ca, 0.94, 0.02), gauss(ca, 0.92, 0.02)) * 0.18;
    }
    col += rb * uRainbow * smoothstep(0.0, 0.08, rd.y) * (0.7 + 0.3 * (1.0 - uCover));
  }

  // 22 degree halo around the sun or moon when thin cloud/fog is present.
  if (uHalo > 0.001) {
    vec3 hsrc = uSunVis > uMoonVis * 0.6 ? uSunDir : uMoonDir;
    float hang = acos(clamp(dot(rd, hsrc), -1.0, 1.0));
    float ring = gauss(hang, 0.38, 0.022) * 0.35 + gauss(hang, 0.42, 0.05) * 0.08;
    vec3 hc = mix(vec3(1.0, 0.95, 0.85), vec3(0.75, 0.85, 1.0), smoothstep(0.36, 0.42, hang));
    col += hc * ring * uHalo * max(uSunVis, uMoonVis) * 1.2;
  }

#ifdef CLOUD_TEX
  // Cinema: clouds arrive shaded and hazed from the cloud pass. Lightning lights them
  // here, so the accumulated layer stays steady while the flash stays instant.
  vec4 cl = texture2D(uClouds, uv);
  cl.rgb += vec3(0.8, 0.85, 1.0) * uFlash * exp(-abs(az - uFlashAz) * 3.2) * 0.8 * cl.a;
  col = col * (1.0 - cl.a) + cl.rgb;
  col += shafts(uv, rd, jit, cl.a, hh);
#else
  float dist;
  vec4 cl = clouds(rd, jit, az, dist);
  // Blend distant clouds into the horizon color via exponential aerial perspective.
  cl.rgb = mix(cl.rgb, hz * cl.a, (1.0 - exp(-dist * 0.035)) * 0.85);
  col = col * (1.0 - cl.a) + cl.rgb;
#endif

  col += vec3(0.55, 0.6, 0.8) * uFlash * 0.1 * exp(-abs(az - uFlashAz) * 2.0) * smoothstep(-0.1, 0.3, hh);

  if (uBirds > 0.001 && uFx > 0.5) {
    float aspect = uRes.x / uRes.y;
    for (int i = 0; i < 3; i++) {
      if (float(i) == 0.0 || uFx > 2.5) {
        float fi = float(i);
        float dirx = 0.006 * (0.6 + 0.7 * fi);
        vec2 pos = vec2(fract(0.1 + 0.28 * fi + uTime * dirx), 0.54 + 0.09 * fi + 0.04 * sin(uTime * 0.4 + fi * 2.0));
        float size = 0.014 + 0.004 * fi;
        float flap = sin(uTime * 7.0 + fi * 1.3);
        float mask = birdGlyph(uv, aspect, pos, size, flap);
        col = mix(col, mix(uRidge * 0.4, hz * 0.4, 0.3), mask * uBirds * 0.85);
      }
    }
  }

  if (uBolt > 0.001 && hh < 0.32 && hh > -0.12) {
    float bx = uFlashAz + (noise1(hh * 18.0 + uBoltSeed) - 0.5) * 0.07 + (noise1(hh * 55.0 + uBoltSeed * 1.7) - 0.5) * 0.025;
    float dx = abs(az - bx) / (uHfov / uRes.x);
    float fadeTop = 1.0 - smoothstep(0.24, 0.32, hh);
    col += vec3(0.8, 0.85, 1.0) * (exp(-dx * dx * 0.5) * 6.0 + exp(-dx * 0.25) * 0.25) * uBolt * fadeTop;
    if (uFx > 2.5) {
      float bx2 = uFlashAz - 0.08 + (noise1(hh * 14.0 + uBoltSeed * 2.3 + 4.0) - 0.5) * 0.06 +
        (noise1(hh * 48.0 + uBoltSeed * 1.1) - 0.5) * 0.02;
      float dx2 = abs(az - bx2) / (uHfov / uRes.x);
      float fade2 = (1.0 - smoothstep(0.16, 0.26, hh)) * smoothstep(-0.05, 0.05, hh);
      col += vec3(0.75, 0.8, 1.0) * (exp(-dx2 * dx2 * 0.6) * 2.8 + exp(-dx2 * 0.3) * 0.12) * uBolt * fade2 * 0.55;
    }
  }

  float cf = uFront;
  vec3 seasonTint = vec3(1.0);
  if (uSeason > 0.001) {
    if (uSeasonMode < 1.5) seasonTint = vec3(0.95, 1.06, 0.9);
    else if (uSeasonMode < 2.5) seasonTint = vec3(0.92, 1.05, 0.86);
    else if (uSeasonMode < 3.5) seasonTint = vec3(1.12, 0.86, 0.55);
    else seasonTint = vec3(0.92, 0.98, 1.08);
    seasonTint = mix(vec3(1.0), seasonTint, uSeason);
  }
  vec3 snowGroundCol = mix(vec3(0.10, 0.12, 0.16), vec3(0.86, 0.90, 0.95), 1.0 - uNight);

  // Scene silhouette layers: up to four fixed slots driven by uLayerA/uLayerB.
  if (uLayerCount > 0.5) {
    for (int i = 0; i < 4; i++) {
      if (float(i) < uLayerCount) {
        vec4 A = uLayerA[i];
        vec4 B = uLayerB[i];
        float sx = azB + uPar.x * (0.025 + 0.015 * float(i));
        float sway = sin(uTime * 1.3 + azB * 3.0 + float(i) * 1.7) * 0.035 * uWindEffects;
        float kind = A.x;
        float shape = layerShape((sx + sway * (kind > 2.5 ? 1.0 : 0.35)) * A.w + B.x, kind, B.z);
        float c = A.y + A.z * (shape - B.w);
        vec3 rc = ridgeColor(c, hh, B.y, hz, rd, pxh);
        if (kind < 2.5) rc *= mix(vec3(1.0), seasonTint, 0.65);
        if (kind > 3.5 && kind < 4.5 && uNight > 0.01) {
          float lx = floor((az + 1.5) * 90.0);
          float ly = floor(hh * 140.0);
          float lit = step(0.86, hash12(vec2(lx, ly) + 3.0)) * step(0.35, fract(lx * 0.37));
          rc += vec3(1.0, 0.78, 0.4) * lit * uNight * 0.8;
        }
        float cap = (1.0 - smoothstep(0.0, 0.05, c - hh)) * uSnowCover;
        rc = mix(rc, snowGroundCol * (0.55 + 0.45 * uExposure), cap * 0.75);
        col = mix(col, rc, 1.0 - smoothstep(c - pxh, c + pxh, hh));
        if (float(i + 1) >= uLayerCount) cf = c;
      }
    }
  }

  // Foreground: front ridge for land scenes, a rippling water plane for water scenes.
  float frontH = uFront + 0.075 * (terrain((azB + uPar.x * 0.09) * 1.6 + 41.0, 0.0) - 0.5);
  bool isWater = uSurface > 5.5 && uSurface < 6.5;
  if (isWater) {
    frontH = uFront + 0.012 * sin(azB * 3.0 + uTime * 0.25) + 0.008 * (terrain(azB * 2.5 + 7.0, 0.0) - 0.5);
    frontH += sin(azB * 17.0 - uTime * (0.6 + uWindEffects * 0.8)) * 0.002 * (0.4 + uWindEffects);
  }
  cf = uLayerCount > 0.5 || isWater ? frontH : uFront;

  {
    float groundK = 0.8 + 0.2 * smoothstep(uHMin, cf, hh);
    vec3 g = mix(uRidge * 0.72, hz, 0.08 + uFog * 0.3 + uRain * 0.08);
    g *= groundK;
    vec2 ga = safeNorm2(rd.xz);
    vec2 gb = safeNorm2(uSunDir.xz);
    float gs = clamp(dot(ga, gb), 0.0, 1.0);
    float gs2 = gs * gs;
    float rim = (1.0 - smoothstep(0.0, pxh * 2.5, cf - hh)) * (gs2 * gs2) * (uSunset * 0.9 + 0.25 * uSunVis);
    float below = 1.0 - smoothstep(cf - pxh * 0.75, cf + pxh * 0.75, hh);
    float depth = clamp((cf - hh) * 3.0, 0.0, 1.0);
    if (isWater) {
      vec3 refl = skyColor(normalize(vec3(rd.x, 0.10, rd.z)), 0.0);
      vec3 deep = mix(uAmbBot * 0.5, uAmbTop * 0.75, 1.0 - depth);
      float wave = noise1(azB * 14.0 + uTime * (0.5 + uWindEffects) + sin(azB * 5.0) * 2.0 + hh * 40.0);
      float glint = smoothstep(0.68, 0.95, wave) * smoothstep(0.0, 0.25, depth) * (0.4 + 0.6 * uSunVis + 0.8 * uSunset);
      glint *= 0.5 + 1.5 * pow(gs, 8.0);
      float rip = noise1(azB * 22.0 + depth * 9.0 - uTime * (0.4 + uWindEffects * 0.9));
      g = mix(deep, refl, 0.55) * uSceneTint;
      g += vec3(0.04, 0.045, 0.05) * (rip - 0.5) * (0.4 + uWindEffects);
      g += uGlow * glint * 0.35 + vec3(0.55, 0.65, 0.75) * glint * 0.12;
    } else {
      float lightK = 0.25 + 0.75 * (1.0 - uNight);
      if (uSurface > 0.5 && uSurface < 1.5) {
        g = mix(g, vec3(0.62, 0.52, 0.35) * lightK * uSceneTint, 0.72);
        g += vec3(0.03, 0.025, 0.015) * sin(azB * 26.0 + hh * 80.0) * 0.5;
      } else if (uSurface > 1.5 && uSurface < 2.5) {
        g = mix(g, vec3(0.40, 0.30, 0.24) * lightK * uSceneTint, 0.75);
        g += vec3(0.04) * (noise1(azB * 18.0 + hh * 30.0) - 0.5);
      } else if (uSurface > 2.5 && uSurface < 3.5) {
        g = mix(g, vec3(0.13, 0.21, 0.11) * lightK * uSceneTint, 0.8);
        g *= mix(vec3(1.0), seasonTint, 0.5);
      } else if (uSurface > 3.5 && uSurface < 4.5) {
        g = mix(g, vec3(0.09, 0.10, 0.12) * lightK, 0.85);
        float wx = floor(azB * 55.0);
        float wy = floor((hh - cf) * 120.0);
        float lit = step(0.82, hash12(vec2(wx, wy + 4.0))) * uNight;
        g += vec3(1.0, 0.75, 0.35) * lit * 0.8;
      } else if (uSurface > 4.5 && uSurface < 5.5) {
        g = mix(g, vec3(0.68, 0.8, 0.9) * lightK * uSceneTint, 0.8);
        g += vec3(0.3, 0.35, 0.4) * (noise1(azB * 30.0 + hh * 60.0) - 0.5) * uSnowCover;
      } else if (uSurface > 6.5) {
        g = mix(g, vec3(0.55, 0.47, 0.24) * lightK * uSceneTint, 0.75);
        float swayG = sin(azB * 30.0 + uTime * 1.4 + hh * 20.0) * 0.5 + 0.5;
        g += vec3(0.03, 0.03, 0.01) * (swayG - 0.5) * (0.5 + uWindEffects);
        g *= mix(vec3(1.0), seasonTint, 0.5);
      } else {
        g *= mix(vec3(1.0), seasonTint, 0.7);
        float swayG = noise1(azB * 40.0 + uTime * 1.1) * sin(azB * 60.0 + uTime * 0.9);
        g += vec3(0.02, 0.03, 0.01) * (swayG - 0.25) * (0.3 + uWindEffects);
      }
      if (uSnowCover > 0.001) g = mix(g, snowGroundCol * (0.55 + 0.45 * uExposure), uSnowCover * 0.6);
      if (uPuddles > 0.001) {
        float pmask = smoothstep(0.52, 0.72, noise1(azB * 6.0 + 1.0) * 0.6 + noise1(azB * 13.0 + 2.0) * 0.4) * depth;
        vec3 pcol = mix(uAmbTop, hz, 0.45) * 1.05 + uGlow * 0.12 * gs;
        g = mix(g, pcol, pmask * 0.55 * uPuddles);
        float ring = sin((hh - cf) * 180.0 - uTime * 6.0) * 0.5 + 0.5;
        g += vec3(0.04, 0.05, 0.06) * ring * pmask * uPuddles * (0.3 + 0.7 * uRain);
      }
    }
    g += uGlow * rim * 0.5 + hz * (1.0 - smoothstep(0.0, pxh * 1.5, cf - hh)) * 0.12;
    col = mix(col, g, below);
  }

  vec3 fogc = mix(hz, vec3(dot(hz, vec3(0.3, 0.55, 0.15))), 0.4) * 1.08 + uAmbTop * 0.1;
  if (uFog > 0.001) {
    float fn = noise3(vec3(azB * 2.5 + uTime * 0.015, hh * 9.0, uTime * 0.01));
    float fb = uFog * exp(-max(hh + 0.02, 0.0) * 6.0) * (0.65 + 0.35 * fn);
    col = mix(col, fogc, clamp(fb, 0.0, 0.95));
    col = mix(col, fogc, uFog * 0.25);
  }
  col = mix(col, hz * 0.9, uRain * 0.25 * exp(-max(hh, 0.0) * 5.0));
  if (uHaze > 0.001) col = mix(col, uHorizon * 1.05, uHaze * 0.3);
  if (uRain > 0.03) {
    float curtain = noise1(azB * 9.0 + uTime * 0.15) * 0.6 + noise1(azB * 23.0 - uTime * 0.1) * 0.4;
    col = mix(col, hz * 0.65, uRain * (1.0 - smoothstep(0.0, 0.10, hh)) * 0.35 * curtain);
  }
  if (uMist > 0.001) {
    float mn = noise3(vec3(azB * 2.2 + uTime * 0.02, hh * 12.0, uTime * 0.015));
    float mb = uMist * exp(-abs(hh - 0.015) * 12.0) * (0.5 + 0.5 * mn) * (0.4 + 0.6 * (1.0 - uNight * 0.5));
    col = mix(col, fogc * 1.03, clamp(mb * 0.65, 0.0, 0.85));
  }
  if (uHeatShimmer > 0.001) {
    float hb = (1.0 - smoothstep(0.02, 0.07, abs(hh))) * uHeatShimmer;
    float hs = sin(azB * 55.0 + hh * 140.0 + uTime * 1.6) * 0.5 + 0.5;
    col = mix(col, hz * 1.05, hb * 0.12 * hs);
    col += (hz - col) * hb * 0.05 * (noise1(azB * 30.0 + hh * 60.0 + uTime * 2.0) - 0.5);
  }

#ifndef SKY_ONLY
  vec2 sp = vec2(gl_FragCoord.x / uRes.y, uv.y);
  col = addPrecip(col, sp, uPx);
#endif

  // Exposure, soft highlight roll-off, gamma encoding, and 8-bit dithering to reduce banding.
  col *= uExposure;
  col = softClip(max(col, vec3(0.0)));
#ifdef SKY_ONLY
  // Linear-light sky target for the precipitation composite pass.
  gl_FragColor = vec4(col, 1.0);
#else
  col = pow(col, vec3(1.0 / 2.2));
  col += (hash12(gl_FragCoord.xy + fract(uTime) * 17.0) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
#endif
}
#endif
`;
