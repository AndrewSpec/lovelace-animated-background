// Ground mist.

// Mist band compositing in the single-pass main.
const SKY_MIST_FRAG = `
  if (uMist > 0.001) {
    float mn = noise3(vec3(azB * 2.2 + uTime * 0.02, hh * 12.0, uTime * 0.015));
    float mb = uMist * exp(-abs(hh - 0.015) * 12.0) * (0.5 + 0.5 * mn) * (0.4 + 0.6 * (1.0 - uNight * 0.5));
    col = mix(col, fogc * 1.03, clamp(mb * 0.65, 0.0, 0.85));
  }
`;
