// Aurora curtains.

// Aurora curtains: one band everywhere, a second curtain on non-lite quality.
const SKY_AURORA_FRAG = `
  // Aurora curtains: one band everywhere, a second curtain on non-lite quality.
  if (uAurora > 0.001 && uNight > 0.02) {
    float n1 = noise1(azB * 1.6 + uTime * 0.03);
    float n2 = noise1(azB * 3.1 - uTime * 0.022 + 7.0);
    float ray = 0.55 + 0.45 * noise1(azB * 42.0 + uTime * 0.25);
    float y1 = 0.16 + 0.10 * n1 + 0.12 * sin(azB * 2.0 + n2 * 3.0);
    float d1 = (hh - y1) / 0.16;
    float band = exp(-d1 * d1) * ray;
    if (uFx > 1.5) {
      float n3 = noise1(azB * 2.3 + 4.0 - uTime * 0.04);
      float y2 = 0.30 + 0.14 * n3;
      float d2 = (hh - y2) / 0.22;
      band += exp(-d2 * d2) * (0.5 + 0.5 * noise1(azB * 30.0 - uTime * 0.2)) * 0.55;
    }
    float aMod = 0.35 + 0.65 * (0.5 + 0.5 * sin(azB * 1.3 + n1 * 4.0 + uTime * 0.02));
    vec3 ac = mix(vec3(0.15, 1.0, 0.55), vec3(0.45, 0.3, 0.95), smoothstep(0.15, 0.55, hh));
    col += ac * band * aMod * uAurora * uNight * smoothstep(0.02, 0.18, hh) * 0.55;
  }
`;
