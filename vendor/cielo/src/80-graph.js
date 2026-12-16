// Hourly forecast SVG generator: condition icons, temperature-mapped monotone spline,
// precipitation probability bars, nighttime shading, and sunrise/sunset markers.
// Returns coordinate helpers so scrubbing moves the cursor without rebuilding the SVG.

const GRAPH_H = 160;
const G = {
  pad: 18,
  iconY: 4,
  iconSize: 22,
  curveTop: 52,
  curveBottom: 100,
  barBase: 126,
  barMax: 17,
  axisY: 150,
  bandTop: 32,
  bandBottom: 130,
};

// Fritsch-Carlson monotone cubic Hermite tangents to prevent curve overshoot between hours.
function monotoneSlopes(xs, ys) {
  const n = xs.length;
  const m = new Array(n).fill(0);
  if (n < 2) return m;
  const d = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i] || 1));
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const k = 3 / Math.sqrt(s);
      m[i] = k * a * d[i];
      m[i + 1] = k * b * d[i];
    }
  }
  return m;
}

function monotonePath(xs, ys, m) {
  let p = `M${xs[0].toFixed(1)},${ys[0].toFixed(1)}`;
  for (let i = 0; i < xs.length - 1; i++) {
    const h = xs[i + 1] - xs[i];
    p += `C${(xs[i] + h / 3).toFixed(1)},${(ys[i] + (m[i] * h) / 3).toFixed(1)} ${(xs[i + 1] - h / 3).toFixed(1)},${(ys[i + 1] - (m[i + 1] * h) / 3).toFixed(1)} ${xs[i + 1].toFixed(1)},${ys[i + 1].toFixed(1)}`;
  }
  return p;
}

function monotoneAt(xs, ys, m, x) {
  const n = xs.length;
  if (n === 1 || x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  let i = 0;
  while (i < n - 2 && xs[i + 1] < x) i++;
  const h = xs[i + 1] - xs[i];
  const k = (x - xs[i]) / h;
  const k2 = k * k;
  const k3 = k2 * k;
  return (2 * k3 - 3 * k2 + 1) * ys[i] + (k3 - 2 * k2 + k) * h * m[i] + (-2 * k3 + 3 * k2) * ys[i + 1] + (k3 - k2) * h * m[i + 1];
}

// Builds the hourly graph markup and coordinate transforms for the given data window.
// Options: { uid, width, points, t0, t1, now, unit, fmtTemp, fmtHour, fmtTime,
//            hourOf, nights, events, labels }
function buildGraph(o) {
  const W = Math.max(o.width, 120);
  const pts = o.points.filter((p) => p.temp !== undefined);
  if (pts.length < 2) return null;
  const left = G.pad;
  const right = W - G.pad;
  const span = Math.max(o.t1 - o.t0, 1);
  const xOf = (t) => left + ((t - o.t0) / span) * (right - left);
  const tOf = (x) => o.t0 + ((clamp(x, left, right) - left) / (right - left)) * span;

  let lo = Math.min(...pts.map((p) => p.temp));
  let hi = Math.max(...pts.map((p) => p.temp));
  const minRange = isFahrenheit(o.unit) ? 7 : 4;
  if (hi - lo < minRange) {
    const mid = (hi + lo) / 2;
    lo = mid - minRange / 2;
    hi = mid + minRange / 2;
  }
  const yOf = (v) => G.curveBottom - ((v - lo) / (hi - lo)) * (G.curveBottom - G.curveTop);

  const xs = pts.map((p) => xOf(p.t));
  const ys = pts.map((p) => yOf(p.temp));
  const ms = monotoneSlopes(xs, ys);
  const path = monotonePath(xs, ys, ms);

  // Align axis labels to clean clock multiples on hourly series, or to actual slots on sparse
  // twice_daily / daily series so multi-day points are never skipped by modulo checks.
  const sparse = !!(o.mode && o.mode !== "hourly");
  const perHour = (right - left) / (span / 3600000);
  const steps = [1, 2, 3, 4, 6, 8, 12, 24];
  const step = steps.find((s) => s * perHour >= 46) || 24;
  const labeled = [];
  if (sparse) {
    pts.forEach((p, i) => {
      const prev = labeled.length ? xs[labeled[labeled.length - 1]] : -1e9;
      if (i === 0 || xs[i] - prev >= 44) labeled.push(i);
    });
  } else {
    pts.forEach((p, i) => {
      const near = labeled.length && xs[i] - xs[labeled[labeled.length - 1]] < step * perHour * 0.7;
      if (i === 0 && o.now >= p.t - 1800000 && o.now < p.t + 3600000) {
        labeled.push(i);
      } else if (o.hourOf(p.t) % step === 0 && !near) {
        labeled.push(i);
      }
    });
  }

  const id = (s) => `cw-${o.uid}-${s}`;
  // Anchor the color gradient to fixed physical temperatures so hues stay consistent across days.
  const gLo = fromCelsius(-15, o.unit);
  const gHi = fromCelsius(42, o.unit);
  const stops = TEMP_STOPS.map((s) => {
    const off = (fromCelsius(s[0], o.unit) - gLo) / (gHi - gLo);
    return `<stop offset="${off.toFixed(4)}" style="stop-color:${tempStopColor(s)}"/>`;
  }).join("");

  let out = `<svg class="graph-svg" viewBox="0 0 ${W} ${GRAPH_H}" width="${W}" height="${GRAPH_H}" aria-hidden="true">`;
  out += `<defs><linearGradient id="${id("t")}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${yOf(gLo).toFixed(1)}" y2="${yOf(gHi).toFixed(1)}">${stops}</linearGradient>`;
  out += `<linearGradient id="${id("f")}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`;
  out += `<mask id="${id("m")}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${GRAPH_H}"><rect x="0" y="${G.curveTop - 6}" width="${W}" height="${G.barBase - G.curveTop + 6}" fill="url(#${id("f")})"/></mask></defs>`;

  for (const [a, b] of o.nights) {
    const x1 = Math.max(xOf(a), left - 8);
    const x2 = Math.min(xOf(b), right + 8);
    if (x2 - x1 < 1) continue;
    out += `<rect class="night" x="${x1.toFixed(1)}" y="${G.bandTop}" width="${(x2 - x1).toFixed(1)}" height="${G.bandBottom - G.bandTop}" rx="8"/>`;
  }

  // Precipitation probability (or normalized volume) bars along the baseline.
  const barW = sparse ? clamp(((right - left) / Math.max(pts.length, 1)) * 0.18, 4, 10) : clamp(perHour * 0.55, 2, 10);
  const maxPrecip = Math.max(2, ...pts.map((p) => p.precip || 0));
  pts.forEach((p, i) => {
    let k = p.prob !== undefined ? p.prob / 100 : p.precip !== undefined ? Math.min(p.precip / maxPrecip, 1) : 0;
    if (!(k > 0.005)) return;
    const h = Math.max(2, k * G.barMax);
    out += `<rect class="bar" x="${(xs[i] - barW / 2).toFixed(1)}" y="${(G.barBase - h).toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(2, barW / 2).toFixed(1)}"/>`;
  });
  out += `<line class="baseline" x1="${left - 6}" x2="${right + 6}" y1="${G.barBase + 0.5}" y2="${G.barBase + 0.5}"/>`;

  const areaPath = `${path}L${xs[xs.length - 1].toFixed(1)},${G.barBase}L${xs[0].toFixed(1)},${G.barBase}Z`;
  out += `<path class="area" d="${areaPath}" fill="url(#${id("t")})" mask="url(#${id("m")})"/>`;
  out += `<path class="curve" d="${path}" stroke="url(#${id("t")})"/>`;

  // Place sunrise/sunset times on the hour axis. On hourly graphs they suppress colliding hour
  // ticks (except the first); on sparse multi-day graphs forecast slot labels keep priority.
  const sunEvents = o.events.filter((e) => e.t >= o.t0 && e.t <= o.t1).map((e) => ({ ...e, x: xOf(e.t) }));
  const firstX = labeled.length ? xs[labeled[0]] : -1e9;
  let lastX = firstX;
  for (const e of sunEvents) {
    const slotCollision = sparse && labeled.some((i) => Math.abs(xs[i] - e.x) < 40);
    e.label = !slotCollision && Math.abs(e.x - lastX) >= 44;
    if (e.label) lastX = e.x;
  }

  let prevDayKey = null;
  for (let li = 0; li < labeled.length; li++) {
    const i = labeled[li];
    const p = pts[i];
    const x = xs[i];
    out += weatherIcon(p.cond, p.night, { size: G.iconSize, x: x - G.iconSize / 2, y: G.iconY, animate: false });
    out += `<text class="tl" x="${x.toFixed(1)}" y="${(ys[i] - 9).toFixed(1)}">${escapeHtml(o.fmtTemp(p.temp))}</text>`;
    const isNow = i === 0 && o.now >= p.t - 1800000 && o.now < p.t + 3600000;
    let label;
    if (isNow) {
      label = o.labels.now;
    } else if (o.mode === "daily" || p.dailyOnly) {
      label = o.fmtDay ? o.fmtDay(p.t, p.key) : o.fmtHour(p.t);
    } else if (o.mode === "twice_daily" && span > 26 * 3600000 && p.key !== prevDayKey && o.fmtDay) {
      const prevX = li > 0 ? xs[labeled[li - 1]] : -99;
      const nextX = li + 1 < labeled.length ? xs[labeled[li + 1]] : right + 99;
      const room = Math.min(x - prevX, nextX - x);
      const inside = x >= left + 26 && x <= right - 26;
      label = room >= 68 && inside ? `${o.fmtDay(p.t, p.key)} ${o.fmtHour(p.t)}` : o.fmtDay(p.t, p.key);
    } else {
      label = o.fmtHour(p.t);
    }
    prevDayKey = p.key;
    if (sparse || i === labeled[0] || !sunEvents.some((e) => e.label && Math.abs(e.x - x) < 40)) {
      const lx = i === 0 && label.length >= 5 ? Math.max(x, 24) : x;
      out += `<text class="hl${i === 0 ? " first" : ""}" x="${lx.toFixed(1)}" y="${G.axisY}">${escapeHtml(label)}</text>`;
    }
    if (p.prob !== undefined && p.prob >= 20) {
      const k = p.prob / 100;
      out += `<text class="pl" x="${x.toFixed(1)}" y="${(G.barBase - Math.max(2, k * G.barMax) - 3).toFixed(1)}">${escapeHtml(`${Math.round(p.prob)}%`)}</text>`;
    }
  }

  for (const e of sunEvents) {
    const x = e.x;
    const up = e.type === "rise";
    const time = escapeHtml(o.fmtTime(e.t));
    out += `<g class="sunmark" transform="translate(${x.toFixed(1)} ${G.barBase})"><title>${escapeHtml(up ? o.labels.sunrise : o.labels.sunset)} ${time}</title><path d="M-6 0a6 6 0 0 1 12 0"/><path class="arrowhead" d="${up ? "M-2.6 -9.2l2.6-2.6 2.6 2.6" : "M-2.6 -11.8l2.6 2.6 2.6-2.6"}"/></g>`;
    if (e.label) out += `<text class="hl sun" x="${x.toFixed(1)}" y="${G.axisY}" aria-hidden="true">${time}</text>`;
  }

  if (o.now >= o.t0 && o.now <= o.t1) {
    const x = xOf(o.now);
    out += `<circle class="nowdot" cx="${x.toFixed(1)}" cy="${monotoneAt(xs, ys, ms, x).toFixed(1)}" r="3.5"/>`;
  }

  out += `<g class="cursor" style="display:none"><line x1="0" x2="0" y1="${G.bandTop}" y2="${G.barBase}"/><circle class="cdot" cx="0" cy="0" r="5.5"/><g class="cpill"><rect x="-26" y="${G.axisY - 13}" width="52" height="18" rx="9"/><text x="0" y="${G.axisY}"></text></g></g>`;
  out += "</svg>";

  return {
    svg: out,
    xOf,
    tOf,
    yAt: (x) => monotoneAt(xs, ys, ms, x),
    left,
    right,
    width: W,
  };
}
