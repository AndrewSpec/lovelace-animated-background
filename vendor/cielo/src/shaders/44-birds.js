// Bird silhouettes.

// Tiny V-shaped bird silhouette in aspect-corrected screen coordinates.
const SKY_BIRD_GLYPH = `
// Tiny V-shaped bird silhouette in aspect-corrected screen coordinates.
float birdGlyph(vec2 uv, float aspect, vec2 pos, float size, float flap) {
  vec2 d = (uv - pos) * vec2(aspect, 1.0) / size;
  float wing = abs(d.x);
  float y = d.y + wing * wing * 0.55 - wing * 0.18 + flap * wing * 0.12;
  float body = 1.0 - smoothstep(0.0, 0.22, abs(y));
  return body * (1.0 - smoothstep(0.7, 1.0, wing));
}
`;

// Bird flock compositing in the single-pass main.
const SKY_BIRDS_FRAG = `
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
`;
