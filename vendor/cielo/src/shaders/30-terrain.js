// Scenery silhouettes, foreground terrain/water surfaces and scene layers.

// Terrain fBM and scene layer shape functions.
const SKY_TERRAIN_FUNCS = `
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
`;

// Crest silhouettes and aerial-perspective ridge shading.
const SKY_CREST_FUNCS = `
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
`;

// Scene silhouette layer loop; owns the snow cap seam.
const SKY_LAYERS_FRAG = `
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
${SKY_SNOW_CAP_FRAG}
        col = mix(col, rc, 1.0 - smoothstep(c - pxh, c + pxh, hh));
        if (float(i + 1) >= uLayerCount) cf = c;
      }
    }
  }
`;

// Foreground front ridge / water plane and ground surface shading; owns the snow cover and puddle seams.
const SKY_FOREGROUND_FRAG = `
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
${SKY_SNOW_COVER_FRAG}
${SKY_PUDDLES_FRAG}
    }
    g += uGlow * rim * 0.5 + hz * (1.0 - smoothstep(0.0, pxh * 1.5, cf - hh)) * 0.12;
    col = mix(col, g, below);
  }
`;
