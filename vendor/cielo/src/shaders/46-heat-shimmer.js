// Heat shimmer near the horizon.

// Heat shimmer compositing in the single-pass main.
const SKY_HEAT_SHIMMER_FRAG = `
  if (uHeatShimmer > 0.001) {
    float hb = (1.0 - smoothstep(0.02, 0.07, abs(hh))) * uHeatShimmer;
    float hs = sin(azB * 55.0 + hh * 140.0 + uTime * 1.6) * 0.5 + 0.5;
    col = mix(col, hz * 1.05, hb * 0.12 * hs);
    col += (hz - col) * hb * 0.05 * (noise1(azB * 30.0 + hh * 60.0 + uTime * 2.0) - 0.5);
  }
`;
