// Cinema quality tier (WebGL 2 / GLSL ES 3.00).
// Renders clouds in a dedicated reduced-resolution pass into a ping-pong RGBA16F history
// buffer with temporal reprojection for wind drift and pointer parallax. Shapes come
// from tileable 3D Perlin-Worley and Worley volumes baked once on the GPU; shading
// combines multi-lobe Henyey-Greenstein scattering, 3-octave multiple scattering,
// backlit silver lining, and height-aware ambient occlusion. The composite pass
// (CLOUD_TEX in 50-shader.js) layers the clouds and evaluates crepuscular rays.
// References: Schneider & Vos (GPU Pro 7), Hillaire (Frostbite 2016), Wrenninge (2013).

const SKY_VERT3 = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

// Compatibility preamble allowing GLSL ES 1.00 SKY_COMMON to compile under ES 3.00.
const CLOUD_HEAD = `
precision highp float;
precision highp sampler3D;
#define texture2D texture
`;

const CLOUD_PASS = `
uniform sampler3D uShape;
uniform sampler3D uDetail;
uniform sampler2D uHistory;
uniform float uBlend;
uniform vec2 uPrevPar;
uniform vec2 uWindDelta;
uniform vec2 uJitter;
uniform float uFrame;
out vec4 outColor;

// Noise tilings per world unit; chosen so the 4096-unit wind offset wraps on an exact
// integer tile count (1000 shape tiles, 8000 detail tiles) with zero seam pops.
const float SHAPE = 0.10986328125;
const float DETAIL = 0.87890625;
// Converts legacy wind offsets (in 0.45x noise space) back into world units.
const float WIND_K = 2.2222222;
const float SIG = 12.0;
const float GAIN = 0.96;

float remap(float v, float a, float b, float c, float d) {
  return c + (v - a) / max(b - a, 1e-4) * (d - c);
}

// Mesoscale coverage map forming distinct cloud banks and clear-sky corridors.
// Frequencies align with the 4096-unit wind wrap (1024 and 2048 atlas texels).
float weather(vec3 p) {
  vec2 w = p.xz * 0.45 + uWind;
  return noise3(vec3(w * 0.25, 1.7)) * 0.65 + noise3(vec3(w * 0.5 + 7.0, 4.2)) * 0.35;
}

float coverage(vec3 p) {
  float c = clamp(uCover, 0.0, 1.0);
  float wm = clamp((weather(p) - 0.5) * 1.9, -0.5, 0.5);
  // Broken skies vary the most. Above about 0.8 the deck closes and only its thickness
  // varies, so cloudy, rainy and stormy skies read as overcast, as in the other tiers.
  float m = max(4.0 * c * (1.0 - c), 0.0);
  float broken = m > 0.0001 ? pow(m, 0.85) : 0.0;
  float spread = mix(0.15, 0.9, broken) * (1.0 - 0.75 * smoothstep(0.62, 0.9, c));
  return clamp(c + wm * spread, 0.0, 1.0);
}

// Base cumulus field: Perlin-Worley carved by low-frequency Worley and shaped by a vertical
// profile (flat condensation bases, billowy tops that grow taller with cover and storms).
float shape(vec3 p, float cov, out float h, out vec3 q) {
  h = (p.y - CB) / (CT - CB);
  q = vec3(0.0);
  if (h <= 0.0 || h >= 1.0 || cov <= 0.01) return 0.0;
  vec2 xz = p.xz + uWind * WIND_K;
  q = vec3(xz.x, p.y * 1.45 - uTime * 0.003, xz.y) * SHAPE;
  if (uCloudType > 1.5) { q.x *= 0.35; q.z *= 1.8; }
  vec4 n = textureLod(uShape, q, 0.0);
  float low = dot(n.gba, vec3(0.625, 0.25, 0.125));
  float base = clamp(remap(n.r, (1.0 - low) * 0.26, 1.0, 0.0, 1.0), 0.0, 1.0);
  float top = mix(0.66, 1.0, clamp(cov + uDark * 0.25, 0.0, 1.0));
  float thr = mix(0.52, 0.06, cov > 0.0001 ? pow(cov, 0.85) : 0.0);
  if (uCloudType > 0.5 && uCloudType < 1.5) top *= 0.6;
  if (uCloudType > 1.5) {
    thr = mix(0.42, 0.08, cov > 0.0001 ? pow(cov, 0.85) : 0.0);
    top = 1.0;
  }
  float prof = smoothstep(0.0, 0.11, h) * (1.0 - smoothstep(top * 0.55, top, h));
  float d = max(remap(base * prof, thr, 1.0, 0.0, 1.0), 0.0);
  // Overcast: a stratus deck fills the gaps between cells, thicker where the cells are.
  // It follows the sky's overall cover, so broken and windy skies keep their gaps.
  float deckGate = uCloudType > 0.5 && uCloudType < 1.5
    ? smoothstep(0.45, 0.75, uCover)
    : smoothstep(0.72, 0.9, uCover);
  float deck = deckGate * smoothstep(0.6, 0.85, cov);
  if (uCloudType > 1.5) deck *= 0.35;
  float sprof = smoothstep(0.0, 0.06, h) * (1.0 - smoothstep(0.3, 0.7, h));
  d = max(d, deck * sprof * (0.24 + 0.36 * base));
  if (uCloudType > 1.5) d *= 0.7;
  return d * smoothstep(0.02, 0.26, cov);
}

// High-frequency erosion: soft wisps near bases, cauliflower billow domes along upper edges.
float erode(float d, vec3 q, float h, float lod) {
  vec3 dq = q * (DETAIL / SHAPE) + vec3(uTime * 0.005, uTime * 0.009, 0.0);
  float hf = dot(textureLod(uDetail, dq, lod).rgb, vec3(0.625, 0.25, 0.125));
  float m = mix(hf, 1.0 - hf, clamp(h * 4.5, 0.0, 1.0));
  return max(remap(d, m * 0.3, 1.0, 0.0, 1.0), 0.0);
}

// Sunward optical depth: geometric march through the shape volume plus large-scale deck
// extinction for thick overcast and storm canopies beyond the local march radius.
float lightDepth(vec3 p, float cov) {
  float od = 0.0;
  float s = 0.07;
  float x = 0.0;
  for (int j = 0; j < LSTEPS; j++) {
    x += s;
    float hh;
    vec3 qq;
    od += shape(p + uLightDir * (x - 0.5 * s), cov, hh, qq) * s;
    s *= 1.65;
  }
  float rest = clamp((CT - p.y) / (CT - CB), 0.0, 1.0);
  float deck = max(uCover - 0.58, 0.0) * 3.8 * (1.0 + 0.9 * uDark) * rest / max(uLightDir.y, 0.22);
  return od * (SIG * (1.0 + 0.45 * uDark)) + deck;
}

// Multi-lobe phase function combining isotropic fill, broad forward scatter, a sharp
// forward silver-lining peak, and gentle back-scatter. c < 1 softens higher octaves.
float phase(float mu, float c) {
  return 0.2 + 0.8 * (0.54 * hg(mu, 0.6 * c) + 0.22 * hg(mu, 0.87 * c) + 0.24 * hg(mu, -0.25 * c));
}

void main() {
  vec2 uv0 = gl_FragCoord.xy / uRes;
  vec2 uv = (gl_FragCoord.xy + uJitter) / uRes;
  float az0 = (uv0.x - 0.5) * uHfov + uPar.x * 0.015;
  float hh0 = mix(uHMin, uHMax, uv0.y) + uPar.y * 0.012;
  vec3 rd0 = normalize(vec3(sin(az0), hh0, cos(az0)));
  float az = (uv.x - 0.5) * uHfov + uPar.x * 0.015;
  float hh = mix(uHMin, uHMax, uv.y) + uPar.y * 0.012;
  vec3 rd = normalize(vec3(sin(az), hh, cos(az)));
  // Interleaved gradient noise advanced by the golden ratio conjugate each frame.
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uFrame * 0.618034);

  vec4 cur = vec4(0.0);
  float depth = (CB + CT) * 0.5 / max(rd.y, 0.04);
  if (rd.y > 0.012 && uCover > 0.01 && CB / rd.y < TMAX) {
    float t0 = CB / rd.y;
    float t1 = min(CT / rd.y, TMAX);
    int n = int(clamp((t1 - t0) / 0.045, 20.0, float(STEPS)));
    float dt = (t1 - t0) / float(n);
    float t = t0 + dt * jit;
    vec3 hz = skyColor(normalize(vec3(rd.x, 0.03, rd.z)), 0.0);
    float mu = dot(rd, uLightDir);
    float p0 = phase(mu, 1.0);
    float p1 = phase(mu, 0.45);
    float p2 = phase(mu, 0.15);
    // Light diffused through thick cloud: two-stream transmission falls off as 1 / depth,
    // not exponentially. Weighted up as the sky closes, so overcast stays a bright grey
    // with a lighter patch toward the sun, while cumulus keep their contrast.
    float pd = phase(mu, 0.3) * (0.12 + 0.3 * smoothstep(0.6, 0.95, uCover));
    float px = uHfov / uRes.x;
    float T = 1.0;
    vec3 acc = vec3(0.0);
    float dz = 0.0;
    float wz = 0.0;
    for (int i = 0; i < STEPS; i++) {
      if (i >= n || T < 0.01) break;
      vec3 p = rd * t;
      float cov = coverage(p);
      float h;
      vec3 q;
      float d = shape(p, cov, h, q);
      if (d > 0.0) {
        d = erode(d, q, h, log2(max(t * px * DETAIL * 64.0, 1.0)));
        d *= 1.0 - smoothstep(TMAX * 0.5, TMAX, t);
      }
      if (d > 0.001) {
        float sig = d * SIG * (1.0 + 0.55 * uDark);
        float od = lightDepth(p, cov);
        // 3-octave multiple scattering (Hillaire 2016: each octave halves extinction and
        // weight), so shaded cores and bases stay darker than sunlit edges and tops.
        float ms = exp(-od) * p0 + 0.5 * exp(-od * 0.5) * p1 + 0.25 * exp(-od * 0.25) * p2;
        // Powder darkening applies on front-lit edges while releasing backlit silver linings.
        float powder = mix(1.0 - 0.55 * exp(-sig * 0.45), 1.0, smoothstep(0.15, 0.8, mu));
        // Vertical and optical ambient occlusion keeps overcast and storm bases sculpted.
        float ao = mix(0.42, 1.0, smoothstep(0.0, 0.85, h)) * (0.55 + 0.45 * exp(-od * 0.25));
        vec3 amb = mix(uAmbBot * (0.45 + 0.4 * ao), uAmbTop * (0.75 + 0.25 * ao), smoothstep(0.0, 0.9, h));
        vec3 S = uLightCol * (ms * powder * GAIN + pd / (1.0 + 0.11 * od)) + amb;
        // Per-sample exponential aerial perspective matching the standard tiers.
        S = mix(S, hz, (1.0 - exp(-t * 0.035)) * 0.85);
        float a = T * (1.0 - exp(-sig * dt));
        acc += a * S;
        dz += a * t;
        wz += a;
        T -= a;
      }
      t += dt;
    }
    cur = vec4(acc, 1.0 - T);
    if (wz > 0.001) depth = dz / wz;
  }

  // Reproject from the unjittered pixel ray so temporal history never wobbles with uJitter.
  vec3 P = rd0 * depth;
  P.xz += uWindDelta * WIND_K;
  float azP = atan(P.x, P.z);
  float hhP = P.y / max(length(P.xz), 0.0001);
  vec2 prev = vec2((azP - uPrevPar.x * 0.015) / uHfov + 0.5, (hhP - uPrevPar.y * 0.012 - uHMin) / (uHMax - uHMin));
  float valid = step(0.0, prev.x) * step(prev.x, 1.0) * step(0.0, prev.y) * step(prev.y, 1.0);
  if (any(isnan(cur)) || any(isinf(cur))) cur = vec4(0.0);
  cur = clamp(cur, vec4(0.0), vec4(64.0, 64.0, 64.0, 1.0));
  float w = uBlend * valid;
  vec4 outC = cur;
  if (w > 0.001) {
    vec4 hist = texture(uHistory, prev);
    // Reject corrupted history samples (NaN/Inf) so an artifact can never persist across frames.
    if (!any(isnan(hist)) && !any(isinf(hist))) outC = mix(cur, hist, w);
  }
  outColor = outC;
}
`;

// Precomputes tileable 3D noise textures one z-slice per draw.
// uKind 0 (shape, RGBA 128^3): Perlin-Worley base in R; Worley fBm at 4, 8, 16 cells in GBA.
// uKind 1 (detail, RGB 64^3, mipmapped): Worley fBm at 2, 4, 8 cells in RGB.
const NOISE_BAKE = `#version 300 es
precision highp float;
uniform float uZ;
uniform float uKind;
uniform float uSize;
out vec4 outColor;

// pcg3d integer hash (Jarzynski & Olano, 2020).
vec3 hash33(vec3 c, float seed) {
  uint s = uint(seed);
  uvec3 v = uvec3(ivec3(c)) + uvec3(s * 7919u, s * 104729u, s * 1299709u);
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return vec3(v) * (1.0 / 4294967296.0);
}

float worley(vec3 p, float period, float seed) {
  vec3 x = p * period;
  vec3 i = floor(x);
  vec3 f = x - i;
  float d = 1.0;
  for (int k = 0; k < 27; k++) {
    vec3 o = vec3(float(k % 3), float((k / 3) % 3), float(k / 9)) - 1.0;
    vec3 r = o + hash33(mod(i + o, period), seed) - f;
    d = min(d, dot(r, r));
  }
  return sqrt(d);
}

float worleyFbm(vec3 p, float freq, float seed) {
  float f0 = clamp((1.0 - worley(p, freq, seed)) * 1.25 - 0.12, 0.0, 1.0);
  float f1 = clamp((1.0 - worley(p, freq * 2.0, seed + 1.0)) * 1.25 - 0.12, 0.0, 1.0);
  float f2 = clamp((1.0 - worley(p, freq * 4.0, seed + 2.0)) * 1.25 - 0.12, 0.0, 1.0);
  return f0 * 0.625 + f1 * 0.25 + f2 * 0.125;
}

float corner(vec3 i, vec3 o, vec3 f, float period, float seed) {
  vec3 v = hash33(mod(i + o, period), seed) * 2.0 - 1.0;
  float l = length(v);
  vec3 g = l > 1e-4 ? v / l : vec3(0.0, 1.0, 0.0);
  return dot(g, f - o);
}

float perlin(vec3 p, float period, float seed) {
  vec3 x = p * period;
  vec3 i = floor(x);
  vec3 f = x - i;
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = corner(i, vec3(0.0, 0.0, 0.0), f, period, seed);
  float b = corner(i, vec3(1.0, 0.0, 0.0), f, period, seed);
  float c = corner(i, vec3(0.0, 1.0, 0.0), f, period, seed);
  float d = corner(i, vec3(1.0, 1.0, 0.0), f, period, seed);
  float e = corner(i, vec3(0.0, 0.0, 1.0), f, period, seed);
  float g = corner(i, vec3(1.0, 0.0, 1.0), f, period, seed);
  float h = corner(i, vec3(0.0, 1.0, 1.0), f, period, seed);
  float k = corner(i, vec3(1.0, 1.0, 1.0), f, period, seed);
  return mix(mix(mix(a, b, u.x), mix(c, d, u.x), u.y), mix(mix(e, g, u.x), mix(h, k, u.x), u.y), u.z);
}

float perlinFbm(vec3 p, float freq, float seed) {
  float s = 0.0;
  float amp = 1.0;
  float w = 0.0;
  for (int o = 0; o < 5; o++) {
    s += amp * perlin(p, freq, seed + float(o));
    w += amp;
    amp *= 0.5;
    freq *= 2.0;
  }
  return s / w;
}

void main() {
  vec3 p = vec3(gl_FragCoord.xy / uSize, uZ);
  if (uKind < 0.5) {
    float pf = clamp(perlinFbm(p, 4.0, 1.0) * 1.15 + 0.5, 0.0, 1.0);
    float wf = worleyFbm(p, 4.0, 11.0);
    float low = (1.0 - wf) * 0.45;
    float pw = clamp((pf - low) / max(1.0 - low, 0.001), 0.0, 1.0);
    outColor = vec4(pw, worleyFbm(p, 4.0, 21.0), worleyFbm(p, 8.0, 31.0), worleyFbm(p, 16.0, 41.0));
  } else {
    outColor = vec4(worleyFbm(p, 2.0, 51.0), worleyFbm(p, 4.0, 61.0), worleyFbm(p, 8.0, 71.0), 1.0);
  }
}
`;
