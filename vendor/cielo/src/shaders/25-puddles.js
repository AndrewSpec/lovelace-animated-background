// Puddles on ground surfaces.

// Puddle mask and ripple highlight in the ground shading block.
const SKY_PUDDLES_FRAG = `
      if (uPuddles > 0.001) {
        float pmask = smoothstep(0.52, 0.72, noise1(azB * 6.0 + 1.0) * 0.6 + noise1(azB * 13.0 + 2.0) * 0.4) * depth;
        vec3 pcol = mix(uAmbTop, hz, 0.45) * 1.05 + uGlow * 0.12 * gs;
        g = mix(g, pcol, pmask * 0.55 * uPuddles);
        float ring = sin((hh - cf) * 180.0 - uTime * 6.0) * 0.5 + 0.5;
        g += vec3(0.04, 0.05, 0.06) * ring * pmask * uPuddles * (0.3 + 0.7 * uRain);
      }
`;
