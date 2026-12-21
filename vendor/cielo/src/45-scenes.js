// Local adaptation (Animated Background): scene and atmospheric-effect registry.
// Scenes are pure data: up to four silhouette layers plus a foreground surface.
// The shader evaluates them in fixed slots, so changing scenery never recompiles
// the sky program.

const SCENE_SURFACES = {
  meadow: 0,
  sand: 1,
  rock: 2,
  forest: 3,
  city: 4,
  ice: 5,
  water: 6,
  savanna: 7,
};

// kind: "terrain" (fBM, ridged 0..1), "dune", "mesa", "conifer", "city", "acacia".
// base/amp/zero map the 0..1 shape onto screen height: h = base + amp * (shape - zero).
const SCENES = {
  none: { surface: "meadow", layers: [] },
  mountains: {
    surface: "meadow",
    layers: [
      { kind: "terrain", base: 0.035, amp: 0.2, freq: 1.3, seed: 3.0, haze: 0.6, ridged: 0.7, zero: 0.45 },
      { kind: "terrain", base: -0.005, amp: 0.13, freq: 2.2, seed: 11.0, haze: 0.4, ridged: 0.5, zero: 0.45 },
      { kind: "terrain", base: -0.045, amp: 0.075, freq: 3.6, seed: 23.0, haze: 0.2, ridged: 0.25, zero: 0.45 },
    ],
  },
  hills: {
    surface: "meadow",
    layers: [
      { kind: "terrain", base: 0.012, amp: 0.06, freq: 1.1, seed: 3.0, haze: 0.6, ridged: 0, zero: 0.5 },
      { kind: "terrain", base: -0.012, amp: 0.05, freq: 1.7, seed: 11.0, haze: 0.4, ridged: 0, zero: 0.5 },
      { kind: "terrain", base: -0.04, amp: 0.04, freq: 2.6, seed: 23.0, haze: 0.2, ridged: 0, zero: 0.5 },
    ],
  },
  lake: {
    surface: "water",
    tint: [0.95, 1.0, 1.05],
    layers: [
      { kind: "terrain", base: 0.055, amp: 0.1, freq: 2.6, seed: 7.0, haze: 0.55, ridged: 0, zero: 0.5 },
      { kind: "terrain", base: 0.01, amp: 0.05, freq: 4.1, seed: 12.0, haze: 0.35, ridged: 0, zero: 0.5 },
    ],
  },
  coast: {
    surface: "water",
    tint: [0.95, 1.0, 1.08],
    layers: [
      { kind: "dune", base: 0.02, amp: 0.035, freq: 3.2, seed: 5.0, haze: 0.6, ridged: 0, zero: 0.5 },
    ],
  },
  dunes: {
    surface: "sand",
    tint: [1.05, 0.98, 0.86],
    layers: [
      { kind: "dune", base: 0.02, amp: 0.14, freq: 1.8, seed: 4.0, haze: 0.5, ridged: 0, zero: 0.5 },
      { kind: "dune", base: -0.015, amp: 0.1, freq: 2.6, seed: 10.0, haze: 0.32, ridged: 0, zero: 0.5 },
      { kind: "dune", base: -0.05, amp: 0.07, freq: 3.7, seed: 18.0, haze: 0.16, ridged: 0, zero: 0.5 },
    ],
  },
  forest: {
    surface: "forest",
    tint: [0.94, 1.0, 0.96],
    layers: [
      { kind: "conifer", base: 0.035, amp: 0.16, freq: 2.4, seed: 6.0, haze: 0.55, ridged: 0, zero: 0.4 },
      { kind: "conifer", base: -0.005, amp: 0.12, freq: 3.3, seed: 14.0, haze: 0.38, ridged: 0, zero: 0.4 },
      { kind: "conifer", base: -0.045, amp: 0.09, freq: 4.4, seed: 21.0, haze: 0.22, ridged: 0, zero: 0.4 },
    ],
  },
  city: {
    surface: "city",
    tint: [0.96, 0.97, 1.0],
    layers: [
      { kind: "city", base: 0.05, amp: 0.18, freq: 3.0, seed: 3.0, haze: 0.5, ridged: 0, zero: 0.3 },
      { kind: "city", base: 0.015, amp: 0.16, freq: 4.2, seed: 9.0, haze: 0.34, ridged: 0, zero: 0.3 },
      { kind: "city", base: -0.03, amp: 0.14, freq: 5.6, seed: 17.0, haze: 0.2, ridged: 0, zero: 0.3 },
    ],
  },
  arctic: {
    surface: "ice",
    tint: [0.92, 0.98, 1.04],
    layers: [
      { kind: "terrain", base: 0.03, amp: 0.2, freq: 2.2, seed: 8.0, haze: 0.55, ridged: 0.85, zero: 0.5 },
      { kind: "terrain", base: -0.02, amp: 0.12, freq: 3.4, seed: 16.0, haze: 0.35, ridged: 0.5, zero: 0.5 },
    ],
  },
  canyon: {
    surface: "rock",
    tint: [1.06, 0.94, 0.84],
    layers: [
      { kind: "mesa", base: 0.02, amp: 0.22, freq: 1.7, seed: 3.0, haze: 0.5, ridged: 0, zero: 0.35 },
      { kind: "mesa", base: -0.02, amp: 0.16, freq: 2.4, seed: 9.0, haze: 0.32, ridged: 0, zero: 0.35 },
      { kind: "mesa", base: -0.055, amp: 0.12, freq: 3.2, seed: 15.0, haze: 0.18, ridged: 0, zero: 0.35 },
    ],
  },
  savanna: {
    surface: "savanna",
    tint: [1.04, 0.99, 0.88],
    layers: [
      { kind: "terrain", base: 0.025, amp: 0.035, freq: 2.0, seed: 4.0, haze: 0.6, ridged: 0, zero: 0.5 },
      { kind: "acacia", base: -0.015, amp: 0.09, freq: 2.8, seed: 11.0, haze: 0.38, ridged: 0, zero: 0.4 },
    ],
  },
};

const SCENE_NAMES = Object.keys(SCENES);

// Spatial hash of a scene name to the per-frame uniform state used by the shader.
const _sceneCache = {};
function sceneState(name) {
  const key = typeof name === "string" && SCENES[name] ? name : "mountains";
  if (_sceneCache[key]) return _sceneCache[key];
  const scene = SCENES[key];
  const layerA = new Float32Array(16);
  const layerB = new Float32Array(16);
  const kindId = { terrain: 0, dune: 1, mesa: 2, conifer: 3, city: 4, acacia: 5 };
  const count = Math.min(scene.layers.length, 4);
  for (let i = 0; i < count; i++) {
    const L = scene.layers[i];
    layerA[i * 4] = kindId[L.kind] || 0;
    layerA[i * 4 + 1] = L.base;
    layerA[i * 4 + 2] = L.amp;
    layerA[i * 4 + 3] = L.freq;
    layerB[i * 4] = L.seed;
    layerB[i * 4 + 1] = L.haze;
    layerB[i * 4 + 2] = L.ridged || 0;
    layerB[i * 4 + 3] = L.zero === undefined ? 0.5 : L.zero;
  }
  const state = {
    name: key,
    id: key === "none" ? 0 : 1,
    layerCount: count,
    surface: SCENE_SURFACES[scene.surface] === undefined ? 0 : SCENE_SURFACES[scene.surface],
    tint: scene.tint || [1, 1, 1],
    layerA,
    layerB,
  };
  _sceneCache[key] = state;
  return state;
}

// Effect keys and their accepted levels. Defaults match the add-on form and docs.
const EFFECT_KEYS = [
  "aurora", "meteors", "rainbow", "halo", "birds", "puddles",
  "window_drops", "mist", "season", "wind_effects", "snow_cover", "heat_shimmer",
];
const EFFECT_DEFAULTS = {
  aurora: "auto", meteors: "auto", rainbow: "auto", halo: "auto", birds: "auto",
  puddles: "auto", window_drops: "off", mist: "auto", season: "auto",
  wind_effects: "auto", snow_cover: "auto", heat_shimmer: "auto",
};
const EFFECT_LEVELS = { light: 0.35, medium: 0.65, heavy: 1 };

function seasonInfo(t, lat) {
  const month = new Date(t).getUTCMonth(); // 0 = January
  const north = !(lat < 0);
  let mode = month >= 2 && month <= 4 ? 1 : month >= 5 && month <= 7 ? 2 : month >= 8 && month <= 10 ? 3 : 4;
  if (!north) mode = ((mode + 1) % 4) + 1; // spring <-> autumn, summer <-> winter
  return { mode, name: ["spring", "summer", "autumn", "winter"][mode - 1] };
}
