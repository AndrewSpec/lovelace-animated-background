// Lightning flash and bolt.

// Ambient lightning flash in the single-pass main.
const SKY_FLASH_FRAG = `
  col += vec3(0.55, 0.6, 0.8) * uFlash * 0.1 * exp(-abs(az - uFlashAz) * 2.0) * smoothstep(-0.1, 0.3, hh);
`;

// Lightning bolt compositing in the single-pass main.
const SKY_BOLT_FRAG = `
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
`;
