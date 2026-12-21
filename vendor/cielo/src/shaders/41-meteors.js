// Meteor streaks.

// Meteors: brief diagonal streaks, deterministic from time. Extra meteors need quality.
const SKY_METEORS_FRAG = `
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
`;
