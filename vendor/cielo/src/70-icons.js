// Procedural SVG weather and metric icons.
// Weather glyphs target a 48x48 viewBox, inherit currentColor with card-background
// knockout plates for proper theme contrast, and respect prefers-reduced-motion.

const CLOUD_D = "M15 36h19a8 8 0 0 0 1.2-15.9A11 11 0 0 0 14.3 22.6A6.75 6.75 0 0 0 15 36z";
const MOON_D = "M31 8.5A15.5 15.5 0 1 0 39.5 31A12.5 12.5 0 0 1 31 8.5z";

const svgCloud = (transform = "", extra = "") =>
  `<g class="cloud ${extra}"${transform ? ` transform="${transform}"` : ""}><path class="plate" d="${CLOUD_D}"/><path class="body" d="${CLOUD_D}"/></g>`;

function svgSun(cx, cy, r, rIn, rOut) {
  let rays = "";
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const c = Math.cos(a);
    const s = Math.sin(a);
    rays += `<line x1="${(cx + c * rIn).toFixed(2)}" y1="${(cy + s * rIn).toFixed(2)}" x2="${(cx + c * rOut).toFixed(2)}" y2="${(cy + s * rOut).toFixed(2)}"/>`;
  }
  return `<g class="sun"><g class="rays">${rays}</g><circle class="disc" cx="${cx}" cy="${cy}" r="${r}"/></g>`;
}

const svgMoon = (transform = "") =>
  `<g class="moon"${transform ? ` transform="${transform}"` : ""}><path class="plate" d="${MOON_D}"/><path class="body" d="${MOON_D}"/></g>`;

const svgSparkle = (x, y, s, delay) =>
  `<path class="spark" style="animation-delay:${delay}s" d="M${x} ${y - s}l${s * 0.32} ${s * 0.68} ${s * 0.68} ${s * 0.32}-${s * 0.68} ${s * 0.32}-${s * 0.32} ${s * 0.68}-${s * 0.32}-${s * 0.68}-${s * 0.68}-${s * 0.32} ${s * 0.68}-${s * 0.32}z"/>`;

const svgDrop = (x, y, delay, len = 6) =>
  `<line class="drop" style="animation-delay:${delay}s" x1="${x}" y1="${y}" x2="${x - len * 0.4}" y2="${y + len}"/>`;

const svgFlake = (x, y, delay) => `<circle class="flake" style="animation-delay:${delay}s" cx="${x}" cy="${y}" r="2.3"/>`;

const svgHail = (x, y, delay) => `<circle class="hailstone" style="animation-delay:${delay}s" cx="${x}" cy="${y}" r="2.5"/>`;

const svgBolt = (transform = "") =>
  `<path class="bolt"${transform ? ` transform="${transform}"` : ""} d="M26.5 28.5l-6.5 9.5h5.2l-2.8 8.5 9.6-11.6h-5.3l3.3-6.4z"/>`;

const svgWind = (transform = "") =>
  `<g class="wind"${transform ? ` transform="${transform}"` : ""}><path style="animation-delay:0s" d="M6 18h21a5 5 0 1 0-5-5"/><path style="animation-delay:.4s" d="M6 26h30a5 5 0 1 1-5 5"/><path style="animation-delay:.8s" d="M10 34h14"/></g>`;

function weatherIconBody(cond, night) {
  const precipCloud = svgCloud("translate(0 -5)");
  switch (cond) {
    case "sunny":
      return night ? svgMoon("translate(-2 1)") + svgSparkle(40, 11, 3.2, 0) + svgSparkle(9, 33, 2.4, 1.3) : svgSun(24, 24, 8.5, 13, 17.5);
    case "clear-night":
      return svgMoon("translate(-2 1)") + svgSparkle(40, 11, 3.2, 0) + svgSparkle(9, 33, 2.4, 1.3);
    case "partlycloudy":
      return (night ? svgMoon("translate(-1 -2) scale(.62)") : svgSun(17, 17, 6.2, 9.8, 13.2)) + svgCloud("translate(6 6) scale(.82)");
    case "cloudy":
      return svgCloud("translate(14 2) scale(.68)", "back") + svgCloud("translate(-3 3)");
    case "fog":
      return (
        svgCloud("translate(0 -7)") +
        `<g class="fogl"><line x1="9" y1="35" x2="37" y2="35"/><line style="animation-delay:.6s" x1="13" y1="40.5" x2="41" y2="40.5"/><line style="animation-delay:1.2s" x1="9" y1="46" x2="31" y2="46"/></g>`
      );
    case "rainy":
      return precipCloud + `<g class="rain">${svgDrop(18, 34, 0)}${svgDrop(26, 35, 0.45)}${svgDrop(34, 34, 0.9)}</g>`;
    case "pouring":
      return (
        precipCloud +
        `<g class="rain heavy">${svgDrop(13, 34, 0, 8)}${svgDrop(19.5, 36, 0.3, 8)}${svgDrop(26, 34, 0.6, 8)}${svgDrop(32.5, 36, 0.15, 8)}${svgDrop(39, 34, 0.45, 8)}</g>`
      );
    case "lightning":
      return precipCloud + svgBolt();
    case "lightning-rainy":
      return precipCloud + svgBolt() + `<g class="rain">${svgDrop(15, 34, 0)}${svgDrop(36, 34, 0.5)}</g>`;
    case "snowy":
      return precipCloud + `<g class="snow">${svgFlake(16, 37, 0)}${svgFlake(24.5, 41.5, 0.7)}${svgFlake(33, 37, 1.4)}</g>`;
    case "snowy-rainy":
      return precipCloud + `<g class="rain">${svgDrop(17, 34, 0)}${svgDrop(34, 34, 0.6)}</g><g class="snow">${svgFlake(25.5, 39, 0.3)}</g>`;
    case "hail":
      return precipCloud + `<g class="hail">${svgHail(17, 37.5, 0)}${svgHail(25.5, 42, 0.35)}${svgHail(34, 37.5, 0.7)}</g>`;
    case "windy":
      return svgWind();
    case "windy-variant":
      return svgCloud("translate(4 -4) scale(.8)") + svgWind("translate(0 12) scale(.9)");
    case "exceptional":
      return `<g class="warn"><path d="M24 7.5L42.5 39.5H5.5z"/><line x1="24" y1="19" x2="24" y2="29"/><circle cx="24" cy="34.2" r="1.2"/></g>`;
    default:
      return svgCloud("translate(-1 0)", "unknown");
  }
}

function weatherIcon(cond, night, opts = {}) {
  const size = opts.size || 32;
  const pos = opts.x !== undefined ? ` x="${opts.x.toFixed(1)}" y="${opts.y.toFixed(1)}"` : "";
  const cls = opts.animate === false ? "wi" : "wi anim";
  return `<svg class="${cls}" viewBox="0 0 48 48" width="${size}" height="${size}"${pos} aria-hidden="true" focusable="false">${weatherIconBody(cond, night)}</svg>`;
}

// 24x24 stroke icons for metric badges and controls.
const METRIC_ICONS = {
  feels_like: '<path d="M10 4.5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0z"/><path d="M12 9v6.5"/>',
  wind: '<path d="M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7"/>',
  wind_gust: '<path d="M3 7h9a3 3 0 1 0-3-3M3 11h15a3 3 0 1 1-3 3M3 15h9M3 19h5"/>',
  humidity: '<path d="M12 3.5s-6 6.6-6 11a6 6 0 0 0 12 0c0-4.4-6-11-6-11z"/>',
  precipitation: '<path d="M3.5 12a8.5 8.5 0 0 1 17 0z"/><path d="M12 12v6.5a2 2 0 0 1-4 0"/>',
  uv_index:
    '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  pressure: '<path d="M4.5 17a7.5 7.5 0 1 1 15 0"/><path d="M12 17l3.5-4.5"/>',
  visibility: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  dew_point: '<path d="M8 4.5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0z"/><path d="M18 9s-2.5 2.8-2.5 4.5a2.5 2.5 0 0 0 5 0C20.5 11.8 18 9 18 9z"/>',
  cloud_coverage: '<path d="M7.5 18h9.5a4 4 0 0 0 .5-8 5.5 5.5 0 0 0-10.6 1.3A3.4 3.4 0 0 0 7.5 18z"/>',
  sunrise: '<path d="M3 19h18M7 19a5 5 0 0 1 10 0M12 4v6M9 7l3-3 3 3"/>',
  sunset: '<path d="M3 19h18M7 19a5 5 0 0 1 10 0M12 4v6M9 7l3 3 3-3"/>',
  now: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v3.7h3.7"/><path d="M12 8.5V12l2.6 1.6"/>',
};

const metricIcon = (key) =>
  `<svg class="mi" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${METRIC_ICONS[key] || ""}</svg>`;

const windArrow = (deg) =>
  `<svg class="arrow" viewBox="0 0 24 24" aria-hidden="true" focusable="false" style="transform:rotate(${((deg + 180) % 360).toFixed(0)}deg)"><path d="M12 3l5.5 15L12 15l-5.5 3z"/></svg>`;
