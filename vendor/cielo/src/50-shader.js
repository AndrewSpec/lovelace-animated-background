// Assembly of the procedural sky fragment shader (WebGL 1 / GLSL ES 1.00).
// Each shader/effect lives in its own module under ./shaders/; this file only stitches
// the fragments into the constants consumed by 55-cinema.js and 60-renderer.js.
// Raymarch sample counts (STEPS, LSTEPS) are injected as #define directives at compile time.
// With CLOUD_TEX defined (cinema tier) the clouds come from the accumulated cloud pass in
// 55-cinema.js instead of the inline raymarch, and light shafts are added on top.

// Uniforms and helpers shared by the sky shader and the cinema cloud pass.
const SKY_COMMON =
  SKY_UNIFORMS +
  SKY_CLOUD_CONSTANTS +
  SKY_NOISE +
  SKY_TERRAIN_FUNCS +
  SKY_MATH +
  SKY_SKY_DOME;

const SKY_FRAG =
  SKY_PRECISION +
  SKY_COMMON +
  SKY_SKY_FUNCS +
  SKY_CLOUD_FUNCS +
  SKY_CREST_FUNCS +
  SKY_PRECIP_FUNCS +
  SKY_WINDOW_DROPS_FUNC +
  SKY_BIRD_GLYPH +
  SKY_PRECIP_SECTION +
  "\n#ifdef COMPOSITE\n" +
  SKY_COMPOSITE_MAIN +
  "\n#else\n" +
  SKY_MAIN +
  "\n#endif\n";
