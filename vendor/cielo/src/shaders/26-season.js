// Seasonal tint and seasonal particles.

// Season tint definition in the single-pass main.
const SKY_SEASON_TINT_FRAG = `
  vec3 seasonTint = vec3(1.0);
  if (uSeason > 0.001) {
    if (uSeasonMode < 1.5) seasonTint = vec3(0.95, 1.06, 0.9);
    else if (uSeasonMode < 2.5) seasonTint = vec3(0.92, 1.05, 0.86);
    else if (uSeasonMode < 3.5) seasonTint = vec3(1.12, 0.86, 0.55);
    else seasonTint = vec3(0.92, 0.98, 1.08);
    seasonTint = mix(vec3(1.0), seasonTint, uSeason);
  }
`;

// Seasonal particles (petals, fireflies, leaves, dust) inside addPrecip.
const SKY_SEASON_PRECIP_FRAG = `
  if (uSeason > 0.01) {
    if (uSeasonMode < 1.5) {
      float petal = flakeLayer(sp, 8.0, 0.6, 0.4, px, 12.0, 3.0, 0.55);
      col = precipMix(col, vec3(1.0, 0.8, 0.88) * (0.6 + 0.4 * (1.0 - uNight)), clamp(petal, 0.0, 1.0) * 0.7 * uSeason);
    } else if (uSeasonMode < 2.5) {
      if (uNight > 0.15) {
        float ff = flakeLayer(sp, 4.5, 0.08, 0.3, px, 14.0, 2.6, 0.6);
        float tw = 0.45 + 0.55 * sin(uTime * 2.2 + sp.x * 30.0);
        col += vec3(0.75, 0.95, 0.3) * ff * (0.5 + 0.5 * tw) * uSeason * uNight * 0.9;
      }
    } else if (uSeasonMode < 3.5) {
      float leaf = flakeLayer(sp, 7.0, 1.1, 0.45, px, 16.0, 3.4, 0.4);
      col = precipMix(col, vec3(0.9, 0.5, 0.22) * (0.55 + 0.45 * (1.0 - uNight)), clamp(leaf, 0.0, 1.0) * 0.75 * uSeason);
    } else {
      float dust = flakeLayer(sp, 9.0, 0.7, 0.4, px, 18.0, 2.4, 0.12);
      col = precipMix(col, vec3(0.92, 0.95, 1.0) * (0.5 + 0.5 * (1.0 - uNight)), clamp(dust, 0.0, 1.0) * 0.7 * uSeason);
    }
  }
`;
