// Custom element for Cielo Weather Card: WebGL sky canvas, frosted metric badges,
// interactive hourly graph, daily forecast strip, and kiosk wall panel layout.

const STYLES = `
:host { display: block; }
:host([kiosk]) { height: 100%; }
ha-card { position: relative; overflow: hidden; height: 100%; box-sizing: border-box; }
.wrap {
  container-type: inline-size;
  display: flex; flex-direction: column;
  font-family: var(--ha-font-family-body, Roboto, Noto, sans-serif);
  color: var(--primary-text-color);
  -webkit-font-smoothing: antialiased;
}
[hidden] { display: none !important; }
button { font: inherit; color: inherit; background: none; border: none; margin: 0; padding: 0; cursor: pointer; }

/* Sky hero */
.hero { position: relative; height: var(--cw-sky-height, 220px); cursor: pointer; outline: none; overflow: hidden; }
.hero canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.hero.nogl canvas, .hero.canvas-off canvas { display: none; }
.scrim { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(130% 100% at 0% 0%, rgba(0, 0, 0, 0.28), rgba(0, 0, 0, 0) 62%); }
.overlay {
  position: absolute; inset: 0; box-sizing: border-box;
  padding: var(--ha-space-4, 16px) var(--ha-space-4, 16px) calc(var(--cw-ground) + 12px);
  display: flex; flex-direction: column; gap: var(--ha-space-1, 4px);
  color: var(--text-primary-color, #fff);
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.25), 0 0 16px rgba(0, 0, 0, 0.2);
  pointer-events: none;
}
.hero:focus-visible .overlay { box-shadow: inset 0 0 0 2px var(--primary-color); }
.top { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--ha-space-2, 8px); }
.titles { min-width: 0; }
.place { font-size: var(--ha-font-size-l, 16px); font-weight: var(--ha-font-weight-medium, 500); line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.when { font-size: var(--ha-font-size-s, 12px); line-height: 16px; letter-spacing: 0.4px; opacity: 0.9; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.main { display: flex; align-items: center; gap: var(--ha-space-3, 12px); margin-top: 2px; min-width: 0; }
.temp { display: flex; font-size: 64px; font-weight: var(--ha-font-weight-light, 300); line-height: 1; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
.deg { font-size: 0.6em; line-height: 1.05; margin-left: 1px; opacity: 0.9; }
.desc { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.cond { font-size: var(--ha-font-size-l, 16px); font-weight: var(--ha-font-weight-medium, 500); line-height: 1.25; }
.hilo { font-size: var(--ha-font-size-s, 12px); line-height: 16px; opacity: 0.9; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.now-btn {
  pointer-events: auto; flex: none; display: inline-flex; align-items: center; gap: 6px;
  height: 30px; padding: 0 12px 0 9px; border-radius: var(--ha-border-radius-pill, 9999px);
  border: 1px solid rgba(255, 255, 255, 0.3); background: rgba(0, 0, 0, 0.22);
  -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px);
  font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); text-shadow: none;
  color: var(--text-primary-color, #fff);
}
.now-btn .mi { stroke: currentColor; width: 16px; height: 16px; }
.now-btn:focus-visible { outline: 2px solid var(--text-primary-color, #fff); outline-offset: 2px; }

/* Metric strip anchored over the foreground horizon */
.metrics {
  position: relative; z-index: 2; box-sizing: border-box;
  margin-top: calc(-1 * var(--cw-ground)); height: var(--cw-ground);
  display: flex; align-items: center; gap: var(--ha-space-2, 8px);
  padding: 0 var(--ha-space-4, 16px);
  overflow-x: auto; scrollbar-width: none; cursor: pointer;
}
.metrics::-webkit-scrollbar { display: none; }
/* Apply directional edge fade masks only when horizontal overflow remains on that side. */
.metrics, .daily {
  --fl: 0px; --fr: 0px;
  -webkit-mask-image: linear-gradient(to right, transparent, #000 var(--fl), #000 calc(100% - var(--fr)), transparent);
  mask-image: linear-gradient(to right, transparent, #000 var(--fl), #000 calc(100% - var(--fr)), transparent);
}
.more-l { --fl: 20px; }
.more-r { --fr: 36px; }
.metrics.dragging, .daily.dragging { cursor: grabbing; user-select: none; }
.chip {
  flex: none; display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px);
  height: 36px; padding: 0 12px 0 10px; box-sizing: border-box;
  border-radius: var(--ha-badge-border-radius, 18px);
  /* Translucent glass surface over the sky canvas, consistent across light and dark themes. */
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(0, 0, 0, 0.26);
  -webkit-backdrop-filter: blur(14px) saturate(1.3);
  backdrop-filter: blur(14px) saturate(1.3);
  color: var(--text-primary-color, #fff);
}
.chip .mi { stroke: currentColor; opacity: 0.85; }
.chip .cl, .chip .cv { color: inherit; }
.chip .cl { opacity: 0.78; }
.chip .arrow { fill: currentColor; }
.mi { width: 18px; height: 18px; flex: none; fill: none; stroke: var(--secondary-text-color); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.ct { display: flex; flex-direction: column; gap: 2px; }
.cl { font-size: var(--ha-font-size-xs, 10px); font-weight: var(--ha-font-weight-medium, 500); line-height: 10px; letter-spacing: 0.1px; color: var(--secondary-text-color); white-space: nowrap; }
.cv { display: flex; align-items: center; gap: 3px; font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); line-height: 1.2; color: var(--primary-text-color); white-space: nowrap; font-variant-numeric: tabular-nums; }
.arrow { width: 12px; height: 12px; fill: var(--primary-text-color); transition: transform 300ms ease; }

/* Hourly forecast graph */
.hourly { padding-top: var(--ha-space-2, 8px); }
.graph { position: relative; touch-action: pan-y; cursor: crosshair; outline: none; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; border-radius: var(--ha-border-radius-lg, 12px); }
.graph:focus-visible { box-shadow: inset 0 0 0 2px var(--primary-color); }
.graph-svg { display: block; width: 100%; height: auto; overflow: visible; font-family: inherit; }
.graph-empty { padding: var(--ha-space-6, 24px) var(--ha-space-4, 16px); text-align: center; font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); }
.night { fill: var(--primary-text-color); opacity: 0.045; }
.bar { fill: var(--blue-color, #2196f3); opacity: 0.45; }
.baseline { stroke: var(--divider-color, rgba(0, 0, 0, 0.12)); stroke-width: 1; }
.area { opacity: 0.22; }
.curve { fill: none; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.tl { font-size: 11px; font-weight: 500; fill: var(--primary-text-color); text-anchor: middle; font-variant-numeric: tabular-nums; }
.hl { font-size: 11px; fill: var(--secondary-text-color); text-anchor: middle; font-variant-numeric: tabular-nums; }
.hl.first { font-weight: 500; fill: var(--primary-text-color); }
.hl.sun { font-weight: 500; fill: var(--primary-text-color); }
.pl { font-size: 9.5px; font-weight: 500; fill: var(--blue-color, #2196f3); text-anchor: middle; }
.sunmark path { fill: none; stroke: var(--amber-color, #ffc107); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.nowdot { fill: var(--ha-card-background, var(--card-background-color, #fff)); stroke: var(--primary-text-color); stroke-width: 2; }
.cursor line { stroke: var(--primary-text-color); stroke-width: 1; opacity: 0.4; stroke-dasharray: 3 3; }
.cdot { fill: var(--ha-card-background, var(--card-background-color, #fff)); stroke-width: 3; }
.cpill rect { fill: var(--primary-text-color); }
.cpill text { fill: var(--ha-card-background, var(--card-background-color, #fff)); font-size: 11px; font-weight: 500; text-anchor: middle; font-variant-numeric: tabular-nums; }

/* Daily forecast strip */
.daily { display: flex; gap: var(--ha-space-1, 4px); padding: var(--ha-space-1, 4px) var(--ha-space-3, 12px) var(--ha-space-3, 12px); overflow-x: auto; scrollbar-width: none; }
.daily::-webkit-scrollbar { display: none; }
.day { position: relative; flex: 1 0 46px; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 2px 10px; border-radius: var(--ha-border-radius-lg, 12px); outline: none; -webkit-tap-highlight-color: transparent; }
.day::before { content: ""; position: absolute; inset: 0; border-radius: inherit; background: var(--primary-color); opacity: 0; transition: opacity 180ms ease-in-out; pointer-events: none; }
.day:hover::before { opacity: 0.06; }
.day.sel::before { opacity: 0.12; }
.day:focus-visible { box-shadow: inset 0 0 0 2px var(--primary-color); }
.day > * { position: relative; }
.dn { font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); color: var(--secondary-text-color); white-space: nowrap; }
.day.sel .dn { color: var(--primary-text-color); }
.dp { min-height: 12px; font-size: var(--ha-font-size-xs, 10px); font-weight: var(--ha-font-weight-medium, 500); line-height: 12px; color: var(--blue-color, #2196f3); }
.dh { font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); font-variant-numeric: tabular-nums; }
.dl { font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); font-variant-numeric: tabular-nums; }
.track { position: relative; width: 6px; height: 52px; margin: 3px 0; border-radius: var(--ha-border-radius-pill, 9999px); }
.track::before { content: ""; position: absolute; inset: 0; border-radius: inherit; background: var(--disabled-color, #bdbdbd); opacity: 0.25; }
.fill { position: absolute; inset: 0; border-radius: inherit; }
.tdot { position: absolute; left: 50%; width: 10px; height: 10px; margin: 0 0 -5px -5px; box-sizing: border-box; border-radius: 50%; background: var(--primary-text-color); border: 2px solid var(--ha-card-background, var(--card-background-color, #fff)); }

/* Weather icon palette and CSS animations */
.wi { display: block; overflow: visible; }
.wi .plate { fill: var(--ha-card-background, var(--card-background-color, #fff)); }
.wi .cloud { color: var(--secondary-text-color); }
.wi .cloud .body { fill: currentColor; fill-opacity: 0.14; stroke: currentColor; stroke-width: 2.6; stroke-linejoin: round; }
.wi .cloud.back { opacity: 0.65; }
.wi .sun { color: var(--amber-color, #ffc107); }
.wi .sun .disc { fill: currentColor; fill-opacity: 0.3; stroke: currentColor; stroke-width: 2.6; }
.wi .sun .rays line { stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; }
.wi .moon { color: var(--blue-grey-color, #607d8b); }
.wi .moon .body { fill: currentColor; fill-opacity: 0.22; stroke: currentColor; stroke-width: 2.6; stroke-linejoin: round; }
.wi .spark { fill: var(--amber-color, #ffc107); }
.wi .drop { stroke: var(--blue-color, #2196f3); stroke-width: 2.6; stroke-linecap: round; }
.wi .flake { fill: var(--light-blue-color, #03a9f4); }
.wi .hailstone { fill: var(--cyan-color, #00bcd4); fill-opacity: 0.35; stroke: var(--cyan-color, #00bcd4); stroke-width: 1.6; }
.wi .bolt { fill: var(--amber-color, #ffc107); stroke: var(--amber-color, #ffc107); stroke-width: 1; stroke-linejoin: round; }
.wi .fogl line { stroke: var(--secondary-text-color); stroke-width: 2.6; stroke-linecap: round; }
.wi .wind path { fill: none; stroke: var(--teal-color, #009688); stroke-width: 2.6; stroke-linecap: round; }
.wi .warn path, .wi .warn line { fill: none; stroke: var(--error-color, #db4437); stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }
.wi .warn circle { fill: var(--error-color, #db4437); }
.wi.anim .rays { transform-box: fill-box; transform-origin: center; animation: cw-spin 30s linear infinite; }
.wi.anim .drop { animation: cw-fall 1.4s ease-in infinite; }
.wi.anim .flake { animation: cw-snow 2.6s ease-in-out infinite; }
.wi.anim .hailstone { animation: cw-hail 1.2s ease-in infinite; }
.wi.anim .bolt { animation: cw-bolt 3.2s linear infinite; }
.wi.anim .spark { transform-box: fill-box; transform-origin: center; animation: cw-twinkle 3s ease-in-out infinite; }
.wi.anim .fogl line { animation: cw-drift 4s ease-in-out infinite alternate; }
.wi.anim .wind path { stroke-dasharray: 60 12; animation: cw-wind 3s linear infinite; }
@keyframes cw-spin { to { transform: rotate(360deg); } }
@keyframes cw-fall { 0% { transform: translate(0, -3px); opacity: 0; } 25% { opacity: 1; } 100% { transform: translate(-2px, 5px); opacity: 0; } }
@keyframes cw-snow { 0% { transform: translate(0, -3px); opacity: 0; } 30% { opacity: 1; } 100% { transform: translate(2px, 5px); opacity: 0; } }
@keyframes cw-hail { 0% { transform: translateY(-4px); opacity: 0; } 30% { opacity: 1; } 70% { transform: translateY(3px); } 85% { transform: translateY(1px); } 100% { transform: translateY(3px); opacity: 0; } }
@keyframes cw-bolt { 0%, 7%, 13%, 100% { opacity: 1; } 9% { opacity: 0.25; } 15% { opacity: 0.5; } }
@keyframes cw-twinkle { 0%, 100% { transform: scale(1); opacity: 1; } 50% { transform: scale(0.6); opacity: 0.5; } }
@keyframes cw-drift { from { transform: translateX(-2px); } to { transform: translateX(3px); } }
@keyframes cw-wind { from { stroke-dashoffset: 72; } to { stroke-dashoffset: 0; } }

/* Wall panel layout (kiosk) */
/* Wrapper elements are transparent to layout in standard card mode. */
.deck, .panel { display: contents; }
.wrap.kiosk {
  --cw-pad: clamp(16px, 3.2cqw, 44px);
  position: relative; height: 100%;
  min-height: var(--cw-kiosk-height, calc(100vh - var(--header-height, 56px)));
}
.kiosk .hero { position: absolute; inset: 0; height: auto; }
.kiosk .scrim { background: linear-gradient(to bottom, rgba(0, 0, 0, 0.26), rgba(0, 0, 0, 0) 45%), radial-gradient(110% 80% at 0% 0%, rgba(0, 0, 0, 0.16), rgba(0, 0, 0, 0) 60%); }
.kiosk .overlay {
  padding: var(--cw-pad) var(--cw-pad) calc(var(--cw-ground) + var(--cw-pad) * 0.6);
  display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: auto 1fr; column-gap: var(--cw-pad);
}
.kiosk .top { grid-column: 1 / -1; }
.kiosk .place { font-size: clamp(16px, 1.9cqw, 26px); }
.kiosk .when { font-size: clamp(12px, 1.3cqw, 18px); line-height: 1.4; }
.kiosk .now-btn { height: 40px; padding: 0 16px 0 12px; font-size: var(--ha-font-size-m, 14px); }
.kiosk .now-btn .mi { width: 20px; height: 20px; }
.clock { grid-column: 1; align-self: end; display: flex; flex-direction: column; min-width: 0; }
.ctime { display: flex; align-items: baseline; font-size: clamp(64px, 12cqw, 180px); font-weight: 200; line-height: 0.95; letter-spacing: -0.04em; font-variant-numeric: tabular-nums; white-space: nowrap; }
.cper { font-size: 0.26em; font-weight: var(--ha-font-weight-normal, 400); letter-spacing: 0; margin-left: 0.3em; }
.cdate { font-size: clamp(16px, 2.3cqw, 32px); line-height: 1.3; margin-top: 0.35em; opacity: 0.92; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kiosk .main { grid-column: 2; align-self: end; justify-content: flex-end; gap: clamp(12px, 1.6cqw, 24px); }
.kiosk .temp { font-size: clamp(64px, 9.5cqw, 144px); }
.kiosk .cond { font-size: clamp(18px, 2.4cqw, 34px); }
.kiosk .hilo { font-size: clamp(13px, 1.5cqw, 20px); line-height: 1.4; }
.kiosk .deck { position: absolute; left: var(--cw-pad); right: var(--cw-pad); bottom: var(--cw-pad); z-index: 2; display: flex; flex-direction: column; gap: 12px; }
.kiosk .metrics { margin: 0; height: auto; padding: 0; }
.kiosk .chip { height: 44px; padding: 0 16px 0 12px; }
.kiosk .chip .mi { width: 20px; height: 20px; }
.kiosk .cl { font-size: var(--ha-font-size-s, 12px); line-height: 12px; }
.kiosk .cv { font-size: var(--ha-font-size-m, 14px); }
/* Translucent forecast deck inheriting the active Home Assistant card surface color. */
.kiosk .panel {
  display: block; overflow: hidden; padding: var(--ha-space-2, 8px) var(--ha-space-2, 8px) 0;
  border-radius: var(--ha-border-radius-3xl, 24px);
  background: var(--ha-card-background, var(--card-background-color, #fff));
  background: color-mix(in srgb, var(--ha-card-background, var(--card-background-color, #fff)) 86%, transparent);
  -webkit-backdrop-filter: blur(24px) saturate(1.3);
  backdrop-filter: blur(24px) saturate(1.3);
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.18);
}
@container (max-width: 640px) {
  .kiosk .overlay { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto 1fr auto; }
  .kiosk .main { grid-column: 1; justify-content: flex-start; margin-top: var(--ha-space-3, 12px); }
}
/* Portrait wall panels stack the clock at the top and anchor weather details near the horizon. */
.kiosk.tall .overlay { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto 1fr auto; }
.kiosk.tall .clock { grid-column: 1; grid-row: 2; align-self: start; margin-top: clamp(16px, 5cqw, 56px); }
.kiosk.tall .ctime { font-size: clamp(64px, 22cqw, 210px); }
.kiosk.tall .cdate { font-size: clamp(16px, 4cqw, 34px); }
.kiosk.tall .main { grid-column: 1; grid-row: 4; justify-content: flex-start; margin-top: 0; }
.kiosk.tall .temp { font-size: clamp(56px, 13cqw, 132px); }
.kiosk.tall .cond { font-size: clamp(18px, 3.8cqw, 32px); }
.kiosk.tall .hilo { font-size: clamp(13px, 2.4cqw, 20px); }
/* Wide wall panels place hourly and daily sections side by side to preserve vertical sky area. */
.kiosk.split .panel { display: flex; align-items: center; }
.kiosk.split .hourly { flex: 1.4 1 0; min-width: 0; }
.kiosk.split .day { flex-basis: 48px; }
.kiosk.split .daily { flex: 1 1 0; min-width: 0; align-self: stretch; align-items: center; border-left: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12)); }
/* Hide the daily strip when vertical space is too constrained for both forecast rows. */
.kiosk.compact .daily { display: none !important; }

/* Alert banner and responsive container overrides */
.alert { position: relative; margin: var(--ha-space-4, 16px); padding: var(--ha-space-3, 12px); border-radius: var(--ha-border-radius-lg, 12px); overflow: hidden; --alert-color: var(--warning-color, #ffa600); }
.alert::before { content: ""; position: absolute; inset: 0; background: var(--alert-color); opacity: 0.12; }
.alert span { position: relative; }
.wrap.missing .hero, .wrap.missing .metrics, .wrap.missing .hourly, .wrap.missing .daily { display: none !important; }

@container (max-width: 420px) {
  .metrics { gap: 6px; padding: 0 var(--ha-space-3, 12px); }
  .chip { gap: 6px; padding: 0 10px 0 8px; }
  /* Visually hidden on narrow cards while remaining accessible to screen readers. */
  .chip .cl { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
}
@container (max-width: 340px) {
  .temp { font-size: 52px; }
  .overlay { padding-left: var(--ha-space-3, 12px); padding-right: var(--ha-space-3, 12px); }
  .cond { font-size: var(--ha-font-size-m, 14px); }
}
@container (min-width: 560px) {
  .temp { font-size: 76px; }
  .cond { font-size: var(--ha-font-size-xl, 20px); }
  .day { flex-basis: 56px; }
  .track { height: 60px; }
}
@media (prefers-reduced-motion: reduce) {
  .wi.anim * { animation: none !important; }
  .arrow { transition: none; }
}
`;

const TEMPLATE = `
<ha-card>
  <div class="wrap">
    <div class="hero canvas-off" role="button" tabindex="0">
      <canvas aria-hidden="true"></canvas>
      <div class="scrim"></div>
      <div class="overlay">
        <div class="top">
          <div class="titles"><div class="place"></div><div class="when"></div></div>
          <button class="now-btn" type="button" hidden>${'<svg class="mi" viewBox="0 0 24 24" aria-hidden="true">' + METRIC_ICONS.now + "</svg>"}<span class="now-label"></span></button>
        </div>
        <div class="clock" hidden><div class="ctime"><span class="cnum"></span><span class="cper"></span></div><div class="cdate"></div></div>
        <div class="main">
          <div class="temp"><span class="tv"></span><span class="deg">°</span></div>
          <div class="desc"><div class="cond"></div><div class="hilo"></div></div>
        </div>
      </div>
    </div>
    <div class="deck">
      <div class="metrics"></div>
      <div class="panel">
        <div class="hourly">
          <div class="graph" tabindex="0" role="slider" aria-valuemin="0" aria-valuemax="100"></div>
          <div class="graph-empty" hidden></div>
        </div>
        <div class="daily" role="group"></div>
      </div>
    </div>
    <div class="alert" hidden><span></span></div>
  </div>
</ha-card>
`;

const SCENERY = { none: 0, mountains: 1, hills: 2, lake: 1, coast: 1, dunes: 1, forest: 1, city: 1, arctic: 1, canyon: 1, savanna: 1 };
const IDLE_RESET_MS = 45000;

// Local adaptation (Animated Background): precipitation intensity levels.
// "auto" keeps the upstream weather-driven amount and all shader layers.
// Other levels cap the weather-driven amount and reduce the layers evaluated.
const PRECIP_LEVELS = {
  off: { amount: 0, layers: 0 },
  light: { amount: 0.35, layers: 1 },
  medium: { amount: 0.65, layers: 2 },
  heavy: { amount: 1, layers: 3 },
};
const PRECIP_EFFECTS = ["rain", "snow", "hail"];
const PRECIP_DEFAULT_LAYERS = { rain: 3, snow: 3, hail: 2 };
const PERF_WARMUP_MS = 12000;
const PERF_RETRY_MS = 20000;

// Shared LRU pool of cards currently holding a live WebGL context. Keeps total active
// contexts safely below mobile browser limits (8 on Chrome Android, 16 on desktop).
const ACTIVE_GL = new Set();

function maxGlContexts() {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  const coarse = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || coarse;
  if (!mobile) return 12;
  const minDim = typeof screen !== "undefined" ? Math.min(screen.width || 0, screen.height || 0) : 0;
  return minDim >= 700 ? 6 : 4;
}

function normalizeForecast(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((f) => ({
      t: Date.parse(f.datetime),
      temp: num(f.temperature),
      low: num(f.templow),
      cond: f.condition,
      precip: num(f.precipitation),
      prob: num(f.precipitation_probability),
      wind: num(f.wind_speed),
      gust: num(f.wind_gust_speed),
      bearing: bearingDeg(f.wind_bearing),
      humidity: num(f.humidity),
      uv: num(f.uv_index),
      cloud: num(f.cloud_coverage),
      apparent: num(f.apparent_temperature),
      dew: num(f.dew_point),
      pressure: num(f.pressure),
      isDay: f.is_daytime,
    }))
    .filter((f) => Number.isFinite(f.t))
    .sort((a, b) => a.t - b.t);
}

const CONDITION_RANK = ["sunny", "clear-night", "windy", "partlycloudy", "windy-variant", "cloudy", "fog", "rainy", "snowy-rainy", "snowy", "pouring", "hail", "lightning", "lightning-rainy", "exceptional"];

class CieloWeatherCard extends HTMLElement {
  static getConfigElement() {
    return document.createElement(EDITOR_TYPE);
  }

  static getStubConfig(hass) {
    const id = Object.keys(hass?.states || {}).find((e) => e.startsWith("weather."));
    return { entity: id || "" };
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._uid = Math.random().toString(36).slice(2, 8);
    this._forecast = { hourly: null, daily: null, twice_daily: null };
    this._dataVersion = 0;
    this._unsubs = [];
    this._subToken = 0;
    this._subKey = null;
    this._sel = null;
    this._hover = null;
    this._dayKey = null;
    this._time = Math.random() * 500;
    this._wind = [Math.random() * 200, Math.random() * 200];
    this._par = [0, 0];
    this._parTarget = [0, 0];
    this._flash = { v: 0, t: 99, az: 0, bolt: 0, seed: 0, next: 2.5, hasBolt: false };
    this._view = { w: 0, h: 0, hfov: 2, hMin: -0.4, hMax: 0.7, front: -0.1 };
    this._ground = 52;
    this._perf = { ema: 0, slowFor: 0 };
    this._runFor = 0;
    this._onVisibility = () => this._startLoop();
    this._tick = this._tick.bind(this);
  }

  // Home Assistant Lovelace card API

  setConfig(config) {
    if (!config || typeof config !== "object") throw new Error("Invalid card configuration.");
    if (config.entity && !String(config.entity).startsWith("weather.")) {
      throw new Error("Cielo Weather Card requires an entity in the weather domain.");
    }
    const prevEntity = this._config?.entity;
    if (this._config && this._config.quality !== config.quality) this._cinemaOff = false;
    this._config = { ...DEFAULTS, ...config };
    if (!Array.isArray(this._config.metrics)) this._config.metrics = DEFAULTS.metrics.slice();
    this._build();
    if (prevEntity !== this._config.entity) {
      this._sel = this._hover = this._dayKey = null;
      this._forecast = { hourly: null, daily: null, twice_daily: null };
      this._dataVersion++;
      this._subKey = null;
    }
    if (this._hass) {
      this._maybeSubscribe();
      this._updateAll();
    }
  }

  set hass(hass) {
    const old = this._hass;
    this._hass = hass;
    if (!this._config) return;
    this._maybeSubscribe(old);
    if (!old || this._changed(old, hass)) this._updateAll();
  }

  get hass() {
    return this._hass;
  }

  getCardSize() {
    const c = this._config || DEFAULTS;
    if (c.layout === "kiosk") return 12;
    return Math.round((Number(c.sky_height) || 220) / 50) + (c.show_hourly ? 3 : 0) + (c.show_daily ? 3 : 0);
  }

  getGridOptions() {
    if (this._config?.layout === "kiosk") return { columns: "full", min_columns: 12 };
    return { columns: 12, min_columns: 6 };
  }

  connectedCallback() {
    this._connected = true;
    clearTimeout(this._disposeTimer);
    if (!this._els) return;
    this._attach();
  }

  disconnectedCallback() {
    this._connected = false;
    this._detach();
  }

  // Element lifecycle and observers

  _attach() {
    if (!this._ro) {
      this._ro = new ResizeObserver(() => {
        this._layout();
        for (const el of this._scrollers || []) this._edges(el);
        this._renderGraph();
        this._updateCursor(this._lastFocus);
        this._requestStill();
      });
    }
    this._ro.observe(this._els.card);
    this._ro.observe(this._els.deck);
    if ("IntersectionObserver" in window) {
      this._visible = null;
      if (!this._io) {
        this._io = new IntersectionObserver(
          (entries) => {
            this._onIntersect(entries[entries.length - 1].isIntersecting);
          },
          { rootMargin: "40px 0px" }
        );
      }
      this._io.observe(this._els.hero);
      const r = this._els.hero.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.bottom >= -40 && r.top <= (window.innerHeight || 900) + 40) {
        this._onIntersect(true);
      }
    } else {
      this._visible = true;
      this._ensureRenderer();
    }
    document.addEventListener("visibilitychange", this._onVisibility);
    this._scheduleMinute();
    if (this._hass) {
      this._maybeSubscribe();
      this._updateAll();
    }
    this._layout();
    this._startLoop();
  }

  _onIntersect(vis) {
    if (this._visible === vis) return;
    this._visible = vis;
    if (vis) {
      clearTimeout(this._releaseTimer);
      if (this._renderer) {
        ACTIVE_GL.delete(this);
        ACTIVE_GL.add(this);
      } else {
        this._ensureRenderer();
      }
      this._requestStill();
      this._startLoop();
    } else {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
      clearTimeout(this._releaseTimer);
      // Release off-screen WebGL contexts promptly so scrolling pages never hit mobile caps.
      const delay = ACTIVE_GL.size >= Math.max(2, maxGlContexts() - 1) ? 200 : 1800;
      this._releaseTimer = setTimeout(() => {
        if (this._visible || !this._renderer) return;
        this._releaseRenderer();
      }, delay);
    }
  }

  // Align periodic refreshes to the minute boundary so the clock and "now"
  // marker advance immediately with the system clock.
  _scheduleMinute() {
    clearTimeout(this._minuteTimer);
    this._minuteTimer = setTimeout(() => {
      this._updateAll();
      this._scheduleMinute();
    }, 60050 - (Date.now() % 60000));
  }
  _detach() {
    cancelAnimationFrame(this._raf);
    this._raf = 0;
    clearTimeout(this._minuteTimer);
    clearTimeout(this._idleTimer);
    clearTimeout(this._releaseTimer);
    clearTimeout(this._recoverTimer);
    this._ro?.disconnect();
    this._io?.disconnect();
    document.removeEventListener("visibilitychange", this._onVisibility);
    this._unsubscribe();
    // Defer WebGL context teardown so transient DOM reparenting during dashboard
    // layout updates does not trigger expensive shader recompilation.
    clearTimeout(this._disposeTimer);
    this._disposeTimer = setTimeout(() => {
      if (this._connected) return;
      this._releaseRenderer();
    }, 4000);
  }

  _build() {
    if (!this._els) {
      this.shadowRoot.innerHTML = `<style>${STYLES}</style>${TEMPLATE}`;
      const $ = (s) => this.shadowRoot.querySelector(s);
      this._els = {
        card: $("ha-card"),
        wrap: $(".wrap"),
        hero: $(".hero"),
        canvas: $("canvas"),
        place: $(".place"),
        when: $(".when"),
        nowBtn: $(".now-btn"),
        nowLabel: $(".now-label"),
        temp: $(".tv"),
        cond: $(".cond"),
        hilo: $(".hilo"),
        metrics: $(".metrics"),
        deck: $(".deck"),
        panel: $(".panel"),
        clock: $(".clock"),
        cnum: $(".cnum"),
        cper: $(".cper"),
        cdate: $(".cdate"),
        hourly: $(".hourly"),
        graph: $(".graph"),
        graphEmpty: $(".graph-empty"),
        daily: $(".daily"),
        alert: $(".alert"),
      };
      this._bindEvents();
      if (this._connected) this._attach();
    }
    const c = this._config;
    this._kiosk = c.layout === "kiosk";
    this.toggleAttribute("kiosk", this._kiosk);
    this._els.wrap.classList.toggle("kiosk", this._kiosk);
    this._els.clock.hidden = !(this._kiosk && c.show_clock !== false);
    this._els.panel.hidden = this._kiosk && !c.show_hourly && !c.show_daily;
    this._ground = c.show_metrics ? 52 : 12;
    const height = clamp(Number(c.sky_height) || DEFAULTS.sky_height, 120, 600);
    this._els.card.style.setProperty("--cw-sky-height", `${height}px`);
    this._els.card.style.setProperty("--cw-ground", `${this._ground}px`);
    this._kioskGround = null;
    this._els.metrics.hidden = !c.show_metrics;
    this._els.hourly.hidden = !c.show_hourly;
    this._els.daily.hidden = !c.show_daily;
    this._still = this._motionStill() || this._perfStill === true;
    if (this._renderer && this._qualityName() === "cinema" && !this._renderer.gl2 && !this._renderer.software) {
      // Canvas elements cannot switch from WebGL 1 to WebGL 2 in place; replace the canvas to upgrade.
      this._releaseRenderer();
      if (this._connected && this._visible === true) this._ensureRenderer();
    } else if (this._renderer) {
      this._renderer.setQuality(this._qualityName());
      if (this._renderer.failed) this._noGL();
    }
    this._graphKey = null;
    this._metricsHtml = null;
    this._dailyHtml = null;
    this._layout();
    this._startLoop();
  }

  _bindEvents() {
    const e = this._els;
    const moreInfo = () => {
      const id = this._config?.entity;
      if (id) this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: id }, bubbles: true, composed: true }));
    };
    e.hero.addEventListener("click", (ev) => {
      if (ev.target.closest(".now-btn")) return;
      moreInfo();
    });
    e.hero.addEventListener("keydown", (ev) => {
      if (ev.target !== e.hero) return;
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        moreInfo();
      }
    });
    e.hero.addEventListener("pointermove", (ev) => {
      if (ev.pointerType !== "mouse" || this._config?.parallax === false) return;
      const r = e.hero.getBoundingClientRect();
      this._parTarget = [((ev.clientX - r.left) / r.width) * 2 - 1, -(((ev.clientY - r.top) / r.height) * 2 - 1)];
    });
    e.hero.addEventListener("pointerleave", () => {
      this._parTarget = [0, 0];
    });
    e.nowBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this._resetFocus();
    });
    e.metrics.addEventListener("click", moreInfo);

    const g = e.graph;
    g.addEventListener("pointerdown", (ev) => {
      if (!this._graph || ev.button > 0) return;
      this._dragging = ev.pointerId;
      try {
        g.setPointerCapture(ev.pointerId);
      } catch (err) {
        /* Pointer capture is optional on synthetic events. */
      }
      this._scrub(ev, true);
    });
    g.addEventListener("pointermove", (ev) => {
      if (!this._graph) return;
      if (this._dragging === ev.pointerId) this._scrub(ev, true);
      else if (ev.pointerType === "mouse") this._scrub(ev, false);
    });
    const end = (ev) => {
      if (this._dragging === ev.pointerId) this._dragging = null;
    };
    g.addEventListener("pointerup", end);
    g.addEventListener("pointercancel", end);
    g.addEventListener("pointerleave", (ev) => {
      if (ev.pointerType === "mouse" && this._dragging == null && this._hover) {
        this._hover = null;
        this._updateFocus();
      }
    });
    g.addEventListener("keydown", (ev) => this._onGraphKey(ev));

    e.daily.addEventListener("click", (ev) => {
      const b = ev.target.closest(".day");
      if (b) this._selectDay(b.dataset.key);
    });
    this._scrollers = [e.metrics, e.daily];
    for (const el of this._scrollers) this._bindScroller(el);
  }

  // Enable wheel and mouse-drag horizontal scrolling on overflow strips while
  // suppressing click propagation immediately after a drag gesture.
  _bindScroller(el) {
    el.addEventListener("scroll", () => this._edges(el), { passive: true });
    el.addEventListener(
      "wheel",
      (ev) => {
        if (Math.abs(ev.deltaY) <= Math.abs(ev.deltaX)) return;
        const before = el.scrollLeft;
        el.scrollLeft += ev.deltaY * (ev.deltaMode === 1 ? 16 : 1);
        if (el.scrollLeft !== before) ev.preventDefault();
      },
      { passive: false }
    );
    let drag = null;
    let dragEnd = 0;
    el.addEventListener(
      "click",
      (ev) => {
        if (performance.now() - dragEnd < 250) ev.stopPropagation();
      },
      { capture: true }
    );
    el.addEventListener("pointerdown", (ev) => {
      if (ev.pointerType !== "mouse" || ev.button !== 0 || el.scrollWidth <= el.clientWidth) return;
      drag = { id: ev.pointerId, x: ev.clientX, left: el.scrollLeft, moved: false };
    });
    el.addEventListener("pointermove", (ev) => {
      if (!drag || ev.pointerId !== drag.id) return;
      const dx = ev.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) < 5) return;
      if (!drag.moved) {
        drag.moved = true;
        el.setPointerCapture(ev.pointerId);
        el.classList.add("dragging");
      }
      el.scrollLeft = drag.left - dx;
    });
    const end = (ev) => {
      if (!drag || ev.pointerId !== drag.id) return;
      if (drag.moved) {
        el.classList.remove("dragging");
        dragEnd = performance.now();
      }
      drag = null;
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  }

  _edges(el) {
    const max = el.scrollWidth - el.clientWidth;
    el.classList.toggle("more-l", max > 1 && el.scrollLeft > 1);
    el.classList.toggle("more-r", max > 1 && el.scrollLeft < max - 1);
  }

  // Forecast WebSocket subscriptions

  _maybeSubscribe(old) {
    const hass = this._hass;
    const id = this._config?.entity;
    if (!hass || !id || !this._connected) return;
    const so = hass.states[id];
    if (!so) return;
    const key = `${id}|${so.attributes.supported_features}`;
    if (key !== this._subKey || (old && old.connection !== hass.connection)) this._subscribe(so, key);
  }

  _subscribe(so, key) {
    this._unsubscribe();
    this._subKey = key;
    const hass = this._hass;
    if (!hass.connection?.subscribeMessage) return;
    const feat = Number(so.attributes.supported_features) || 0;
    const types = [];
    if (feat & 2) types.push("hourly");
    if (feat & 1) types.push("daily");
    // Subscribe to twice_daily when hourly or daily is missing so integrations like ARPAV/NWS
    // can populate the forecast curve and/or daily strip.
    if ((feat & 4) && (!(feat & 2) || !(feat & 1))) types.push("twice_daily");
    const token = ++this._subToken;
    for (const type of types) {
      hass.connection
        .subscribeMessage(
          (msg) => {
            if (token !== this._subToken) return;
            this._forecast[type] = normalizeForecast(msg?.forecast);
            this._dataVersion++;
            this._updateAll();
          },
          { type: "weather/subscribe_forecast", forecast_type: type, entity_id: so.entity_id }
        )
        .then((unsub) => {
          if (token !== this._subToken) Promise.resolve(unsub()).catch(() => {});
          else this._unsubs.push(unsub);
        })
        .catch((err) => console.warn(`Cielo Weather Card: unable to subscribe to ${type} forecast for ${so.entity_id}`, err?.message || err));
    }
  }

  _unsubscribe() {
    this._subToken++;
    this._subKey = null;
    for (const u of this._unsubs) {
      try {
        Promise.resolve(u()).catch(() => {});
      } catch (err) {
        /* Subscription already closed. */
      }
    }
    this._unsubs = [];
  }

  _changed(old, hass) {
    const id = this._config.entity;
    return (
      old.states[id] !== hass.states[id] ||
      old.locale !== hass.locale ||
      old.language !== hass.language ||
      old.themes !== hass.themes ||
      old.config !== hass.config
    );
  }

  // Data normalization and view model

  _buildModel() {
    const hass = this._hass;
    const c = this._config;
    const so = hass.states[c.entity];
    if (!so) return null;
    const a = so.attributes;
    const us = hass.config?.unit_system || {};
    const units = {
      temp: a.temperature_unit || us.temperature || "°C",
      wind: a.wind_speed_unit || us.wind_speed || "km/h",
      pressure: a.pressure_unit || us.pressure || "hPa",
      visibility: a.visibility_unit || us.length || "km",
      precip: a.precipitation_unit || us.accumulated_precipitation || "mm",
    };
    const now = Date.now();
    const lat = num(hass.config?.latitude) ?? 45;
    const lon = num(hass.config?.longitude) ?? 9;

    let hourly = this._forecast.hourly;
    let daily = this._forecast.daily;
    const twice = this._forecast.twice_daily;
    if (!hourly && !daily && !twice && Array.isArray(a.forecast) && a.forecast.length) {
      const legacy = normalizeForecast(a.forecast);
      const gap = legacy.length > 1 ? legacy[1].t - legacy[0].t : 86400000;
      if (gap < 3 * 3600000) hourly = legacy;
      else daily = legacy;
    }
    hourly = (hourly || []).filter((h) => h.t > now - 3600000);
    for (const h of hourly) {
      const p = dateParts(h.t, hass);
      h.key = p.key;
      h.hour = p.hour;
    }
    const hoursByDay = new Map();
    for (const h of hourly) {
      if (!hoursByDay.has(h.key)) hoursByDay.set(h.key, []);
      hoursByDay.get(h.key).push(h);
    }
    const todayKey = dateParts(now, hass).key;
    const tomorrowKey = dateParts(now + 86400000, hass).key;

    let days = [];
    if (daily && daily.length) {
      days = daily.map((d) => ({ ...d, key: dateParts(d.t, hass).key, high: d.temp }));
    } else if (twice && twice.length) {
      const byKey = new Map();
      for (const e of twice) {
        const key = dateParts(e.t, hass).key;
        if (!byKey.has(key)) byKey.set(key, { key, t: e.t, entries: [] });
        byKey.get(key).entries.push(e);
      }
      days = [...byKey.values()].map((d) => this._mergeDay(d.key, d.t, d.entries));
    } else if (hourly.length) {
      days = [...hoursByDay.entries()].map(([key, hrs]) => this._mergeDay(key, hrs[0].t, hrs));
    }
    const seen = new Set();
    days = days.filter((d) => d.key >= todayKey && !seen.has(d.key) && seen.add(d.key));
    for (const d of days) {
      const hrs = hoursByDay.get(d.key);
      if (hrs && hrs.length) {
        const temps = hrs.map((h) => h.temp).filter((v) => v !== undefined);
        if (d.low === undefined && temps.length) d.low = Math.min(...temps);
        if (d.high === undefined && temps.length) d.high = Math.max(...temps);
      }
    }
    days = days.slice(0, clamp(Number(c.forecast_days) || DEFAULTS.forecast_days, 1, 14));

    const cur = {
      t: now,
      temp: num(a.temperature),
      apparent: num(a.apparent_temperature),
      cond: so.state,
      humidity: num(a.humidity),
      wind: num(a.wind_speed),
      gust: num(a.wind_gust_speed),
      bearing: bearingDeg(a.wind_bearing),
      pressure: num(a.pressure),
      visibility: num(a.visibility),
      dew: num(a.dew_point),
      cloud: num(a.cloud_coverage),
      uv: num(a.uv_index),
    };
    const first = hourly.find((h) => h.t <= now + 1800000 && h.t > now - 3600000) || (hourly[0] && hourly[0].t - now < 5400000 ? hourly[0] : null);
    if (first) {
      cur.precip = first.precip;
      cur.prob = first.prob;
      if (cur.uv === undefined) cur.uv = first.uv;
      if (cur.cloud === undefined) cur.cloud = first.cloud;
    } else if (days[0] && days[0].key === todayKey) {
      cur.prob = days[0].prob;
    }
    if (NO_VALUE.has(cur.cond) && first) cur.cond = first.cond;

    // Build the graph timeline: prefer hourly, fall back to twice_daily (extended with
    // subsequent daily points when few slots remain), and finally daily highs.
    let timeline = hourly;
    let timelineMode = "hourly";
    if (hourly.length < 2) {
      const pts = [];
      const seenT = new Set();
      const pushPt = (pt) => {
        if (pt.temp === undefined || seenT.has(pt.t)) return;
        seenT.add(pt.t);
        pts.push(pt);
      };
      const upcomingTwice = (twice || [])
        .filter((e) => e.t > now - 2 * 3600000)
        .map((e) => {
          const p = dateParts(e.t, hass);
          return { ...e, temp: e.temp !== undefined ? e.temp : e.low, key: p.key, hour: p.hour };
        });
      if (upcomingTwice.length) {
        if (cur.temp !== undefined && upcomingTwice[0].t > now + 1800000) {
          const p = dateParts(now, hass);
          pushPt({ ...cur, t: now, key: todayKey, hour: p.hour, isNow: true });
        }
        for (const e of upcomingTwice.slice(0, 8)) pushPt(e);
        if (pts.length < 4 && days.length) {
          const lastKey = upcomingTwice[upcomingTwice.length - 1].key;
          for (const d of days) {
            if (d.key <= lastKey) continue;
            const p = dateParts(d.t, hass);
            const noon = d.t + ((13 - p.hour) * 60 - p.minute) * 60000;
            const temp = d.high !== undefined ? d.high : d.low;
            pushPt({ ...d, t: noon, temp, key: d.key, hour: 13, isDay: true, dailyOnly: true });
            if (pts.length >= 6) break;
          }
        }
        pts.sort((a, b) => a.t - b.t);
        if (pts.length >= 2) {
          timeline = pts;
          timelineMode = "twice_daily";
        }
      }
      if (timelineMode === "hourly" && days.length >= 2) {
        for (const d of days) {
          const isToday = d.key === todayKey;
          const temp = isToday && cur.temp !== undefined ? cur.temp : d.high !== undefined ? d.high : d.low;
          const p = dateParts(d.t, hass);
          const t = isToday ? now : d.t + ((13 - p.hour) * 60 - p.minute) * 60000;
          pushPt({
            ...(isToday && cur.temp !== undefined ? { ...d, ...cur } : d),
            t,
            temp,
            key: d.key,
            hour: isToday ? dateParts(now, hass).hour : 13,
            isDay: isToday && cur.temp !== undefined ? undefined : true,
            isNow: isToday && cur.temp !== undefined,
            dailyOnly: !(isToday && cur.temp !== undefined),
          });
        }
        pts.sort((a, b) => a.t - b.t);
        if (pts.length >= 2) {
          timeline = pts;
          timelineMode = "daily";
        }
      }
    }

    return { so, units, now, lat, lon, hourly, hoursByDay, days, todayKey, tomorrowKey, cur, timeline, timelineMode };
  }

  // Aggregates multiple forecast entries (hourly or twice-daily) into one daily summary.
  _mergeDay(key, t, entries) {
    const temps = entries.map((e) => e.temp).filter((v) => v !== undefined);
    const lows = entries.map((e) => (e.low !== undefined ? e.low : e.temp)).filter((v) => v !== undefined);
    const dayEntries = entries.filter((e) => e.isDay !== false && (e.hour === undefined || (e.hour >= 8 && e.hour <= 19)));
    const pool = dayEntries.length ? dayEntries : entries;
    let cond = pool[0]?.cond;
    let rank = -1;
    const counts = {};
    for (const e of pool) counts[e.cond] = (counts[e.cond] || 0) + 1;
    for (const [k, n] of Object.entries(counts)) {
      const r = n * 10 + CONDITION_RANK.indexOf(k);
      if (r > rank) {
        rank = r;
        cond = k;
      }
    }
    const max = (f) => {
      const v = entries.map((e) => e[f]).filter((x) => x !== undefined);
      return v.length ? Math.max(...v) : undefined;
    };
    const precipSum = entries.some((e) => e.precip !== undefined) ? entries.reduce((s, e) => s + (e.precip || 0), 0) : undefined;
    return {
      key,
      t,
      cond,
      high: temps.length ? Math.max(...temps) : undefined,
      low: lows.length ? Math.min(...lows) : undefined,
      temp: temps.length ? Math.max(...temps) : undefined,
      prob: max("prob"),
      precip: precipSum,
      wind: max("wind"),
      gust: max("gust"),
      bearing: pool[0]?.bearing,
      humidity: max("humidity"),
      uv: max("uv"),
      cloud: max("cloud"),
    };
  }

  // Resolves the active display focus: current weather, scrubbed hour, or selected day.
  _focus() {
    const m = this._model;
    const tSel = this._hover?.t ?? this._sel?.t;
    if (tSel !== undefined && m.timeline.length) {
      const e = this._nearest(m.timeline, tSel);
      if ((m.timelineMode === "daily" || e.dailyOnly) && !e.isNow) {
        return { kind: "day", t: e.t, key: e.key, v: e, day: m.days.find((d) => d.key === e.key) };
      }
      return { kind: "time", t: tSel, key: e.key, v: e };
    }
    if (this._dayKey && this._dayKey !== m.todayKey) {
      const day = m.days.find((d) => d.key === this._dayKey);
      const hrs = m.hoursByDay.get(this._dayKey);
      if (hrs && hrs.length >= 3) {
        const e = hrs.reduce((best, h) => (Math.abs(h.hour - 13) < Math.abs(best.hour - 13) ? h : best));
        return { kind: "dayhour", t: e.t, key: this._dayKey, v: e, day };
      }
      if (m.timelineMode === "twice_daily") {
        const slots = m.timeline.filter((e) => e.key === this._dayKey);
        if (slots.length) {
          const e = slots.find((s) => s.isDay !== false) || slots[0];
          return { kind: "dayhour", t: e.t, key: this._dayKey, v: e, day };
        }
      }
      if (day) {
        const p = dateParts(day.t, this._hass);
        const noon = day.t + ((13 - p.hour) * 60 - p.minute) * 60000;
        return { kind: "day", t: noon, key: day.key, v: { ...day, temp: day.high }, day };
      }
    }
    return { kind: "now", t: Date.now(), key: m.todayKey, v: m.cur };
  }

  _nearest(list, t) {
    let best = list[0];
    for (const e of list) if (Math.abs(e.t - t) < Math.abs(best.t - t)) best = e;
    return best;
  }

  _dayRange(key) {
    const m = this._model;
    const day = m.days.find((d) => d.key === key);
    let high = day?.high;
    let low = day?.low;
    const hrs = m.hoursByDay.get(key);
    if (hrs && hrs.length) {
      const temps = hrs.map((h) => h.temp).filter((v) => v !== undefined);
      if (temps.length) {
        if (high === undefined) high = Math.max(...temps);
        if (low === undefined) low = Math.min(...temps);
      }
    }
    return { high, low };
  }

  _sunDay(key, around) {
    const m = this._model;
    const cacheKey = `${key}|${m.lat}|${m.lon}|${timeZoneOf(this._hass) || ""}`;
    this._sunCache ||= new Map();
    if (!this._sunCache.has(cacheKey)) {
      const ev = sunEvents(around - 30 * 3600000, around + 30 * 3600000, m.lat, m.lon).filter((e) => dateParts(e.t, this._hass).key === key);
      this._sunCache.set(cacheKey, ev);
      if (this._sunCache.size > 40) this._sunCache.delete(this._sunCache.keys().next().value);
    }
    return this._sunCache.get(cacheKey);
  }

  // Returns "polar_night", "midnight_sun", or null when the sun rises and sets normally that day.
  _polarState(key, around) {
    const m = this._model;
    if (Math.abs(m.lat) < 60) return null;
    if (this._sunDay(key, around).length > 0) return null;
    return isSunUp(around, m.lat, m.lon) ? "midnight_sun" : "polar_night";
  }

  // Localized formatting helpers

  _fmtTemp(v) {
    if (v === undefined) return "-";
    return `${formatNumber(this._hass, v, clamp(Number(this._config.decimals) || 0, 0, 2))}°`;
  }

  _condLabel(cond) {
    if (!cond) return "";
    const hass = this._hass;
    const so = this._model?.so;
    if (so && typeof hass.formatEntityState === "function") {
      try {
        const s = hass.formatEntityState(so, cond);
        if (s && s !== cond) return s;
      } catch (err) {
        /* Fall back to bundled condition strings. */
      }
    }
    return t(hass, `cond_${cond}`, null) ?? cond;
  }

  _dayName(key, ms, style = "long") {
    const m = this._model;
    if (key === m.todayKey) return t(this._hass, "today");
    if (key === m.tomorrowKey && style === "long") return t(this._hass, "tomorrow");
    return capitalize(formatWeekday(ms, this._hass, style));
  }

  // DOM rendering

  _updateAll() {
    if (!this._els || !this._hass || !this._config) return;
    const e = this._els;
    const id = this._config.entity;
    const so = id ? this._hass.states[id] : null;
    if (!so) {
      e.wrap.classList.add("missing");
      e.alert.hidden = false;
      e.alert.firstElementChild.textContent = id ? t(this._hass, "entity_missing", { entity: id }) : t(this._hass, "no_entity");
      this._model = null;
      return;
    }
    e.wrap.classList.remove("missing");
    e.alert.hidden = true;
    this._model = this._buildModel();
    this._renderGraph();
    this._renderDaily();
    this._updateFocus();
  }

  _updateFocus(skyOnly) {
    if (!this._model) return;
    const f = this._focus();
    this._lastFocus = f;
    this._focusKind = f.kind;
    this._setSkyTarget(f);
    if (skyOnly) return;
    const hass = this._hass;
    const m = this._model;
    const e = this._els;
    const v = f.v;

    const place = this._config.name || m.so.attributes.friendly_name || hass.config?.location_name || "";
    e.place.textContent = place;
    let when;
    const clock = this._kiosk && !this._els.clock.hidden;
    if (f.kind === "now") when = clock ? t(hass, "now") : `${t(hass, "now")} · ${formatTime(Date.now(), hass)}`;
    else if (f.kind === "time") when = `${this._dayName(f.key, v.t)} · ${formatTime(v.t, hass)}`;
    else when = capitalize(formatDayLong(v.t, hass));
    const polar = this._polarState(f.key, f.t ?? v.t);
    if (polar) when += ` · ${t(hass, polar)}`;
    e.when.textContent = when;
    if (clock) this._updateClock();

    const temp = v.temp;
    e.temp.textContent = temp === undefined ? "-" : formatNumber(hass, temp, clamp(Number(this._config.decimals) || 0, 0, 2));
    const condText = NO_VALUE.has(v.cond) ? this._condLabel(v.cond || "unknown") : this._condLabel(v.cond);
    e.cond.textContent = condText;
    const r = this._dayRange(f.key);
    const parts = [];
    if (r.high !== undefined) parts.push(`↑ ${this._fmtTemp(r.high)}`);
    if (r.low !== undefined) parts.push(`↓ ${this._fmtTemp(r.low)}`);
    let hilo = parts.join("  ");
    if (v.apparent !== undefined) hilo += `${hilo ? " · " : ""}${t(hass, "feels_like")} ${this._fmtTemp(v.apparent)}`;
    e.hilo.textContent = hilo;
    e.hero.setAttribute("aria-label", `${place}: ${condText}, ${temp === undefined ? "" : formatNumber(hass, temp, 0)}${m.units.temp}. ${t(hass, "open_details")}`);

    e.nowBtn.hidden = f.kind === "now";
    e.nowLabel.textContent = t(hass, "now");
    e.nowBtn.setAttribute("aria-label", t(hass, "back_to_now"));

    this._renderMetrics(f);
    this._updateCursor(f);
    this._markSelectedDay(f.key);
    for (const el of this._scrollers || []) this._edges(el);
  }

  _updateClock() {
    const hass = this._hass;
    const now = Date.now();
    const parts = cachedFormatter("d", dateLocale(hass), {
      timeZone: timeZoneOf(hass),
      hour: "numeric",
      minute: "2-digit",
      hour12: hour12Of(hass),
    }).formatToParts(new Date(now));
    const period = parts.find((p) => p.type === "dayPeriod")?.value || "";
    this._els.cnum.textContent = parts.filter((p) => p.type !== "dayPeriod").map((p) => p.value).join("").trim();
    this._els.cper.textContent = period;
    this._els.cper.hidden = !period;
    this._els.cdate.textContent = capitalize(formatDayLong(now, hass));
  }
  _renderMetrics(f) {
    if (!this._config.show_metrics) return;
    const html = this._config.metrics.map((k) => this._chip(k, f)).join("");
    if (html !== this._metricsHtml) {
      this._els.metrics.innerHTML = html;
      this._metricsHtml = html;
    }
  }

  _chip(key, f) {
    const hass = this._hass;
    const v = f.v;
    const u = this._model.units;
    const n = (x, d = 0) => formatNumber(hass, x, d);
    let value;
    let extra = "";
    switch (key) {
      case "feels_like":
        if (v.apparent === undefined) return "";
        value = this._fmtTemp(v.apparent);
        break;
      case "dew_point":
        if (v.dew === undefined) return "";
        value = this._fmtTemp(v.dew);
        break;
      case "wind":
        if (v.wind === undefined) return "";
        value = `${n(v.wind, u.wind === "m/s" ? 1 : 0)} ${u.wind}`;
        if (v.bearing !== undefined) {
          extra = windArrow(v.bearing);
          value += ` ${cardinal(v.bearing, hass)}`;
        }
        break;
      case "wind_gust":
        if (v.gust === undefined) return "";
        value = `${n(v.gust, u.wind === "m/s" ? 1 : 0)} ${u.wind}`;
        break;
      case "humidity":
        if (v.humidity === undefined) return "";
        value = `${n(v.humidity)}%`;
        break;
      case "cloud_coverage":
        if (v.cloud === undefined) return "";
        value = `${n(v.cloud)}%`;
        break;
      case "precipitation": {
        const bits = [];
        if (v.precip !== undefined) bits.push(`${n(v.precip, /in/i.test(u.precip) ? 2 : 1)} ${u.precip}`);
        if (v.prob !== undefined) bits.push(`${n(v.prob)}%`);
        if (!bits.length) return "";
        value = bits.join(" · ");
        break;
      }
      case "uv_index": {
        if (v.uv === undefined) return "";
        const level = v.uv < 3 ? "uv_low" : v.uv < 6 ? "uv_moderate" : v.uv < 8 ? "uv_high" : v.uv < 11 ? "uv_very_high" : "uv_extreme";
        value = `${n(v.uv)} · ${t(hass, level)}`;
        break;
      }
      case "pressure": {
        if (v.pressure === undefined) return "";
        const d = /inhg/i.test(u.pressure) ? 2 : /kpa/i.test(u.pressure) ? 1 : 0;
        value = `${n(v.pressure, d)} ${u.pressure}`;
        break;
      }
      case "visibility":
        if (v.visibility === undefined) return "";
        value = `${n(v.visibility, v.visibility < 10 ? 1 : 0)} ${u.visibility}`;
        break;
      case "sunrise":
      case "sunset": {
        const ev = this._sunDay(f.key, v.t ?? f.t).find((x) => x.type === (key === "sunrise" ? "rise" : "set"));
        if (!ev) return "";
        value = formatTime(ev.t, hass);
        break;
      }
      default:
        return "";
    }
    const label = t(hass, key);
    return `<div class="chip" title="${escapeHtml(label)}">${metricIcon(key)}<span class="ct"><span class="cl">${escapeHtml(label)}</span><span class="cv">${extra}${escapeHtml(value)}</span></span></div>`;
  }

  _graphWindow() {
    const m = this._model;
    if (m.timelineMode !== "hourly") {
      if (!m.timeline || m.timeline.length < 2) return null;
      return { points: m.timeline, t0: m.timeline[0].t, t1: m.timeline[m.timeline.length - 1].t, mode: m.timelineMode };
    }
    if (!m.hourly.length) return null;
    if (this._dayKey && this._dayKey !== m.todayKey) {
      const hrs = m.hoursByDay.get(this._dayKey);
      if (!hrs || hrs.length < 3) return { empty: true };
      return { points: hrs, t0: hrs[0].t, t1: hrs[hrs.length - 1].t, mode: "hourly" };
    }
    let start = m.hourly.findIndex((h) => h.t + 3600000 > m.now);
    if (start < 0) start = 0;
    const count = clamp(Number(this._config.hours_to_show) || DEFAULTS.hours_to_show, 6, 72);
    const pts = m.hourly.slice(start, start + count + 1);
    if (pts.length < 2) return null;
    return { points: pts, t0: pts[0].t, t1: pts[pts.length - 1].t, mode: "hourly" };
  }

  _renderGraph() {
    if (!this._model || !this._config.show_hourly) return;
    const e = this._els;
    const win = this._graphWindow();
    if (!win) {
      e.hourly.hidden = true;
      this._graph = null;
      this._win = null;
      return;
    }
    e.hourly.hidden = false;
    if (win.empty) {
      e.graph.hidden = true;
      e.graphEmpty.hidden = false;
      e.graphEmpty.textContent = t(this._hass, "hourly_missing");
      this._graph = null;
      this._win = null;
      this._graphKey = null;
      return;
    }
    e.graph.hidden = false;
    e.graphEmpty.hidden = true;
    const width = Math.round(e.graph.clientWidth || e.card.clientWidth || 360);
    const m = this._model;
    const hass = this._hass;
    const key = [win.mode, win.t0, win.t1, width, langOf(hass), hass.locale?.time_format, hass.locale?.number_format, Math.floor(m.now / 60000), this._config.decimals, this._dataVersion, m.units.temp].join("|");
    this._win = win;
    if (key === this._graphKey && this._graph) return;
    this._graphKey = key;
    const pts = win.points.map((p) => ({
      ...p,
      night: p.dailyOnly ? false : p.isDay !== undefined ? !p.isDay : !isSunUp(p.t, m.lat, m.lon),
    }));
    this._graphPoints = pts;
    const showNights = win.t1 - win.t0 <= 56 * 3600000;
    this._graph = buildGraph({
      uid: this._uid,
      width,
      mode: win.mode,
      points: pts,
      t0: win.t0,
      t1: win.t1,
      now: m.now,
      unit: m.units.temp,
      fmtTemp: (v) => this._fmtTemp(v),
      fmtHour: (ms) => formatHour(ms, hass),
      fmtTime: (ms) => formatTime(ms, hass),
      fmtDay: (ms, k) => this._dayName(k, ms, "short"),
      hourOf: (ms) => dateParts(ms, hass).hour,
      nights: showNights ? nightIntervals(win.t0, win.t1, m.lat, m.lon) : [],
      events: win.mode === "hourly" ? sunEvents(win.t0, win.t1, m.lat, m.lon) : [],
      labels: { now: t(hass, "now"), sunrise: t(hass, "sunrise"), sunset: t(hass, "sunset") },
    });
    if (!this._graph) {
      e.graph.innerHTML = "";
      return;
    }
    e.graph.innerHTML = this._graph.svg;
    const cg = e.graph.querySelector(".cursor");
    this._cursorEls = { g: cg, dot: cg.querySelector(".cdot"), pill: cg.querySelector(".cpill"), text: cg.querySelector("text") };
    e.graph.setAttribute("aria-label", t(hass, "graph_label"));
  }

  _updateCursor(f) {
    const gr = this._graph;
    const ce = this._cursorEls;
    if (!gr || !ce || !f || !this._win) return;
    const hass = this._hass;
    const g = this._els.graph;
    let tc = null;
    if (f.kind === "time") tc = f.t;
    else if (f.kind === "dayhour") tc = f.v.t;
    else if (f.kind === "day" && this._win.mode !== "hourly") tc = f.t;
    const inWin = tc !== null && tc >= this._win.t0 - 60000 && tc <= this._win.t1 + 60000;
    if (!inWin) {
      ce.g.style.display = "none";
      g.setAttribute("aria-valuenow", "0");
      g.setAttribute("aria-valuetext", t(hass, "now"));
      return;
    }
    const x = gr.xOf(tc);
    ce.g.style.display = "";
    ce.g.setAttribute("transform", `translate(${x.toFixed(1)} 0)`);
    ce.dot.setAttribute("cy", gr.yAt(x).toFixed(1));
    const tempC = toCelsius(f.v.temp, this._model.units.temp);
    ce.dot.style.stroke = tempC === undefined ? "var(--primary-text-color)" : tempColorVar(tempC);
    const isDaySlot = this._win.mode === "daily" || f.kind === "day" || f.v.dailyOnly;
    const pillLabel = isDaySlot ? this._dayName(f.key, f.v.t ?? f.t, "short") : formatHour(f.v.t, hass);
    ce.text.textContent = pillLabel;
    const shift = clamp(x, 28, gr.width - 28) - x;
    ce.pill.setAttribute("transform", `translate(${shift.toFixed(1)} 0)`);
    const pct = ((tc - this._win.t0) / Math.max(this._win.t1 - this._win.t0, 1)) * 100;
    g.setAttribute("aria-valuenow", pct.toFixed(0));
    g.setAttribute("aria-valuetext", `${pillLabel}, ${this._fmtTemp(f.v.temp)}, ${this._condLabel(f.v.cond)}`);
  }

  _renderDaily() {
    if (!this._config.show_daily) return;
    const m = this._model;
    const e = this._els;
    if (!m.days.length) {
      e.daily.innerHTML = "";
      this._dailyHtml = "";
      return;
    }
    const hass = this._hass;
    const unit = m.units.temp;
    const highs = m.days.map((d) => d.high).filter((v) => v !== undefined);
    const lows = m.days.map((d) => (d.low !== undefined ? d.low : d.high)).filter((v) => v !== undefined);
    if (m.cur.temp !== undefined) {
      highs.push(m.cur.temp);
      lows.push(m.cur.temp);
    }
    const wMax = highs.length ? Math.max(...highs) : 1;
    const wMin = lows.length ? Math.min(...lows) : 0;
    const range = Math.max(wMax - wMin, 1);
    const grad = tempGradientCss(wMin, wMax, unit);
    const html = m.days
      .map((d) => {
        const hi = d.high;
        const lo = d.low !== undefined ? d.low : d.high;
        const label = this._dayName(d.key, d.t, "short");
        const top = hi === undefined ? 100 : ((wMax - hi) / range) * 100;
        const bottom = lo === undefined ? 0 : ((lo - wMin) / range) * 100;
        let dot = "";
        if (d.key === m.todayKey && m.cur.temp !== undefined) {
          dot = `<span class="tdot" style="bottom:${(((m.cur.temp - wMin) / range) * 100).toFixed(1)}%"></span>`;
        }
        const prob = d.prob !== undefined && d.prob >= 10 ? `${formatNumber(hass, d.prob)}%` : "";
        const aria = `${capitalize(formatDayLong(d.t, hass))}: ${this._condLabel(d.cond)}, ${this._fmtTemp(hi)} / ${this._fmtTemp(lo)}`;
        return `<button class="day" type="button" data-key="${escapeHtml(d.key)}" aria-label="${escapeHtml(aria)}" aria-pressed="false"><span class="dn">${escapeHtml(label)}</span>${weatherIcon(d.cond, false, { size: 30 })}<span class="dp">${escapeHtml(prob)}</span><span class="dh">${escapeHtml(this._fmtTemp(hi))}</span><span class="track"><span class="fill" style="background:${grad};clip-path:inset(${top.toFixed(1)}% 0 ${bottom.toFixed(1)}% 0 round 99px)"></span>${dot}</span><span class="dl">${escapeHtml(this._fmtTemp(lo))}</span></button>`;
      })
      .join("");
    if (html !== this._dailyHtml) {
      e.daily.innerHTML = html;
      this._dailyHtml = html;
      this._selectedDayEl = null;
    }
  }

  _markSelectedDay(key) {
    const sel = this._dayKey && this._dayKey !== this._model.todayKey ? this._dayKey : key;
    for (const b of this._els.daily.children) {
      const on = b.dataset.key === sel;
      b.classList.toggle("sel", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    }
  }

  // Scrubbing, keyboard navigation, and day selection

  _scrub(ev, persist) {
    const gr = this._graph;
    if (!gr) return;
    const rect = this._els.graph.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / Math.max(rect.width, 1)) * gr.width;
    const tt = clamp(gr.tOf(x), this._win.t0, this._win.t1);
    if (persist) {
      this._sel = { t: tt };
      this._hover = null;
      this._touch();
    } else {
      this._hover = { t: tt };
    }
    this._updateFocus();
  }

  _onGraphKey(ev) {
    const pts = this._graphPoints;
    if (!pts || !pts.length || !this._graph) return;
    const curT = this._sel?.t ?? (this._lastFocus?.kind === "dayhour" ? this._lastFocus.v.t : pts[0].t);
    let i = pts.findIndex((p) => p.t >= curT - 1800000);
    if (i < 0) i = 0;
    let next = null;
    if (ev.key === "ArrowRight" || ev.key === "ArrowUp") next = Math.min(i + 1, pts.length - 1);
    else if (ev.key === "ArrowLeft" || ev.key === "ArrowDown") next = Math.max(i - 1, 0);
    else if (ev.key === "Home") next = 0;
    else if (ev.key === "End") next = pts.length - 1;
    else if (ev.key === "Escape") {
      this._resetFocus();
      ev.preventDefault();
      return;
    }
    if (next === null) return;
    ev.preventDefault();
    if (!this._sel && ev.key.startsWith("Arrow") && this._lastFocus?.kind === "now") next = Math.min(i + (ev.key === "ArrowRight" || ev.key === "ArrowUp" ? 1 : 0), pts.length - 1);
    this._sel = { t: pts[next].t };
    this._touch();
    this._updateFocus();
  }

  _selectDay(key) {
    const m = this._model;
    if (!m) return;
    this._sel = null;
    this._hover = null;
    if (!key || key === m.todayKey || key === this._dayKey) this._dayKey = null;
    else this._dayKey = key;
    this._touch();
    this._renderGraph();
    this._updateFocus();
  }

  _resetFocus() {
    this._sel = null;
    this._hover = null;
    const hadDay = this._dayKey;
    this._dayKey = null;
    clearTimeout(this._idleTimer);
    if (hadDay) this._renderGraph();
    this._updateFocus();
  }

  // Return unattended wall panels to live conditions after IDLE_RESET_MS.
  _touch() {
    clearTimeout(this._idleTimer);
    this._idleTimer = setTimeout(() => this._resetFocus(), IDLE_RESET_MS);
  }

  // WebGL sky lifecycle and adaptive performance control

  // Select initial tier for quality "auto" before frame timings are observed:
  // software renderers switch to still frames, constrained hardware starts low, others medium.
  _guessQuality(r) {
    const auto = !this._config.quality || this._config.quality === "auto";
    if (r.software && auto) {
      this._autoQuality = "lite";
      this._goStill();
      return;
    }
    const cores = navigator.hardwareConcurrency || 8;
    const memory = navigator.deviceMemory || 8;
    this._autoQuality = cores <= 4 || memory <= 2 ? "low" : "medium";
  }
  _motionStill() {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    return this._config?.animations === false || !!mq?.matches;
  }
  _goStill(recover = false) {
    this._perfStill = true;
    this._still = true;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = 0;
    clearTimeout(this._perfRetryTimer);
    this._perfRetryTimer = null;
    if (recover) {
      this._perfRetryTimer = setTimeout(() => {
        this._perfRetryTimer = null;
        this._recoverPerf();
      }, PERF_RETRY_MS);
    }
    this._requestStill();
  }
  _recoverPerf() {
    this._perfStill = false;
    this._perf = { ema: 0, slowFor: 0 };
    this._runFor = 0;
    this._still = this._motionStill();
    this._requestStill();
    this._startLoop();
  }
  _qualityName() {
    const q = this._config?.quality;
    if (q === "cinema") return this._cinemaOff ? "high" : "cinema";
    if (q === "lite" || q === "low" || q === "medium" || q === "high") return q;
    return this._autoQuality || "medium";
  }

  _ensureRenderer() {
    if (this._renderer || this._glFailed || !this._els || !this._connected || this._visible !== true) return;
    const cap = maxGlContexts();
    if (ACTIVE_GL.size >= cap) {
      // Prefer evicting an off-screen card first; otherwise evict the oldest active card.
      let victim = null;
      for (const card of ACTIVE_GL) {
        if (card !== this && !card._visible) {
          victim = card;
          break;
        }
      }
      if (!victim) {
        for (const card of ACTIVE_GL) {
          if (card !== this) {
            victim = card;
            break;
          }
        }
      }
      if (victim) victim._releaseRenderer();
    }
    const r = new SkyRenderer(this._els.canvas, {
      webgl2: this._qualityName() === "cinema",
      onLost: () => this._onContextLost(),
      onRestored: () => this._onContextRestored(),
    });
    if (!r.failed && !this._autoQuality) this._guessQuality(r);
    if (!r.failed) r.setQuality(this._qualityName());
    if (r.failed) {
      r.dispose();
      this._noGL();
      return;
    }
    this._renderer = r;
    ACTIVE_GL.delete(this);
    ACTIVE_GL.add(this);
    this._els.hero.classList.remove("nogl", "canvas-off");
    this._layout();
  }

  _releaseRenderer() {
    clearTimeout(this._releaseTimer);
    clearTimeout(this._recoverTimer);
    cancelAnimationFrame(this._raf);
    this._raf = 0;
    ACTIVE_GL.delete(this);
    if (this._renderer) {
      this._renderer.dispose();
      this._renderer = null;
      this._sky = null;
      // dispose() calls loseContext(), permanently marking the canvas lost; swap in a fresh element.
      if (this._els?.canvas) {
        const canvas = document.createElement("canvas");
        canvas.setAttribute("aria-hidden", "true");
        this._els.canvas.replaceWith(canvas);
        this._els.canvas = canvas;
      }
    }
    this._els?.hero.classList.add("canvas-off");
    this._paintFallback();
  }

  _onContextLost() {
    cancelAnimationFrame(this._raf);
    this._raf = 0;
    this._els?.hero.classList.add("canvas-off");
    this._paintFallback();
    // If the browser does not auto-restore (e.g. context-limit eviction), rebuild on a fresh canvas.
    clearTimeout(this._recoverTimer);
    this._recoverTimer = setTimeout(() => {
      if (!this._connected || !this._renderer?.lost) return;
      if ((this._lostCount || 0) >= 3) {
        this._releaseRenderer();
        this._noGL();
        return;
      }
      this._lostCount = (this._lostCount || 0) + 1;
      this._releaseRenderer();
      if (this._visible === true) {
        this._ensureRenderer();
        this._requestStill();
        this._startLoop();
      }
    }, 1200);
  }

  _onContextRestored() {
    clearTimeout(this._recoverTimer);
    this._lostCount = 0;
    if (!this._renderer || this._renderer.failed) {
      this._noGL();
      return;
    }
    this._els?.hero.classList.remove("canvas-off");
    this._layout();
    this._requestStill();
    this._startLoop();
  }

  _noGL() {
    this._glFailed = true;
    this._releaseRenderer();
    this._els?.hero.classList.add("nogl");
    this._paintFallback();
  }

  _paintFallback() {
    const s = this._skyTarget;
    if (!this._els || !s) return;
    const k = s.exposure;
    this._els.hero.style.background = `linear-gradient(to bottom, ${linCss(s.zenith, k)}, ${linCss(s.horizon, k)} calc(100% - var(--cw-ground) - 20px), ${linCss(s.ridge, k * 0.75)} calc(100% - var(--cw-ground)))`;
  }

  _layout() {
    if (!this._els) return;
    const hero = this._els.hero;
    const w = hero.clientWidth;
    const h = hero.clientHeight;
    if (!w || !h) return;
    let ground = this._ground;
    // Choose wall panel sub-layout based on viewport aspect ratio and height.
    const kiosk = !!this._kiosk;
    const split = kiosk && (w >= 1000 || (w >= 820 && h < 760));
    this._els.wrap.classList.toggle("tall", kiosk && h > w * 1.15);
    this._els.wrap.classList.toggle("split", split);
    this._els.wrap.classList.toggle("compact", kiosk && (split ? h < 480 : h < 720));
    if (this._kiosk) {
      // Compute ground band height from deck offsetTop rather than getBoundingClientRect
      // so parent CSS transforms (e.g. scaled demo frames) do not skew sky framing.
      ground = clamp(Math.round(h - this._els.deck.offsetTop), 12, h * 0.8);
      if (ground !== this._kioskGround) {
        this._kioskGround = ground;
        this._els.card.style.setProperty("--cw-ground", `${ground}px`);
      }
    }
    const range = 1.1;
    const f = (ground + 0.18 * (h - ground)) / h;
    const hMin = -f * range;
    const pxh = range / h;
    const hfov = clamp(range * (w / h), 1.1, 2.9);
    const changed = Math.abs(hfov - this._view.hfov) > 0.005;
    this._view = { w, h, hfov, hMin, hMax: hMin + range, front: hMin + (ground + 9) * pxh };
    this._renderer?.resize(w, h);
    if (changed && this._skyInput) {
      this._skyInput.hfov = hfov;
      this._skyTarget = this._capPrecipitation(buildSkyTarget(this._skyInput));
    }
  }

  _precipLevel(key) {
    const level = this._config?.[`${key}_intensity`];
    return typeof level === "string" && Object.prototype.hasOwnProperty.call(PRECIP_LEVELS, level)
      ? PRECIP_LEVELS[level]
      : null;
  }

  _capPrecipitation(target) {
    for (const key of PRECIP_EFFECTS) {
      const level = this._precipLevel(key);
      if (level) target[key] = Math.min(target[key], level.amount);
    }
    return target;
  }

  _precipLayers(key) {
    const level = this._precipLevel(key);
    return level ? Math.min(level.layers, PRECIP_DEFAULT_LAYERS[key]) : PRECIP_DEFAULT_LAYERS[key];
  }

  _maxFps() {
    const q = QUALITY[this._renderer?.quality] || QUALITY.medium;
    const limit = Number(this._config?.max_fps);
    return Number.isFinite(limit) && limit > 0 ? Math.min(q.fps, limit) : q.fps;
  }

  _effectConfig() {
    const c = this._config || {};
    const out = {};
    for (const key of EFFECT_KEYS) out[key] = c[key] === undefined ? EFFECT_DEFAULTS[key] : c[key];
    return out;
  }

  _setSkyTarget(f) {
    const m = this._model;
    const v = f.v;
    let cond = v.cond;
    if (NO_VALUE.has(cond) || !cond) cond = m.hourly[0]?.cond || "partlycloudy";
    const input = {
      t: f.t,
      lat: m.lat,
      lon: m.lon,
      hfov: this._view.hfov,
      cond,
      cloud: v.cloud,
      precip: v.precip,
      windMs: windToMs(v.wind, m.units.wind),
      bearing: v.bearing,
      tempC: toCelsius(v.temp, m.units.temp),
      humidity: v.humidity,
      dewC: toCelsius(v.dew, m.units.temp),
      effects: this._effectConfig(),
    };
    this._skyInput = input;
    this._skyTarget = this._capPrecipitation(buildSkyTarget(input));
    this._targetStamp = performance.now();
    this._paintFallback();
    this._requestStill();
    this._startLoop();
  }

  _requestStill() {
    if (!this._still || !this._renderer || this._stillPending) return;
    this._stillPending = true;
    requestAnimationFrame(() => {
      this._stillPending = false;
      this._frame(0, true);
    });
  }

  _shouldRun() {
    return this._connected && !this._still && !document.hidden && this._visible === true && this._renderer && !this._renderer.failed && !this._renderer.lost && this._skyTarget;
  }

  _startLoop() {
    if (this._raf || !this._shouldRun()) return;
    this._lastTs = 0;
    this._runFor = 0;
    this._raf = requestAnimationFrame(this._tick);
  }

  _tick(ts) {
    this._raf = 0;
    if (!this._shouldRun()) return;
    this._raf = requestAnimationFrame(this._tick);
    const minDt = 1000 / this._maxFps();
    if (!this._lastTs) this._lastTs = ts - minDt;
    const elapsed = ts - this._lastTs;
    if (elapsed < minDt - 2) return;
    this._lastTs = ts;
    this._watchPerf(elapsed, minDt);
    this._frame(Math.min(elapsed / 1000, 0.1), false);
  }

  // EMA frame-time watchdog for quality "auto" and "cinema": steps down from medium to low,
  // lite, and still frames (or drops cinema once to high) when frame times exceed budget for >3 s.
  _watchPerf(elapsed, minDt) {
    const cinema = this._renderer.quality === "cinema";
    if (this._config.quality && this._config.quality !== "auto" && !cinema) return;
    this._runFor = (this._runFor || 0) + elapsed;
    if (this._runFor < PERF_WARMUP_MS) return;
    const p = this._perf;
    p.ema = p.ema ? p.ema * 0.92 + elapsed * 0.08 : elapsed;
    if (p.ema > minDt * 1.7 && elapsed < 500) p.slowFor += elapsed;
    else p.slowFor = Math.max(0, p.slowFor - elapsed * 0.5);
    if (p.slowFor > 3000) {
      p.ema = 0;
      p.slowFor = 0;
      if (cinema) {
        this._cinemaOff = true;
        this._renderer.setQuality("high");
        this._layout();
        return;
      }
      const next = { high: "medium", medium: "low", low: "lite" }[this._qualityName()];
      if (!next) {
        this._goStill(true);
        return;
      }
      this._autoQuality = next;
      this._renderer.setQuality(next);
      this._layout();
    }
  }

  _frame(dt, snap) {
    const tgt = this._skyTarget;
    if (!tgt || !this._renderer) return;
    if (!snap && this._focusKind === "now" && performance.now() - this._targetStamp > 30000 && this._model) {
      this._updateFocus(true);
    }
    let s = this._sky;
    if (!s || snap) {
      s = this._sky = JSON.parse(JSON.stringify(this._skyTarget));
    } else {
      const k = 1 - Math.exp(-dt * 5);
      const kw = 1 - Math.exp(-dt * 2.5);
      for (const key of SKY_VEC3) s[key] = v3mix(s[key], this._skyTarget[key], k);
      s.sunDir = v3norm(s.sunDir);
      s.moonDir = v3norm(s.moonDir);
      s.lightDir = v3norm(s.lightDir);
      for (const key of SKY_FLOAT) s[key] = lerp(s[key], this._skyTarget[key], key === "rain" || key === "snow" || key === "hail" ? kw : k);
      s.moonPhase += wrapPi(this._skyTarget.moonPhase - s.moonPhase) * k;
      s.slant = lerp(s.slant, this._skyTarget.slant, kw);
      s.lightning = lerp(s.lightning, this._skyTarget.lightning, kw);
      s.windSpeed = lerp(s.windSpeed, this._skyTarget.windSpeed, kw);
      s.windDir = [lerp(s.windDir[0], this._skyTarget.windDir[0], kw), lerp(s.windDir[1], this._skyTarget.windDir[1], kw)];
    }
    this._time = (this._time + dt) % 100000;
    this._wind[0] = (this._wind[0] + s.windDir[0] * s.windSpeed * dt) % 4096;
    this._wind[1] = (this._wind[1] + s.windDir[1] * s.windSpeed * dt) % 4096;
    this._stepLightning(dt, s.lightning);
    const kp = snap ? 1 : 1 - Math.exp(-dt * 4);
    this._par = [lerp(this._par[0], this._parTarget[0], kp), lerp(this._par[1], this._parTarget[1], kp)];
    const v = this._view;
    const L = this._flash;
    const sc = sceneState(this._config.scenery);
    this._renderer.draw(s, {
      time: this._time,
      wind: this._wind,
      flash: L.v,
      flashAz: L.az,
      bolt: L.bolt,
      boltSeed: L.seed,
      hfov: v.hfov,
      hMin: v.hMin,
      hMax: v.hMax,
      front: v.front,
      par: this._par,
      scenery: sc.id,
      layerA: sc.layerA,
      layerB: sc.layerB,
      layerCount: sc.layerCount,
      surface: sc.surface,
      sceneTint: sc.tint,
      rainLayers: this._precipLayers("rain"),
      snowLayers: this._precipLayers("snow"),
      hailLayers: this._precipLayers("hail"),
      snap,
    });
  }

  _stepLightning(dt, amount) {
    const L = this._flash;
    if (amount > 0.3 && !this._still) {
      L.next -= dt;
      if (L.next <= 0) {
        L.t = 0;
        L.az = (Math.random() - 0.5) * this._view.hfov * 0.75;
        L.hasBolt = Math.random() < 0.65;
        L.seed = Math.random() * 100;
        L.next = (2.2 + Math.random() * 6) / amount;
      }
    }
    L.t += dt;
    const env = L.t < 0.05 ? 1 : L.t < 0.1 ? 0.25 : L.t < 0.17 ? 0.85 : Math.exp(-(L.t - 0.17) * 9);
    L.v = L.t > 1.2 ? 0 : env * Math.min(amount, 1);
    L.bolt = L.hasBolt && L.t < 0.28 ? env : 0;
  }
}
