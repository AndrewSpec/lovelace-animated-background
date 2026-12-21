// Precipitation particles, mix helpers and addPrecip compositor.

// Screen-space rain and flake layers.
const SKY_PRECIP_FUNCS = `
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
`;

// Precipitation helper and addPrecip section; owns the seasonal and window-droplet seams.
const SKY_PRECIP_SECTION = `
#ifndef SKY_ONLY
vec3 precipMix(vec3 col, vec3 c, float a) {
#ifdef COMPOSITE
  // The sky target stores tone-mapped linear light, so match that domain for particles.
  c = softClip(max(c * uExposure, vec3(0.0)));
#endif
  return mix(col, c, a);
}

vec3 windowAdd(vec3 c) {
#ifdef COMPOSITE
  return c * uExposure;
#else
  return c;
#endif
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
${SKY_SEASON_PRECIP_FRAG}
${SKY_WINDOW_DROPS_FRAG}
  return col;
}
#endif
`;

// Precipitation call in the single-pass main (skipped for the linear SKY_ONLY target).
const SKY_MAIN_PRECIP_FRAG = `
#ifndef SKY_ONLY
  vec2 sp = vec2(gl_FragCoord.x / uRes.y, uv.y);
  col = addPrecip(col, sp, uPx);
#endif
`;
