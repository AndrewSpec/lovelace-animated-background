// Background-only adaptation of Cielo Weather Card (see NOTICE.md).
// The full weather card UI is never shown; only the animated WebGL sky is kept.

const SKY_BACKGROUND_TAG = "cielo-sky-background";

const BACKGROUND_STYLES = `
:host {
  display: block;
  width: 100%;
  height: 100%;
  background: transparent;
  --ha-card-background: transparent;
  --card-background-color: transparent;
}
ha-card {
  background: transparent !important;
  box-shadow: none !important;
  border-radius: 0 !important;
  height: 100%;
}
.wrap.background {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
}
.wrap.background .hero {
  position: absolute;
  inset: 0;
  height: auto;
  cursor: default;
}
.wrap.background .hero canvas { display: block; }
.wrap.background .scrim,
.wrap.background .overlay,
.wrap.background .deck,
.wrap.background .alert { display: none !important; }
`;

class CieloSkyBackground extends CieloWeatherCard {
  setConfig(config) {
    super.setConfig({
      ...config,
      layout: "background",
      show_metrics: false,
      show_hourly: false,
      show_daily: false,
      show_clock: false,
      metrics: [],
    });
  }

  _build() {
    super._build();
    if (!this._els) return;
    if (!this._bgStyle) {
      const style = document.createElement("style");
      style.id = "cielo-background-style";
      style.textContent = BACKGROUND_STYLES;
      this.shadowRoot.appendChild(style);
      this._bgStyle = style;
    }
    this._els.wrap.classList.add("background");
    this._els.hero.removeAttribute("role");
    this._els.hero.removeAttribute("tabindex");
  }

  // Background mode has no interactive weather card: skip UI listeners and
  // forecast subscriptions entirely.
  _bindEvents() {}
  _maybeSubscribe() {}
  _subscribe() {}
  _unsubscribe() {}

  _updateAll() {
    if (!this._els || !this._hass || !this._config) return;
    const id = this._config.entity;
    const so = id ? this._hass.states[id] : null;
    if (!so) {
      this._model = null;
      return;
    }
    this._model = this._buildModel();
    if (!this._model) return;
    this._updateFocus(true);
  }

  _updateFocus() {
    if (!this._model) return;
    super._updateFocus(true);
  }

  _renderGraph() {}
  _renderDaily() {}
  _updateCursor() {}
  _markSelectedDay() {}
  _renderMetrics() {}

  destroy() {
    this._connected = false;
    this.remove();
    this._detach();
    clearTimeout(this._disposeTimer);
    this._releaseRenderer();
  }
}

if (!window.customElements.get(SKY_BACKGROUND_TAG)) {
  window.customElements.define(SKY_BACKGROUND_TAG, CieloSkyBackground);
}
