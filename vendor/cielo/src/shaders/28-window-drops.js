// Near-window rain droplets.

// Drops on a near window pane. Soft, translucent beads with irregular outlines and a faint wet trail; returns (body, highlight, shadow) masks for the compositor.
const SKY_WINDOW_DROPS_FUNC = `
// Drops on a near window pane. Soft, translucent beads with irregular outlines and a
// faint wet trail; returns (body, highlight, shadow) masks for the compositor.
vec3 windowDrops(vec2 p, float amount, float px, float seed) {
  vec2 q = p * 4.6 + seed * 11.3;
  q.y += uTime * 0.03;
  vec2 id = floor(q);
  vec2 f = fract(q) - 0.5;
  float r0 = hash12(id + 4.2 + seed);
  float dens = 0.7 + 0.3 * noise1(p.x * 1.5 + p.y * 2.0 + seed * 7.0);
  if (r0 > amount * 0.72 * dens) return vec3(0.0);
  vec2 o = (vec2(hash12(id + 1.1 + seed), hash12(id + 2.7 + seed)) - 0.5) * 0.44;
  vec2 d = f - o;
  float sr = hash12(id + 9.3 + seed);
  float size = mix(0.06, 0.175, sr * sr) * (0.72 + 0.28 * amount);
  size = max(size, px * 3.0);
  float width = mix(0.68, 1.08, hash12(id + 5.9 + seed));
  // A minority of beads are stretched (about to slide), the rest stay rounder.
  float slide = step(0.82, hash12(id + 13.3 + seed));
  float stretch = mix(0.78, 1.22, hash12(id + 19.9 + seed)) * (1.0 + 0.3 * slide);
  float yy = d.y / (size * stretch);
  float taper = mix(1.0, 0.8, smoothstep(-0.2, 1.0, yy));
  vec2 du = vec2(d.x / (size * width * taper), yy);
  du.x += (hash12(id + 31.7 + seed) - 0.5) * 0.3 * du.y;
  float ph1 = hash12(id + 11.7 + seed) * 6.2831853;
  float ph2 = hash12(id + 17.1 + seed) * 6.2831853;
  // Domain warp gives each bead a lumpy, coalesced outline instead of a symmetric oval.
  vec2 wu = du;
  wu.x += 0.2 * sin(du.y * 2.1 + ph1) + 0.1 * sin(du.y * 4.3 + ph2);
  wu.y += 0.2 * sin(du.x * 1.9 + ph2) + 0.1 * sin(du.x * 3.9 + ph1);
  float ang = atan(wu.y, wu.x);
  float wob = 1.0 + 0.08 * sin(ang * 3.0 + ph1 * 1.3) + 0.06 * sin(ang * 2.0 + ph2 * 1.7) +
    0.04 * sin(ang * 4.0 + ph1 * 2.1) + 0.025 * sin(ang * 5.0 + ph2 * 1.1);
  float dist = length(wu) / wob;
  vec2 dir = wu / max(length(wu), 1e-4);
  // Soft defocused silhouette plus broad refraction shading instead of a crisp oval.
  float body = 1.0 - smoothstep(0.58, 1.08, dist);
  float halo = 1.0 - smoothstep(0.85, 1.5, dist);
  float top = smoothstep(-0.1, 0.9, dir.y);
  float bottom = smoothstep(-0.1, 0.9, -dir.y);
  float rim = smoothstep(0.42, 0.86, dist) * (1.0 - smoothstep(0.88, 1.28, dist));
  float lit = body * 0.14 + rim * bottom * 0.5 + halo * 0.035;
  float dark = rim * top * 0.5 + body * top * 0.04;
  vec2 glPos = vec2((hash12(id + 21.3 + seed) - 0.5) * 0.6, -0.48);
  float gl = 1.0 - smoothstep(0.0, 0.65, length((wu - glPos) * vec2(1.0, 1.6)));
  lit += gl * gl * 0.4 * body;
  // Faint wet trail smeared above the bead.
  float trailOn = step(0.45, hash12(id + 27.9 + seed));
  float tx = d.x + sin(d.y * 12.0 + ph1) * 0.03;
  float trail = (1.0 - smoothstep(0.0, size * width * 0.55, abs(tx))) *
    smoothstep(0.02, 0.16, d.y) * (1.0 - smoothstep(0.28, 0.56, d.y));
  trail *= trailOn * (1.0 - smoothstep(0.35, 0.52, f.y)) * smoothstep(0.35, 0.9, amount) * 0.22;
  lit += trail * 0.6;
  float bodyOut = body * (0.6 + 0.4 * r0);
  return vec3(bodyOut, clamp(lit, 0.0, 1.0), clamp(dark, 0.0, 1.0));
}
`;

// Window droplet compositing inside addPrecip (second layer on uFx > 1.5).
const SKY_WINDOW_DROPS_FRAG = `
  if (uWindowDrops > 0.001) {
    vec3 d1 = windowDrops(sp, uWindowDrops, px, 0.0);
    vec3 lens = col * 0.94 + windowAdd((uAmbTop * 0.4 + uHorizon * 0.2) * 0.35);
    col = mix(col, lens, d1.x * 0.24);
    vec3 glintCol = windowAdd((uAmbTop + uHorizon) * 0.35 +
      vec3(0.06, 0.065, 0.07) * (1.0 - uNight * 0.5));
    col += glintCol * d1.y * 0.6;
    col *= 1.0 - d1.z * 0.24;
    if (uFx > 1.5) {
      vec3 d2 = windowDrops(sp * 2.2 + vec2(3.1, 1.7), uWindowDrops * 0.75, px / 2.2, 4.7);
      vec3 lens2 = col * 0.95 + windowAdd((uAmbTop * 0.3 + uHorizon * 0.15) * 0.3);
      col = mix(col, lens2, d2.x * 0.18);
      col += glintCol * d2.y * 0.45;
      col *= 1.0 - d2.z * 0.16;
    }
  }
`;
