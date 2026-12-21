// Main entry points for the composite (two-pass) and single-pass shaders.

// Second pass: upsample the low-resolution tone-mapped sky and draw the precipitation at the output resolution. This is the WebGL 1 path.
const SKY_COMPOSITE_MAIN = `
// Second pass: upsample the low-resolution tone-mapped sky and draw the
// precipitation at the output resolution. This is the WebGL 1 path.
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 col = texture2D(uSky, uv).rgb;
  vec2 sp = vec2(gl_FragCoord.x / uRes.y, uv.y);
  col = addPrecip(col, sp, uPx);
  col = max(col, vec3(0.0));
  col = pow(col, vec3(1.0 / 2.2));
  col += (hash12(gl_FragCoord.xy + fract(uTime) * 17.0) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;

// Single-pass main; stitches the per-effect fragments in draw order.
const SKY_MAIN = `
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float azB = (uv.x - 0.5) * uHfov;
  float az = azB + uPar.x * 0.015;
  float hh = mix(uHMin, uHMax, uv.y) + uPar.y * 0.012;
  vec3 rd = normalize(vec3(sin(az), hh, cos(az)));
  float pxh = (uHMax - uHMin) / uRes.y;
  // Interleaved gradient noise (Jimenez 2014) offsets the initial raymarch step per pixel.
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));

  vec3 col = skyColor(rd, 1.0);
  vec3 hz = skyColor(normalize(vec3(rd.x, 0.03, rd.z)), 0.0);

${SKY_NIGHT_FRAG}
${SKY_SUN_FRAG}
${SKY_AURORA_FRAG}
${SKY_METEORS_FRAG}
${SKY_RAINBOW_FRAG}
${SKY_HALO_FRAG}
${SKY_CLOUDS_FRAG}
${SKY_FLASH_FRAG}
${SKY_BIRDS_FRAG}
${SKY_BOLT_FRAG}
  float cf = uFront;
${SKY_SEASON_TINT_FRAG}
${SKY_SNOW_GROUND_FRAG}
${SKY_LAYERS_FRAG}
${SKY_FOREGROUND_FRAG}
${SKY_ATMOSPHERE_FRAG}
${SKY_MIST_FRAG}
${SKY_HEAT_SHIMMER_FRAG}
${SKY_MAIN_PRECIP_FRAG}
  // Exposure, soft highlight roll-off, gamma encoding, and 8-bit dithering to reduce banding.
  col *= uExposure;
  col = softClip(max(col, vec3(0.0)));
#ifdef SKY_ONLY
  // Linear-light sky target for the precipitation composite pass.
  gl_FragColor = vec4(col, 1.0);
#else
  col = pow(col, vec3(1.0 / 2.2));
  col += (hash12(gl_FragCoord.xy + fract(uTime) * 17.0) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
#endif
}
`;
