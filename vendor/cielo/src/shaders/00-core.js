// Core sky shader plumbing shared by every effect: vertex/fullscreen passes, precision, uniforms, noise and math helpers.

// Fullscreen triangle vertex shader.
const SKY_VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

// Separable 5-tap Gaussian that smooths the low-resolution sky target before it is upsampled by the precipitation composite pass. Keeps the sky target at its cheap size while removing the per-pixel ray-march jitter pattern.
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

// Fragment precision preamble (highp where available).
const SKY_PRECISION = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;

// Uniform declarations shared by the sky shader and the cinema cloud pass.
const SKY_UNIFORMS = `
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
`;

// Hash and sampling noise helpers.
const SKY_NOISE = `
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
`;

// Small shared math helpers (safe normalize, phase, gaussian, highlight roll-off).
const SKY_MATH = `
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
`;
