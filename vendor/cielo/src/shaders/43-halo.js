// 22 degree sun/moon halo.

// 22 degree halo around the sun or moon when thin cloud/fog is present.
const SKY_HALO_FRAG = `
  // 22 degree halo around the sun or moon when thin cloud/fog is present.
  if (uHalo > 0.001) {
    vec3 hsrc = uSunVis > uMoonVis * 0.6 ? uSunDir : uMoonDir;
    float hang = acos(clamp(dot(rd, hsrc), -1.0, 1.0));
    float ring = gauss(hang, 0.38, 0.022) * 0.35 + gauss(hang, 0.42, 0.05) * 0.08;
    vec3 hc = mix(vec3(1.0, 0.95, 0.85), vec3(0.75, 0.85, 1.0), smoothstep(0.36, 0.42, hang));
    col += hc * ring * uHalo * max(uSunVis, uMoonVis) * 1.2;
  }
`;
