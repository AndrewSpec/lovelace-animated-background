// Rainbow arcs.

// Rainbow opposite the sun (42 degree primary arc, faint secondary on higher quality).
const SKY_RAINBOW_FRAG = `
  // Rainbow opposite the sun (42 degree primary arc, faint secondary on higher quality).
  if (uRainbow > 0.001 && rd.y > 0.02) {
    float ca = acos(clamp(dot(rd, -uSunDir), -1.0, 1.0));
    float r1 = gauss(ca, 0.752, 0.010);
    float g1 = gauss(ca, 0.730, 0.011);
    float b1 = gauss(ca, 0.708, 0.012);
    vec3 rb = vec3(r1, g1, b1) * 0.55;
    if (uFx > 2.5) {
      rb += vec3(gauss(ca, 0.96, 0.02), gauss(ca, 0.94, 0.02), gauss(ca, 0.92, 0.02)) * 0.18;
    }
    col += rb * uRainbow * smoothstep(0.0, 0.08, rd.y) * (0.7 + 0.3 * (1.0 - uCover));
  }
`;
