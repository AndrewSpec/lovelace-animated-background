// Low-precision solar and lunar ephemeris (accurate to a few arcminutes), based on
// Jean Meeus / Astronomy Answers formulas. Uses plain function declarations so unit
// tests can evaluate this file directly in a vm context.

var RAD = Math.PI / 180;
var OBLIQUITY = RAD * 23.4397;

// Julian days elapsed since the J2000.0 epoch (2000-01-01T12:00:00Z).
function astroDays(ms) {
  return ms / 86400000 - 10957.5;
}

function rightAscension(l, b) {
  return Math.atan2(Math.sin(l) * Math.cos(OBLIQUITY) - Math.tan(b) * Math.sin(OBLIQUITY), Math.cos(l));
}

function declination(l, b) {
  return Math.asin(Math.sin(b) * Math.cos(OBLIQUITY) + Math.cos(b) * Math.sin(OBLIQUITY) * Math.sin(l));
}

function siderealTime(d, lw) {
  return RAD * (280.16 + 360.9856235 * d) - lw;
}

function wrapPi(a) {
  a = (a + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
}

function sunCoords(d) {
  var M = RAD * (357.5291 + 0.98560028 * d);
  var C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  var L = M + C + RAD * 102.9372 + Math.PI;
  return { dec: declination(L, 0), ra: rightAscension(L, 0) };
}

function moonCoords(d) {
  var L = RAD * (218.316 + 13.176396 * d);
  var M = RAD * (134.963 + 13.064993 * d);
  var F = RAD * (93.272 + 13.22935 * d);
  var l = L + RAD * 6.289 * Math.sin(M);
  var b = RAD * 5.128 * Math.sin(F);
  return { ra: rightAscension(l, b), dec: declination(l, b), dist: 385001 - 20905 * Math.cos(M) };
}

// Convert equatorial coordinates (RA, Dec) to local horizon coordinates
// (altitude and clockwise azimuth from north), in radians.
function horizontalPosition(d, lat, lon, ra, dec) {
  var phi = RAD * lat;
  var H = siderealTime(d, RAD * -lon) - ra;
  var alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  var azSouth = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
  var az = azSouth + Math.PI;
  return { alt: alt, az: az - 2 * Math.PI * Math.floor(az / (2 * Math.PI)) };
}

function sunPosition(ms, lat, lon) {
  var d = astroDays(ms);
  var c = sunCoords(d);
  var p = horizontalPosition(d, lat, lon, c.ra, c.dec);
  p.dec = c.dec;
  return p;
}

function moonPosition(ms, lat, lon) {
  var d = astroDays(ms);
  var c = moonCoords(d);
  return horizontalPosition(d, lat, lon, c.ra, c.dec);
}

// Lunar illumination fraction [0, 1] and cycle phase [0, 1):
// 0 = new moon, 0.25 = first quarter, 0.5 = full moon, 0.75 = last quarter.
function moonIllumination(ms) {
  var d = astroDays(ms);
  var s = sunCoords(d);
  var m = moonCoords(d);
  var sdist = 149598000;
  var phi = Math.acos(
    Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra)
  );
  var inc = Math.atan2(sdist * Math.sin(phi), m.dist - sdist * Math.cos(phi));
  var angle = Math.atan2(
    Math.cos(s.dec) * Math.sin(s.ra - m.ra),
    Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra)
  );
  return {
    fraction: (1 + Math.cos(inc)) / 2,
    phase: 0.5 + (0.5 * inc * (angle < 0 ? -1 : 1)) / Math.PI,
  };
}

// Apparent horizon threshold accounting for solar semidiameter and atmospheric refraction (-0.833 deg).
var SUN_HORIZON = RAD * -0.833;

// Finds sunrise and sunset crossings in [fromMs, toMs] as [{ t, type: "rise" | "set" }].
// Coarse 10-minute sampling with 12-iteration bisection handles polar day and night safely.

function sunEvents(fromMs, toMs, lat, lon) {
  var out = [];
  var step = 600000;
  var prevT = fromMs;
  var prevUp = sunPosition(prevT, lat, lon).alt > SUN_HORIZON;
  for (var t = fromMs + step; t <= toMs + step; t += step) {
    var up = sunPosition(t, lat, lon).alt > SUN_HORIZON;
    if (up !== prevUp) {
      var a = prevT;
      var b = t;
      for (var i = 0; i < 12; i++) {
        var mid = (a + b) / 2;
        if (sunPosition(mid, lat, lon).alt > SUN_HORIZON === prevUp) a = mid;
        else b = mid;
      }
      var when = Math.round((a + b) / 2);
      if (when >= fromMs && when <= toMs) out.push({ t: when, type: up ? "rise" : "set" });
    }
    prevT = t;
    prevUp = up;
  }
  return out;
}

function isSunUp(ms, lat, lon) {
  return sunPosition(ms, lat, lon).alt > SUN_HORIZON;
}

// Returns continuous nighttime spans [[startMs, endMs], ...] within [fromMs, toMs] for graph shading.
function nightIntervals(fromMs, toMs, lat, lon) {
  var events = sunEvents(fromMs, toMs, lat, lon);
  var out = [];
  var start = isSunUp(fromMs, lat, lon) ? null : fromMs;
  for (var i = 0; i < events.length; i++) {
    var e = events[i];
    if (e.type === "set") start = e.t;
    else if (start !== null) {
      out.push([start, e.t]);
      start = null;
    }
  }
  if (start !== null) out.push([start, toMs]);
  return out;
}
