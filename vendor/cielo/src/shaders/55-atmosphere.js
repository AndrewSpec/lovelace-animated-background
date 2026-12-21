// Fog, rain curtain and haze.

// Fog, rain curtain and haze compositing in the single-pass main.
const SKY_ATMOSPHERE_FRAG = `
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
`;
