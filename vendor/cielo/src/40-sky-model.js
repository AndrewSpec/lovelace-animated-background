// Maps timestamp, coordinates, and weather state into linear-space uniform targets
// consumed by the WebGL sky shader.

// Baseline visual profile per Home Assistant weather condition.
// cover: fractional cloud coverage [0, 1]; dark: storm optical darkening [0, 1];
// remaining fields encode normalized effect intensities [0, 1].
var CONDITION_LOOK = {
  sunny: { cover: 0.1 },
  "clear-night": { cover: 0.08 },
  partlycloudy: { cover: 0.47 },
  cloudy: { cover: 0.9, dark: 0.25 },
  fog: { cover: 0.6, dark: 0.1, fog: 1 },
  rainy: { cover: 0.93, dark: 0.45, rain: 0.55 },
  pouring: { cover: 1, dark: 0.75, rain: 1 },
  lightning: { cover: 0.92, dark: 0.7, lightning: 1 },
  "lightning-rainy": { cover: 1, dark: 0.8, rain: 0.8, lightning: 1 },
  snowy: { cover: 0.93, dark: 0.2, snow: 0.75 },
  "snowy-rainy": { cover: 0.93, dark: 0.4, rain: 0.4, snow: 0.45 },
  hail: { cover: 0.96, dark: 0.6, hail: 0.85, rain: 0.3 },
  windy: { cover: 0.32, wind: 1 },
  "windy-variant": { cover: 0.66, dark: 0.15, wind: 1 },
  exceptional: { cover: 0.75, dark: 0.5, haze: 1 },
};

function conditionLook(cond) {
  var base = { cover: 0.4, dark: 0, rain: 0, snow: 0, hail: 0, fog: 0, lightning: 0, wind: 0, haze: 0 };
  var look = CONDITION_LOOK[cond] || {};
  for (var k in look) base[k] = look[k];
  return base;
}

// Solar-altitude palette keyframes in degrees, authored in sRGB and converted to linear space:
// [altDeg, zenith, horizon, sunGlow, directLight, glowStrength, lightStrength, sunsetBand]
var SKY_KEYS = [
  [-90, "#03050b", "#0c1324", "#000000", "#000000", 0, 0, 0],
  [-18, "#050915", "#111a31", "#000000", "#000000", 0, 0, 0],
  [-12, "#08112b", "#172042", "#241a3e", "#000000", 0.35, 0, 0.3],
  [-8, "#0f1a40", "#34345e", "#5c3159", "#000000", 0.6, 0, 0.7],
  [-4, "#182a5c", "#74506f", "#b5525a", "#c0402a", 0.85, 0.14, 1],
  [-1, "#22397a", "#c97564", "#ff6a3d", "#ff4d1f", 1, 0.55, 1],
  [2, "#2c4d95", "#eea079", "#ff8a4c", "#ff7a3a", 1, 0.9, 1],
  [6, "#3462ad", "#f1c39c", "#ffae6c", "#ffad6a", 0.8, 1.15, 0.75],
  [12, "#3a72c3", "#d4dfeb", "#ffd9a8", "#ffe1bd", 0.55, 1.35, 0.3],
  [25, "#2f71cf", "#b0d0ee", "#fff1dc", "#fff3e6", 0.4, 1.5, 0.05],
  [45, "#2a69ca", "#a2c7ee", "#ffffff", "#ffffff", 0.3, 1.55, 0],
  [90, "#2565c4", "#9dc4ed", "#ffffff", "#ffffff", 0.3, 1.6, 0],
].map(function (k) {
  return { alt: k[0], zenith: hexLin(k[1]), horizon: hexLin(k[2]), glow: hexLin(k[3]), light: hexLin(k[4]), glowK: k[5], lightK: k[6], sunsetK: k[7] };
});

var GREY_DAY_Z = hexLin("#7f8996");
var GREY_DAY_H = hexLin("#aab2bc");
var GREY_NIGHT_Z = hexLin("#0b0e14");
var GREY_NIGHT_H = hexLin("#151920");
var RIDGE_DAY = hexLin("#46566b");
var RIDGE_NIGHT = hexLin("#030407");
var SNOW_DAY = hexLin("#c9d3de");
var SNOW_NIGHT = hexLin("#1d2330");
var DUST = hexLin("#b0844f");
var MOONLIGHT = [0.62, 0.7, 0.9];

function v3mix(a, b, k) {
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}
function v3scale(a, s) {
  return [a[0] * s, a[1] * s, a[2] * s];
}
function v3add(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function v3norm(a) {
  var l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
function v3lum(a) {
  return a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;
}

function paletteAt(altDeg) {
  var i = 0;
  while (i < SKY_KEYS.length - 2 && SKY_KEYS[i + 1].alt < altDeg) i++;
  var a = SKY_KEYS[i];
  var b = SKY_KEYS[i + 1];
  var k = clamp((altDeg - a.alt) / (b.alt - a.alt), 0, 1);
  k = k * k * (3 - 2 * k);
  return {
    zenith: v3mix(a.zenith, b.zenith, k),
    horizon: v3mix(a.horizon, b.horizon, k),
    glow: v3mix(a.glow, b.glow, k),
    light: v3mix(a.light, b.light, k),
    glowK: lerp(a.glowK, b.glowK, k),
    lightK: lerp(a.lightK, b.lightK, k),
    sunsetK: lerp(a.sunsetK, b.sunsetK, k),
  };
}

// Computes camera framing oriented toward the equator (south in the northern hemisphere).
// Compresses azimuth so sunrise and sunset remain inside the viewport margins, and
// compresses elevation so solar noon stays visible within the card aspect ratio.
function viewFrame(ms, lat, hfov) {
  var yaw = lat >= 0 ? Math.PI : 0;
  var dec = sunCoords(astroDays(ms)).dec;
  var phi = lat * RAD;
  var x = Math.sin(dec) / Math.max(Math.cos(phi), 0.01);
  var riseAz = Math.acos(clamp(x, -1, 1));
  var dev = clamp(Math.abs(wrapPi(riseAz - yaw)), 35 * RAD, 170 * RAD);
  var kAz = clamp((hfov * 0.5 * 0.84) / dev, 0.3, 1.25);
  var noon = Math.PI / 2 - Math.abs(phi - dec);
  var kEl = noon > 0 ? Math.min(1, (25 * RAD) / noon) : 1;
  return { yaw: yaw, kAz: kAz, kEl: kEl };
}

function viewDir(az, alt, frame) {
  var rel = wrapPi(az - frame.yaw) * frame.kAz;
  var el = alt > 0 ? alt * frame.kEl : alt;
  var ce = Math.cos(el);
  return [Math.sin(rel) * ce, Math.sin(el), Math.cos(rel) * ce];
}

// Builds the shader target state for a timestamp and forecast sample.
// Input: { t, lat, lon, hfov, cond, cloud (0..100), precip (mm/h), windMs, bearing, tempC }
function buildSkyTarget(o) {
  var frame = viewFrame(o.t, o.lat, o.hfov);
  var sun = sunPosition(o.t, o.lat, o.lon);
  var moon = moonPosition(o.t, o.lat, o.lon);
  var ill = moonIllumination(o.t);
  var altDeg = sun.alt / RAD;
  var moonAltDeg = moon.alt / RAD;
  var P = paletteAt(altDeg);
  var c = conditionLook(o.cond);

  var wet = c.rain || c.snow || c.hail || c.lightning;
  var cover = c.cover;
  if (o.cloud !== undefined) {
    cover = clamp(0.2 * c.cover + 0.8 * (o.cloud / 100), 0, 1);
    if (wet) cover = Math.max(cover, 0.85);
  }
  var rain = c.rain;
  var snow = c.snow;
  var hail = c.hail;
  if (o.precip !== undefined && wet) {
    var k = clamp(0.45 + o.precip / 3, 0.45, 1.25);
    rain = clamp(rain * k * 1.3, 0, 1);
    snow = clamp(snow * k * 1.3, 0, 1);
    hail = clamp(hail * k * 1.3, 0, 1);
  }

  var dayF = smooth(-8, 8, altDeg);
  var nightF = 1 - dayF;
  var overcast = smooth(0.55, 1, cover) * (0.75 + 0.25 * c.dark);
  var storm = 1 - 0.55 * c.dark;
  var gz = v3scale(v3mix(GREY_NIGHT_Z, GREY_DAY_Z, dayF), storm);
  var gh = v3scale(v3mix(GREY_NIGHT_H, GREY_DAY_H, dayF), storm);
  var zenith = v3mix(P.zenith, gz, overcast);
  var horizon = v3mix(P.horizon, gh, overcast);
  if (c.fog) {
    var l = v3lum(horizon) * 1.15;
    horizon = v3mix(horizon, [l, l, l * 1.03], 0.6 * c.fog);
    zenith = v3mix(zenith, horizon, 0.55 * c.fog);
  }
  if (c.haze) {
    horizon = v3mix(horizon, v3scale(DUST, 0.15 + 0.85 * dayF), 0.55 * c.haze);
    zenith = v3mix(zenith, v3scale(DUST, 0.08 + 0.4 * dayF), 0.35 * c.haze);
  }
  var glow = v3scale(P.glow, P.glowK * (1 - 0.92 * overcast) * (1 - 0.5 * c.fog));

  var sunDir = viewDir(sun.az, sun.alt, frame);
  var moonDir = viewDir(moon.az, moon.alt, frame);

  var sunI = P.lightK;
  var moonI = smooth(-2, 10, moonAltDeg) * ill.fraction * 0.16 * nightF;
  var sunLight = v3scale(P.light, sunI);
  var moonLight = v3scale(MOONLIGHT, moonI);
  var w = sunI / (sunI + moonI + 1e-4);
  var lightDir = sunI + moonI > 1e-4 ? v3norm(v3mix(moonDir, sunDir, w)) : [0, 1, 0];
  var lightCol = v3scale(v3add(sunLight, moonLight), 1 - 0.6 * c.dark);

  var ambTop = v3add(v3scale(zenith, 0.9), v3scale(horizon, 0.25));
  var ambBot = v3add(v3scale(horizon, 0.5), v3scale(zenith, 0.12));
  ambTop = v3add(ambTop, [0.006, 0.008, 0.016]);
  // Subtle warm bounce on nocturnal overcast clouds to simulate ambient ground light.
  ambBot = v3add(ambBot, v3scale([0.03, 0.022, 0.014], nightF * cover));
  ambTop = v3add(ambTop, v3scale(moonLight, 0.3));
  ambTop = v3scale(ambTop, 1 - 0.45 * c.dark);
  ambBot = v3scale(ambBot, 1 - 0.45 * c.dark);

  var ridge = v3scale(v3mix(RIDGE_NIGHT, RIDGE_DAY, dayF), 1 - 0.35 * c.dark);
  var snowGround = Math.max(c.snow, o.tempC !== undefined && o.tempC < -1 && cover > 0.6 ? 0.4 : 0);
  if (snowGround) ridge = v3mix(ridge, v3mix(SNOW_NIGHT, SNOW_DAY, dayF), 0.65 * snowGround);

  // Phase angle in radians for lunar disc shading; mirrored in the southern hemisphere.
  var phaseAngle = ill.phase * 2 * Math.PI * (o.lat >= 0 ? 1 : -1);

  var windMs = (o.windMs || 0) + c.wind * 9;
  var toward = (o.bearing === undefined ? 270 : o.bearing + 180) * RAD;
  var rel = wrapPi(toward - frame.yaw);
  // Enforce a minimum lateral wind component so cloud drift remains visible across
  // the viewport even when wind blows directly toward or away from the camera.
  var side = Math.sin(rel);
  side = (side < 0 ? -1 : 1) * Math.max(Math.abs(side), 0.6);
  var ahead = Math.cos(rel);
  var wl = Math.sqrt(side * side + ahead * ahead);
  var windDir = [side / wl, ahead / wl];

  // Atmospheric and scene effects: weather-driven auto triggers, capped by the
  // configured level (light/medium/heavy) and fully disabled by "off".
  var sunVis = smooth(-2, 0.5, altDeg);
  var moonVis = smooth(-1, 3, moonAltDeg) * (0.3 + 0.7 * nightF);
  var e = o.effects || {};
  var capFx = function (raw, auto) {
    if (raw === false || raw === "off") return 0;
    if (raw === undefined || raw === "auto" || raw === true) return auto;
    if (raw === "light") return Math.min(auto, 0.35);
    if (raw === "medium") return Math.min(auto, 0.65);
    if (raw === "heavy") return Math.min(auto, 1);
    return 0;
  };
  var tempK = o.tempC === undefined ? 0.6 : clamp(0.35 + 0.65 * smooth(12, -6, o.tempC), 0, 1);
  var auroraAuto = nightF * smooth(0.6, 0.25, cover) * (wet < 0.02 ? 1 : 0.15) * tempK;
  var meteorAuto = nightF * (1 - smooth(0.15, 0.45, cover)) * (wet < 0.05 ? 1 : 0.2) * 0.7;
  var rainbowAuto =
    smooth(0, 5, altDeg) * (1 - smooth(32, 45, altDeg)) *
    clamp(rain * 1.5, 0, 1) * (1 - 0.65 * cover) * (1 - 0.6 * c.fog);
  var thinCloud = smooth(0.08, 0.4, cover) * (1 - smooth(0.75, 0.98, cover));
  var haloAuto =
    Math.max(sunVis, moonVis * 0.6) * clamp(0.15 + 0.85 * thinCloud + 0.6 * c.fog, 0, 1) *
    (1 - 0.6 * overcast);
  var birdsAuto = dayF * (wet < 0.12 ? 1 : 0.15) * (1 - smooth(0.82, 1, cover)) * 0.85;
  var puddleAuto = clamp(rain * 1.2 + hail + snow * 0.5 + (wet > 0.02 ? 0.25 : 0), 0, 1);
  var dropsAuto = smooth(0.45, 0.9, Math.max(rain, hail));
  var humK = o.humidity === undefined ? 0 : smooth(78, 98, o.humidity) * 0.7;
  var spread = o.dewC !== undefined && o.tempC !== undefined ? o.tempC - o.dewC : undefined;
  var dewK = spread === undefined ? 0 : smooth(2.5, 0.2, spread) * 0.8;
  var morning = smooth(-2, 4, altDeg) * (1 - smooth(12, 22, altDeg)) * 0.55;
  var mistAuto = clamp(
    Math.max(c.fog * 1.15, humK + dewK * 0.5, morning * (0.4 + 0.6 * (1 - overcast)),
      rain * 0.3 + 0.15 * (cover > 0.6 ? 1 : 0)),
    0, 1,
  );
  var windAuto = smooth(4.5, 11, windMs);
  var snowCoverAuto = clamp(
    snow * 1.2 + (snowGround ? 0.5 : 0) +
      (o.tempC !== undefined && o.tempC < -2 && cover > 0.55 ? 0.25 : 0),
    0, 1,
  );
  var heatAuto =
    dayF * smooth(28, 34, o.tempC === undefined ? 15 : o.tempC) *
    (1 - smooth(0.35, 0.7, cover)) * (wet < 0.05 ? 1 : 0.1) * (1 - c.fog);
  var seasonAuto = seasonInfo(o.t, o.lat);
  var seasonRaw = e.season;
  var seasonVal;
  var seasonMode;
  if (seasonRaw === false || seasonRaw === "off") {
    seasonVal = 0;
    seasonMode = seasonAuto.mode;
  } else if (seasonRaw === undefined || seasonRaw === "auto" || seasonRaw === true) {
    seasonVal = 1;
    seasonMode = seasonAuto.mode;
  } else if (seasonRaw === "spring" || seasonRaw === "summer" || seasonRaw === "autumn" || seasonRaw === "winter") {
    seasonVal = 1;
    seasonMode = { spring: 1, summer: 2, autumn: 3, winter: 4 }[seasonRaw];
  } else {
    seasonVal = 0;
    seasonMode = seasonAuto.mode;
  }
  var cloudType = overcast > 0.6 || c.fog > 0.6 ? 1 : cover > 0.15 && cover < 0.45 ? 2 : 0;

  return {
    sunDir: sunDir,
    moonDir: moonDir,
    lightDir: lightDir,
    lightCol: lightCol,
    sunCol: v3scale(P.light, (1 - 0.3 * c.dark) * (1 - 0.95 * overcast)),
    zenith: zenith,
    horizon: horizon,
    glow: glow,
    ambTop: ambTop,
    ambBot: ambBot,
    ridge: ridge,
    sunset: P.sunsetK * (1 - 0.7 * overcast),
    sunVis: sunVis,
    moonVis: moonVis,
    moonPhase: phaseAngle,
    moonFrac: ill.fraction,
    night: smooth(-4, -13, altDeg) * (1 - 0.8 * c.fog),
    cover: cover,
    dark: c.dark,
    rain: rain,
    snow: snow,
    hail: hail,
    fog: c.fog,
    haze: c.haze,
    lightning: c.lightning,
    exposure: 1 + 0.7 * nightF,
    windDir: windDir,
    windSpeed: 0.05 + Math.min(windMs, 20) * 0.014,
    slant: -Math.sin(rel) * Math.min(windMs / 14, 1) * 0.35,
    altDeg: altDeg,
    aurora: capFx(e.aurora, auroraAuto),
    meteors: capFx(e.meteors, meteorAuto),
    rainbow: capFx(e.rainbow, rainbowAuto),
    halo: capFx(e.halo, haloAuto),
    birds: capFx(e.birds, birdsAuto),
    puddles: capFx(e.puddles, puddleAuto),
    windowDrops: capFx(e.window_drops, dropsAuto),
    mist: capFx(e.mist, mistAuto),
    season: seasonVal,
    seasonMode: seasonMode,
    windEffects: capFx(e.wind_effects, windAuto),
    snowCover: capFx(e.snow_cover, snowCoverAuto),
    heatShimmer: capFx(e.heat_shimmer, heatAuto),
    cloudType: cloudType,
  };
}

// Target keys interpolated per frame by the card renderer.
var SKY_VEC3 = ["sunDir", "moonDir", "lightDir", "lightCol", "sunCol", "zenith", "horizon", "glow", "ambTop", "ambBot", "ridge"];
var SKY_FLOAT = [
  "sunset", "sunVis", "moonVis", "moonFrac", "night", "cover", "dark", "rain", "snow", "hail",
  "fog", "haze", "exposure", "aurora", "meteors", "rainbow", "halo", "birds", "puddles",
  "windowDrops", "mist", "season", "seasonMode", "windEffects", "snowCover", "heatShimmer", "cloudType",
];
