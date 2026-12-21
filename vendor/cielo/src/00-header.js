/*!
 * Cielo Weather Card __VERSION__
 * A living sky for Home Assistant weather entities.
 * Generated from src/ via build.mjs. Edit the source modules rather than this bundle.
 */
const VERSION = "__VERSION__";
const CARD_TYPE = "cielo-weather-card";
const EDITOR_TYPE = "cielo-weather-card-editor";

const DEFAULTS = {
  show_metrics: true,
  show_hourly: true,
  show_daily: true,
  metrics: ["wind", "humidity", "precipitation", "uv_index", "pressure"],
  hours_to_show: 24,
  forecast_days: 7,
  sky_height: 220,
  scenery: "mountains",
  quality: "auto",
  animations: true,
  parallax: true,
  decimals: 0,
  layout: "card",
  show_clock: true,
  // Local adaptation (Animated Background): atmospheric effect levels.
  aurora: "auto",
  meteors: "auto",
  rainbow: "auto",
  halo: "auto",
  birds: "auto",
  puddles: "auto",
  window_drops: "off",
  mist: "auto",
  season: "auto",
  wind_effects: "auto",
  snow_cover: "auto",
  heat_shimmer: "auto",
};

const METRIC_KEYS = [
  "feels_like",
  "wind",
  "wind_gust",
  "humidity",
  "precipitation",
  "uv_index",
  "pressure",
  "visibility",
  "dew_point",
  "cloud_coverage",
  "sunrise",
  "sunset",
];
