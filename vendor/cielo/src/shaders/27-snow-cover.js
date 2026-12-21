// Snow ground colour and snow cover on layers/foreground.

// Snow ground colour definition in the single-pass main.
const SKY_SNOW_GROUND_FRAG = `
  vec3 snowGroundCol = mix(vec3(0.10, 0.12, 0.16), vec3(0.86, 0.90, 0.95), 1.0 - uNight);
`;

// Snow cap seam in the scene layer loop.
const SKY_SNOW_CAP_FRAG = `
        float cap = (1.0 - smoothstep(0.0, 0.05, c - hh)) * uSnowCover;
        rc = mix(rc, snowGroundCol * (0.55 + 0.45 * uExposure), cap * 0.75);
`;

// Ground snow cover seam in the foreground shading block.
const SKY_SNOW_COVER_FRAG = `
      if (uSnowCover > 0.001) g = mix(g, snowGroundCol * (0.55 + 0.45 * uExposure), uSnowCover * 0.6);
`;
