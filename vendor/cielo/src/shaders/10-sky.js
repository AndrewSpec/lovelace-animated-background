// Sky dome gradient, stars, Milky Way, moon and sun. The sky dome is part of the shared base; the night and solar fragments are inserted in the single-pass main.

// Sky dome radiance function; sharp = 0 omits the tight solar corona so horizon samples reused for haze and fog do not stretch into a vertical glare band.
const SKY_SKY_DOME = `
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

// Night-sky and moon disc helpers.
const SKY_SKY_FUNCS = `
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
`;

// Stars and Milky Way compositing in the single-pass main.
const SKY_NIGHT_FRAG = `
  if (uNight > 0.001 && hh > -0.05) {
    float above = smoothstep(-0.02, 0.12, hh);
    float azStar = az + uTime * 0.0008;
    col += (starField(azStar, hh) + milkyWay(azStar, hh)) * uNight * above;
  }
  if (uMoonVis > 0.001) col += moonDisc(rd) * uMoonVis;
`;

// Solar disc compositing in the single-pass main.
const SKY_SUN_FRAG = `
  if (uSunVis > 0.001) {
    float mu = dot(rd, uSunDir);
    // Attenuate the solar disc under overcast skies while leaving a muted glow in fog.
    float veil = (1.0 - smoothstep(0.7, 0.92, uCover)) * (1.0 - 0.7 * uFog);
    col += uSunCol * smoothstep(0.9988, 0.99905, mu) * 9.0 * uSunVis * veil;
  }
`;
