/* Baga Printer Card — card Lovelace per stampanti 3D Anycubic (integrazione «anycubic»), web component senza build.
 * Stile delle card growbox-summary / heating-summary: intestazione compatta (icona, titolo, badge di stato) che si apre
 * al tocco; aperta mostra lavoro in corso (anteprima, anello di avanzamento, tempi), temperature, unità multicolore,
 * consumo della presa con grafico delle ultime ore e i comandi (camera, pausa/riprendi, stop, presa).
 * Un alone dal bordo alto prende il colore dello stato (in stampa, in pausa, completata, errore).
 * Le entità della stampante si trovano da sole nel registro (piattaforma + translation_key); si possono forzare con
 * `entities:`. Quelle della presa si indicano a mano.
 *
 *   type: custom:baga-printer-card
 *   title: Kobra X                 # facoltativo (predefinito: nome del dispositivo)
 *   icon: mdi:printer-3d           # facoltativo
 *   device_id: …                   # facoltativo: se ci sono più stampanti
 *   compact: true                  # predefinito true: parte chiusa, un tocco sull'intestazione la apre
 *   plug: switch.presa_…           # facoltativi: presa e misure
 *   power: sensor.…_potenza
 *   current: sensor.…_corrente
 *   voltage: sensor.…_tensione
 *   energy_today: sensor.…         # utility_meter giornaliero (ieri = attributo last_period)
 *   energy_month: sensor.…
 *   power_max: 1300                # scala della barra della potenza (W)
 *   chart_hours: 3                 # grafico della potenza (0 = niente grafico)
 *   entities:                      # facoltativo: forza singole entità (chiavi in KEYS) e le bobine
 *     status: sensor.…
 *     slots: [sensor.…_slot_1, …]
 */
(() => {
  const TAG = "baga-printer-card";
  const VERSION = "0.1.0";
  if (customElements.get(TAG)) return;

  const PLATFORM = "anycubic";
  // chiave della card -> [dominio, translation_key] dell'integrazione
  const KEYS = {
    status: ["sensor", "status"], progress: ["sensor", "progress"], layer: ["sensor", "current_layer"],
    layers: ["sensor", "total_layers"], remaining: ["sensor", "time_remaining"], elapsed: ["sensor", "print_time"],
    file: ["sensor", "filename"], filament: ["sensor", "filament_used"], nozzle: ["sensor", "nozzle_temperature"],
    bed: ["sensor", "bed_temperature"], nozzle_target: ["number", "nozzle_target"], bed_target: ["number", "bed_target"],
    fan: ["number", "fan_speed"], speed: ["select", "speed_mode"], paused: ["binary_sensor", "paused"],
    printing: ["binary_sensor", "printing"], pause_reason: ["sensor", "pause_reason"], firmware: ["sensor", "firmware"],
    thumbnail: ["image", "object_thumbnail"], camera: ["camera", "camera"], pause: ["button", "pause"],
    resume: ["button", "resume"], stop: ["button", "stop"], loaded_slot: ["sensor", "ace_loaded_slot"],
  };
  const SPEED_IT = { silent: "Silenziosa", standard: "Standard", sport: "Sport", ludicrous: "Ludicrous" };
  const ARM_MS = 3000; // comandi: il primo tocco chiede conferma, il secondo entro 3 s esegue
  const HISTORY_REFRESH = 120000;

  // stato -> etichetta, colore (r,g,b), icona, animazione dell'icona
  const STATES = {
    printing: { t: "In stampa", rgb: "124,92,255", rgb2: "34,211,238", i: "mdi:printer-3d-nozzle", glow: true },
    paused: { t: "In pausa", rgb: "245,158,11", rgb2: "253,224,71", i: "mdi:pause-circle", glow: true },
    done: { t: "Completata", rgb: "16,185,129", rgb2: "167,243,208", i: "mdi:check-circle", glow: true },
    error: { t: "Errore", rgb: "239,68,68", rgb2: "252,165,165", i: "mdi:alert-circle", glow: true },
    idle: { t: "Pronta", rgb: "100,116,139", rgb2: "148,163,184", i: "mdi:printer-3d" },
    offline: { t: "Offline", rgb: "100,116,139", rgb2: "148,163,184", i: "mdi:printer-3d-off" },
    other: { t: "", rgb: "100,116,139", rgb2: "148,163,184", i: "mdi:printer-3d" },
  };

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const isNum = (v) => v !== null && v !== undefined && v !== "" && !isNaN(Number(v));
  const dur = (h) => {
    if (h === null) return "—";
    const m = Math.round(h * 60), hh = Math.floor(m / 60), mm = m % 60;
    return hh ? `${hh}h ${String(mm).padStart(2, "0")}m` : `${mm}m`;
  };
  const kwh = (wh) => (wh === null || isNaN(wh) ? "—" : wh < 1000 ? `${Math.round(wh)} Wh` : `${(wh / 1000).toFixed(2).replace(".", ",")} kWh`);
  const bad = (s) => s === undefined || s === null || s === "" || /^(unknown|unavailable|none)$/i.test(String(s));

  const CSS = `
    :host { display: block; }
    * { box-sizing: border-box; }
    ha-card { position: relative; overflow: hidden; color: var(--primary-text-color); --c: 100,116,139; --c2: 148,163,184; }
    /* alone dal bordo alto col colore dello stato (come growbox/heating: 85 px, non segue l'altezza) */
    .glow { position: absolute; inset: 0; pointer-events: none; z-index: 0; opacity: 0; transition: opacity .6s ease;
            background: radial-gradient(ellipse 75% 85px at 50% 0%, rgba(var(--c),.24), rgba(var(--c),.09) 60%, rgba(var(--c),0) 100%); }
    ha-card.lit .glow { opacity: 1; }
    .chead, .wrap { position: relative; z-index: 1; }
    button { font: inherit; color: inherit; }

    /* intestazione: come growbox-summary-card / baga-heading-card */
    .chead { display: flex; align-items: center; gap: 12px; padding: 8px 14px 8px 16px; min-height: 52px; user-select: none;
             -webkit-tap-highlight-color: transparent; outline: none; border-radius: var(--ha-card-border-radius, 12px); }
    ha-card.compact .chead { cursor: pointer; }
    .chead:focus-visible { box-shadow: inset 0 0 0 2px var(--primary-color); }
    .cicon { flex: none; display: inline-flex; color: var(--primary-text-color); --mdc-icon-size: 24px; transition: color .4s ease; }
    ha-card.lit .cicon { color: rgb(var(--c)); }
    ha-card.printing .cicon ha-icon { animation: bp-nozzle 1.6s ease-in-out infinite; }
    .ctitle { flex: 1 1 auto; min-width: 0; font-size: 1.1em; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .badges { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; flex: 0 1 auto; }
    .badge { --tone: var(--secondary-text-color); height: 26px; min-width: 26px; padding: 0 8px 0 6px; border-radius: 13px;
             display: flex; align-items: center; justify-content: center; gap: 4px; color: var(--tone); cursor: pointer;
             background: color-mix(in srgb, var(--tone) 14%, transparent); font-size: .8em; font-weight: 600; line-height: 1;
             font-variant-numeric: tabular-nums; white-space: nowrap; -webkit-tap-highlight-color: transparent; }
    .badge ha-icon { --mdc-icon-size: 16px; display: inline-flex; }
    .badge.tm { --tone: var(--primary-text-color); background: color-mix(in srgb, var(--secondary-text-color) 12%, transparent); }
    .badge.off { opacity: .6; background: color-mix(in srgb, var(--tone) 8%, transparent); }
    .badge.hot ha-icon { animation: bp-flicker .9s ease-in-out infinite; transform-origin: 50% 90%; }
    .badge .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--tone); margin: 0 2px; }
    .badge.live .dot { box-shadow: 0 0 6px var(--tone); animation: bp-dot 1.6s ease-in-out infinite; }
    .chev { flex: none; width: 7px; height: 7px; margin: 0 6px 0 2px; opacity: .55;
            border-right: 2px solid var(--secondary-text-color); border-bottom: 2px solid var(--secondary-text-color);
            transform: rotate(-45deg); transition: transform .2s, opacity .2s; }
    ha-card:not(.compact) .chev { display: none; }
    ha-card.open .chev { transform: rotate(45deg); opacity: 1; }

    /* corpo richiudibile */
    .wrap { display: grid; grid-template-rows: 0fr; transition: grid-template-rows .25s ease; }
    ha-card.open .wrap, ha-card:not(.compact) .wrap { grid-template-rows: 1fr; }
    .inner { min-height: 0; overflow: hidden; }
    ha-card.compact:not(.open) .inner { visibility: hidden; transition: visibility 0s .25s; }
    .kids { display: flex; flex-direction: column; gap: 14px; padding: 4px 16px 16px; }

    .tile { border-radius: 14px; padding: 9px 11px; background: rgba(128,128,128,.10); border: 1.5px solid transparent; min-width: 0;
            transition: background-color .2s ease, border-color .3s ease; }
    [data-mi] { cursor: pointer; -webkit-tap-highlight-color: transparent; }
    .tile[data-mi]:hover { background-color: rgba(128,128,128,.16); }
    [data-mi]:focus-visible, .act:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 1px; }
    .lbl { display: flex; align-items: center; gap: 5px; font-size: 10.5px; letter-spacing: .07em; text-transform: uppercase;
           color: var(--secondary-text-color); white-space: nowrap; }
    .lbl ha-icon { --mdc-icon-size: 13px; display: inline-flex; }
    .val { font-size: 15px; font-weight: 600; margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
    .sec { font-size: 10.5px; letter-spacing: .1em; text-transform: uppercase; color: var(--secondary-text-color); margin-bottom: -6px; }

    /* lavoro in corso */
    .job { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .thumb { width: 52px; height: 52px; flex: none; border-radius: 14px; overflow: hidden; display: grid; place-items: center;
             background: rgba(128,128,128,.10); color: rgb(var(--c2)); --mdc-icon-size: 28px; }
    .thumb img { width: 100%; height: 100%; object-fit: contain; }
    .jtxt { flex: 1; min-width: 0; }
    .jt { font-size: 15px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .js { font-size: 12.5px; color: var(--secondary-text-color); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .warnbox { display: flex; align-items: center; gap: 8px; padding: 9px 12px; border-radius: 12px; font-size: 13px;
               background: rgba(245,158,11,.14); color: color-mix(in srgb, #f59e0b 75%, var(--primary-text-color)); }
    .warnbox ha-icon { --mdc-icon-size: 18px; flex: none; }

    .prog { display: flex; align-items: center; gap: 14px; }
    .ring { position: relative; width: 112px; height: 112px; flex: none; }
    .ring svg { width: 100%; height: 100%; transform: rotate(-90deg); overflow: visible; }
    .ring .bg { stroke: rgba(128,128,128,.16); }
    .ring .fg { transition: stroke-dashoffset 1s ease; filter: drop-shadow(0 0 5px rgba(var(--c),.45)); }
    .ring .ct { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
    .ring .pc { font-size: 28px; font-weight: 300; line-height: 1; letter-spacing: -.5px; font-variant-numeric: tabular-nums; }
    .ring .pc small { font-size: 13px; margin-left: 1px; color: var(--secondary-text-color); }
    .ring .ly { font-size: 10px; letter-spacing: .05em; color: var(--secondary-text-color); margin-top: 4px; min-height: 12px; }
    .stats { flex: 1; min-width: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }

    /* temperature */
    .temps { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .trow { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; }
    .tv { font-size: 18px; font-weight: 400; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .tv small { font-size: 12px; color: var(--secondary-text-color); }
    .tile.heat { border-color: rgba(255,138,61,.45);
                 background-image: radial-gradient(120% 100% at 50% 100%, rgba(255,122,40,.28), rgba(255,122,40,0) 70%); }
    .tile.heat .lbl ha-icon { color: #ff8a3d; animation: bp-flicker .9s ease-in-out infinite; transform-origin: 50% 90%; }
    .bar { height: 5px; border-radius: 3px; background: rgba(128,128,128,.2); overflow: hidden; margin-top: 7px; }
    .bar > div { height: 100%; border-radius: 3px; transition: width .6s ease; }
    .tbar > div { background: linear-gradient(90deg, #f59e0b, #ef4444); }
    .meta { display: flex; flex-wrap: wrap; gap: 6px; margin-top: -4px; }
    .chip { display: inline-flex; align-items: center; gap: 5px; padding: 4px 9px; border-radius: 999px; font-size: 12px;
            background: rgba(128,128,128,.10); color: var(--secondary-text-color); }
    .chip ha-icon { --mdc-icon-size: 15px; display: inline-flex; }
    .chip.on { color: var(--primary-text-color); }
    .chip.on ha-icon { color: #29b6f6; }
    .chip.spin ha-icon { animation: bp-spin 1.2s linear infinite; }

    /* bobine */
    .spools { display: grid; grid-template-columns: repeat(var(--n, 4), minmax(0, 1fr)); gap: 8px; }
    .spool { display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 10px 4px 9px; text-align: center; }
    .spool.on { border-color: rgba(var(--c),.6); background-color: rgba(var(--c),.10); }
    .reel { width: 34px; height: 34px; border-radius: 50%; position: relative;
            background: radial-gradient(circle, var(--card-background-color, #1c1c1c) 0 22%, rgba(0,0,0,.25) 23% 27%, var(--col) 28% 100%);
            box-shadow: inset 0 0 0 2px rgba(255,255,255,.14), inset 0 -4px 8px rgba(0,0,0,.25), 0 2px 10px color-mix(in srgb, var(--col) 45%, transparent); }
    .spool.empty .reel { opacity: .3; --col: rgba(128,128,128,.6); }
    .spool .m { font-size: 12px; font-weight: 600; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .spool .s { font-size: 9.5px; letter-spacing: .06em; color: var(--secondary-text-color); white-space: nowrap; }
    .spool.on .s { color: rgb(var(--c)); font-weight: 600; }

    /* consumo */
    .pwr { display: flex; align-items: center; gap: 12px; }
    .pic { width: 38px; height: 38px; flex: none; border-radius: 12px; display: grid; place-items: center; --mdc-icon-size: 20px;
           color: var(--w); background: color-mix(in srgb, var(--w) 16%, transparent); box-shadow: 0 0 14px color-mix(in srgb, var(--w) 22%, transparent); }
    .pmid { flex: 1; min-width: 0; }
    .pv { display: flex; align-items: baseline; gap: 8px; }
    .pv b { font-size: 22px; font-weight: 400; font-variant-numeric: tabular-nums; }
    .pv b small { font-size: 12px; color: var(--secondary-text-color); }
    .pv span { font-size: 12px; color: var(--secondary-text-color); }
    .pbar > div { background: linear-gradient(90deg, #22d3ee, var(--w)); }
    .pside { flex: none; text-align: right; font-size: 11.5px; line-height: 1.5; color: var(--secondary-text-color); font-variant-numeric: tabular-nums; }
    .chart { position: relative; height: 64px; margin: 6px -11px -9px; }
    .chart svg { display: block; width: 100%; height: 100%; }
    .chart .cl { position: absolute; top: 2px; right: 12px; font-size: 10px; color: var(--secondary-text-color); }
    .energy { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }

    /* comandi: come i tasti della heating-summary-card */
    .acts { display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; gap: 8px; }
    .act { position: relative; display: flex; align-items: center; gap: 8px; min-width: 0; padding: 6px 10px 6px 6px; border-radius: 12px;
           cursor: pointer; overflow: hidden; background: rgba(128,128,128,.10); border: 1.5px solid transparent; -webkit-tap-highlight-color: transparent;
           transition: border-color .3s ease, background-color .2s ease, transform .1s ease; user-select: none; }
    .act:hover { background-color: rgba(128,128,128,.16); border-color: rgba(var(--a), .35); }
    .act:active { transform: scale(.97); }
    .act .ic { width: 28px; height: 28px; border-radius: 50%; flex: none; display: flex; align-items: center; justify-content: center;
               background: rgba(var(--a), .22); color: rgb(var(--a)); --mdc-icon-size: 16px; transition: all .3s ease; }
    .act .n { font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .act.on { border-color: rgba(var(--a), .7); background: radial-gradient(120% 90% at 50% 100%, rgba(var(--a), .32), rgba(var(--a), 0) 75%), rgba(var(--a), .08); }
    .act.on .ic { background: rgb(var(--a)); color: #fff; }
    .act.armed { border-color: rgb(var(--a)); background: rgba(var(--a), .9); color: #fff; }
    .act.armed .ic { background: rgba(255,255,255,.25); color: #fff; }
    .act.sent .ic { background: rgb(var(--a)); color: #fff; }
    .empty { font-size: 13px; color: var(--secondary-text-color); }

    @keyframes bp-spin { to { transform: rotate(360deg); } }
    @keyframes bp-dot { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .4; transform: scale(.7); } }
    @keyframes bp-nozzle { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(2px); } }
    @keyframes bp-flicker { 0%, 100% { transform: scale(1, 1) rotate(0deg); } 25% { transform: scale(1.06, .94) rotate(-3deg); }
                            50% { transform: scale(.95, 1.07) rotate(2deg); } 75% { transform: scale(1.04, .97) rotate(-2deg); } }
    @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
  `;

  class BagaPrinterCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._open = false; // riparte sempre chiusa
      this._sig = "";
      this._ids = null;
      this._hist = null; // { t: [ms], v: [W] } della potenza
      this._armed = null; // { key, timer }
    }

    static getStubConfig() { return {}; }

    static getConfigForm() {
      return {
        schema: [
          { type: "grid", name: "", flatten: true, schema: [
            { name: "title", selector: { text: {} } },
            { name: "icon", selector: { icon: {} } },
          ] },
          { name: "device_id", selector: { device: { filter: { integration: PLATFORM } } } },
          { name: "compact", selector: { boolean: {} } },
          { type: "expandable", name: "", title: "Presa e consumo", flatten: true, schema: [
            { name: "plug", selector: { entity: { domain: "switch" } } },
            { name: "power", selector: { entity: { domain: "sensor", device_class: "power" } } },
            { type: "grid", name: "", flatten: true, schema: [
              { name: "current", selector: { entity: { domain: "sensor", device_class: "current" } } },
              { name: "voltage", selector: { entity: { domain: "sensor", device_class: "voltage" } } },
              { name: "energy_today", selector: { entity: { domain: "sensor", device_class: "energy" } } },
              { name: "energy_month", selector: { entity: { domain: "sensor", device_class: "energy" } } },
              { name: "power_max", selector: { number: { min: 100, max: 3000, step: 50, mode: "box", unit_of_measurement: "W" } } },
              { name: "chart_hours", selector: { number: { min: 0, max: 24, step: 1, mode: "box", unit_of_measurement: "h" } } },
            ] },
          ] },
        ],
        computeLabel: (s) => ({
          title: "Titolo", icon: "Icona", device_id: "Stampante", compact: "Compatta (si apre al tocco)", plug: "Presa",
          power: "Potenza", current: "Corrente", voltage: "Tensione", energy_today: "Energia oggi", energy_month: "Energia mese",
          power_max: "Scala potenza", chart_hours: "Ore del grafico",
        }[s.name] || s.name),
      };
    }

    setConfig(config) {
      if (config?.entities != null && (typeof config.entities !== "object" || Array.isArray(config.entities))) throw new Error("'entities' deve essere un elenco chiave: entità");
      this._config = { compact: true, power_max: 1300, chart_hours: 3, ...(config || {}) };
      this._ids = null;
      this._sig = "";
      this._hist = null;
      this._build();
    }

    getCardSize() { return this._config?.compact && !this._open ? 1 : 9; }
    getGridOptions() { return { columns: 12, min_columns: 6, rows: "auto" }; }

    set hass(hass) {
      const first = !this._hass;
      this._hass = hass;
      if (!this._config) return;
      if (!this._ids || first || this._regSize !== Object.keys(hass.entities || {}).length) this._ids = this._resolve();
      const sig = this._watch().map((id) => { const s = hass.states[id]; return s ? `${s.state}${s.attributes.entity_picture || ""}${s.attributes.color || ""}${s.attributes.remaining ?? ""}${s.attributes.last_period ?? ""}` : "-"; }).join("|");
      if (sig === this._sig) return;
      this._sig = sig;
      this._update();
    }

    connectedCallback() {
      clearInterval(this._tick);
      // ora di fine e grafico vanno avanti anche senza cambi di stato
      this._tick = setInterval(() => { this._sig = ""; this._update(); }, 60000);
      if (this._hass && this._config) this._update();
    }

    disconnectedCallback() {
      clearInterval(this._tick);
      this._tick = null;
      this._disarm();
    }

    // ------------------------------------------------------------------ entità

    _resolve() {
      const c = this._config, hass = this._hass;
      const reg = hass.entities || {}, devs = hass.devices || {};
      this._regSize = Object.keys(reg).length;
      const all = Object.values(reg).filter((e) => e.platform === PLATFORM);
      let dev = c.device_id;
      if (!dev) dev = all.find((e) => e.translation_key === "status" && e.device_id)?.device_id;
      this._device = dev ? devs[dev] : null;
      const mine = dev ? all.filter((e) => e.device_id === dev || devs[e.device_id]?.via_device_id === dev) : all;
      const ids = {};
      for (const [key, [domain, tk]] of Object.entries(KEYS)) {
        const hit = mine.find((e) => e.translation_key === tk && e.entity_id.startsWith(`${domain}.`));
        if (hit) ids[key] = hit.entity_id;
      }
      const slotNum = (id) => Number((id.match(/(\d+)$/) || [])[1] || 0);
      ids.slots = mine.filter((e) => e.translation_key === "ace_slot").map((e) => e.entity_id).sort((a, b) => slotNum(a) - slotNum(b) || a.localeCompare(b));
      for (const k of ["plug", "power", "current", "voltage", "energy_today", "energy_month"]) if (c[k]) ids[k] = c[k];
      const over = c.entities || {};
      for (const [k, v] of Object.entries(over)) if (v) ids[k] = k === "slots" ? [].concat(v) : v;
      return ids;
    }

    _watch() {
      const ids = this._ids || {};
      return [...Object.entries(ids).filter(([k]) => k !== "slots").map(([, v]) => v), ...(ids.slots || [])];
    }

    _st(key) { const id = this._ids?.[key]; return id ? this._hass?.states[id] : undefined; }
    _s(key) { return this._st(key)?.state; }
    _n(key) { const v = this._s(key); return isNum(v) ? Number(v) : null; }

    _status() {
      const raw = String(this._s("status") ?? (this._ids?.status ? "unavailable" : "unknown")).toLowerCase();
      const paused = this._s("paused") === "on" || raw.includes("pause");
      let key = "other";
      if (paused) key = "paused";
      else if (raw === "printing" || raw === "busy" || this._s("printing") === "on") key = "printing";
      else if (/finish|complete|done/.test(raw)) key = "done";
      else if (/error|fail/.test(raw)) key = "error";
      else if (/idle|free|ready|standby/.test(raw)) key = "idle";
      else if (/unavail|offline|unknown/.test(raw)) key = "offline";
      const st = { ...STATES[key], key, raw };
      if (!st.t) st.t = raw.charAt(0).toUpperCase() + raw.slice(1);
      st.active = key === "printing" || key === "paused";
      return st;
    }

    // ------------------------------------------------------------------ struttura

    _build() {
      const c = this._config;
      this.shadowRoot.innerHTML = `<style>${CSS}</style>
        <ha-card class="${c.compact ? "compact" : ""}"><div class="glow"></div>
          <div class="chead" ${c.compact ? 'role="button" tabindex="0" aria-expanded="false"' : ""}>
            <span class="cicon"><ha-icon></ha-icon></span>
            <div class="ctitle"></div>
            <div class="badges"></div>
            <div class="chev"></div>
          </div>
          <div class="wrap"><div class="inner"><div class="kids"></div></div></div>
        </ha-card>`;
      const $ = (q) => this.shadowRoot.querySelector(q);
      this._el = { card: $("ha-card"), head: $(".chead"), icon: $(".cicon ha-icon"), title: $(".ctitle"), badges: $(".badges"), body: $(".kids") };
      this._el.card.addEventListener("click", (e) => this._click(e));
      this._el.card.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        if (e.target.closest?.("[data-mi], [data-act], .chead")) { e.preventDefault(); this._click(e); }
      });
      this._applyOpen();
      if (this._hass) this._update();
    }

    _click(e) {
      const act = e.target.closest("[data-act]");
      if (act) return this._action(act.dataset.act, act);
      const mi = e.target.closest("[data-mi]");
      if (mi) { e.stopPropagation(); return this._moreInfo(mi.dataset.mi); }
      if (e.target.closest(".chead") && this._config.compact) this._toggle();
    }

    _toggle() {
      this._open = !this._open;
      this._applyOpen();
      this._sig = "";
      this._update();
    }

    _applyOpen() {
      const { card, head } = this._el;
      card.classList.toggle("open", this._open);
      if (this._config.compact) head.setAttribute("aria-expanded", String(this._open));
    }

    _visible() { return !this._config.compact || this._open; }

    _update() {
      if (!this._el || !this._hass || !this._ids) return;
      const st = this._status();
      const card = this._el.card;
      card.style.setProperty("--c", st.rgb);
      card.style.setProperty("--c2", st.rgb2);
      card.classList.toggle("lit", !!st.glow);
      card.classList.toggle("printing", st.key === "printing");
      this._el.icon.setAttribute("icon", this._config.icon || st.i);
      this._el.title.textContent = this._config.title || this._device?.name_by_user || this._device?.name || "Stampante 3D";
      this._el.badges.innerHTML = this._badges(st);
      if (!this._visible()) return;
      this._loadHistory();
      this._el.body.innerHTML = this._ids.status ? this._body(st) : '<div class="empty">Nessuna stampante Anycubic trovata: indica <code>device_id</code> o le entità in <code>entities</code>.</div>';
    }

    _mi(id) { return id && this._hass.states[id] ? ` data-mi="${esc(id)}" tabindex="0" role="button"` : ""; }

    // ------------------------------------------------------------------ intestazione

    _badges(st) {
      const out = [];
      const pr = this._n("progress");
      const tone = st.glow ? `rgb(${st.rgb})` : "var(--secondary-text-color)";
      const label = st.active && pr !== null ? `${Math.round(pr)}%` : st.t;
      out.push(`<div class="badge${st.key === "printing" ? " live" : ""}${st.key === "offline" ? " off" : ""}" style="--tone:${tone}"${this._mi(this._ids.status)} title="${esc(st.t)}"><span class="dot"></span><span>${esc(label)}</span></div>`);
      const rem = this._n("remaining");
      if (st.key === "printing" && rem) out.push(`<div class="badge tm"${this._mi(this._ids.remaining)} title="Tempo rimanente"><ha-icon icon="mdi:timer-sand"></ha-icon><span>${dur(rem)}</span></div>`);
      const noz = this._n("nozzle"), tgt = this._n("nozzle_target");
      if (noz !== null && (st.active || noz > 45 || tgt)) {
        const heating = tgt && noz < tgt - 3;
        out.push(`<div class="badge${heating ? " hot" : " tm"}" style="${heating ? "--tone:#ff8a3d" : ""}"${this._mi(this._ids.nozzle)} title="Ugello"><ha-icon icon="mdi:printer-3d-nozzle-heat"></ha-icon><span>${Math.round(noz)}°</span></div>`);
      }
      const plug = this._s("plug");
      if (plug === "off") out.push(`<div class="badge off"${this._mi(this._ids.plug)} title="Presa spenta"><ha-icon icon="mdi:power-plug-off"></ha-icon></div>`);
      else {
        const W = this._n("power");
        if (W !== null) out.push(`<div class="badge" style="--tone:${this._wColor(W)}"${this._mi(this._ids.power)} title="Potenza"><ha-icon icon="mdi:lightning-bolt"></ha-icon><span>${Math.round(W)} W</span></div>`);
      }
      return out.join("");
    }

    _wColor(W) { return W === null ? "#64748b" : W > 600 ? "#f97316" : W > 150 ? "#eab308" : "#22d3ee"; }

    // ------------------------------------------------------------------ corpo

    _body(st) {
      return [this._job(st), this._progress(st), this._temps(), this._spools(st), this._energy(), this._actions(st)].filter(Boolean).join("");
    }

    _job(st) {
      let file = this._s("file") || "";
      if (bad(file)) file = "";
      const meta = file.match(/_(PLA|PETG|ABS|ASA|TPU|PA|PC)[^_]*_([\d.]+)_/i);
      const title = file.replace(/\.(gcode|3mf)$/i, "").replace(/_(PLA|PETG|ABS|ASA|TPU|PA|PC).*$/i, "").replace(/\(\d+\)/g, "").replace(/[_-]+/g, " ").trim();
      const pic = this._st("thumbnail")?.attributes?.entity_picture;
      const thumb = pic && file ? `<img src="${esc(pic)}" alt="">` : `<ha-icon icon="${st.i}"></ha-icon>`;
      const sub = title ? (meta ? `${meta[1].toUpperCase()} · ${meta[2]} mm` : esc(st.t)) : st.key === "idle" ? "Nessuna stampa in corso" : esc(st.t);
      const reason = this._s("pause_reason");
      const note = st.key === "paused" && !bad(reason) ? `<div class="warnbox"><ha-icon icon="mdi:alert"></ha-icon><span>${esc(reason)}</span></div>` : "";
      return `<div class="job"><div class="thumb"${this._mi(pic && file ? this._ids.thumbnail : null)}>${thumb}</div>
          <div class="jtxt"><div class="jt">${title ? esc(title) : esc(this._el.title.textContent)}</div><div class="js">${sub}</div></div></div>${note}`;
    }

    _stat(icon, label, val, id) {
      return `<div class="tile"${this._mi(id)}><div class="lbl"><ha-icon icon="${icon}"></ha-icon>${label}</div><div class="val">${val}</div></div>`;
    }

    _progress(st) {
      const prog = st.active ? (this._n("progress") ?? 0) : st.key === "done" ? 100 : 0;
      const lay = this._n("layer"), tot = this._n("layers");
      const rem = this._n("remaining"), ela = this._n("elapsed"), fil = this._n("filament");
      let eta = "—";
      if (st.active && rem !== null && st.key !== "paused") {
        const d = new Date(Date.now() + rem * 3600e3);
        eta = d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
        if (d.toDateString() !== new Date().toDateString()) eta = `${d.toLocaleDateString("it-IT", { weekday: "short" })} ${eta}`;
      }
      const R = 50, C = 2 * Math.PI * R, off = C * (1 - Math.min(Math.max(prog, 0), 100) / 100);
      return `<div class="prog">
          <div class="ring"${this._mi(this._ids.progress)}>
            <svg viewBox="0 0 120 120"><defs><linearGradient id="bp-g" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="rgb(${st.rgb})"/><stop offset="100%" stop-color="rgb(${st.rgb2})"/></linearGradient></defs>
              <circle class="bg" cx="60" cy="60" r="${R}" fill="none" stroke-width="9"/>
              <circle class="fg" cx="60" cy="60" r="${R}" fill="none" stroke="url(#bp-g)" stroke-width="9" stroke-linecap="round"
                      stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}" ${prog <= 0 ? 'stroke-opacity="0"' : ""}/></svg>
            <div class="ct"><div class="pc">${Math.round(prog)}<small>%</small></div>
              <div class="ly">${st.active && lay !== null && tot ? `LAYER ${lay}/${tot}` : "&nbsp;"}</div></div>
          </div>
          <div class="stats">
            ${this._stat("mdi:timer-sand", "Rimanente", st.active ? dur(rem) : "—", this._ids.remaining)}
            ${this._stat("mdi:flag-checkered", "Fine", eta, this._ids.remaining)}
            ${this._stat("mdi:clock-outline", "Trascorso", st.active ? dur(ela) : "—", this._ids.elapsed)}
            ${this._stat("mdi:printer-3d-nozzle", "Filamento", fil !== null && st.active ? `${Math.round(fil)} g` : "—", this._ids.filament)}
          </div></div>`;
    }

    _temps() {
      if (!this._ids.nozzle && !this._ids.bed) return "";
      const t = (icon, label, curKey, tgtKey, max) => {
        const cur = this._n(curKey), tgt = this._n(tgtKey);
        const pct = cur === null ? 0 : Math.min(100, (cur / max) * 100);
        const heating = tgt && cur !== null && cur < tgt - 3;
        return `<div class="tile${heating ? " heat" : ""}"${this._mi(this._ids[tgtKey] || this._ids[curKey])}>
            <div class="trow"><div class="lbl"><ha-icon icon="${icon}"></ha-icon>${label}</div>
            <div class="tv">${cur === null ? "—" : Math.round(cur)}°<small> / ${tgt ? Math.round(tgt) + "°" : "—"}</small></div></div>
            <div class="bar tbar"><div style="width:${pct}%"></div></div></div>`;
      };
      const fan = this._n("fan");
      const speed = this._s("speed");
      const fw = this._s("firmware");
      const chips = [
        this._ids.fan ? `<span class="chip${fan ? " on spin" : ""}"${this._mi(this._ids.fan)}><ha-icon icon="mdi:fan"></ha-icon>Ventola ${fan ?? "—"}%</span>` : "",
        this._ids.speed ? `<span class="chip"${this._mi(this._ids.speed)}><ha-icon icon="mdi:speedometer"></ha-icon>${esc(SPEED_IT[speed] || (bad(speed) ? "—" : speed))}</span>` : "",
        this._ids.firmware && !bad(fw) ? `<span class="chip"${this._mi(this._ids.firmware)}><ha-icon icon="mdi:chip"></ha-icon>${esc(fw)}</span>` : "",
      ].join("");
      return `<div class="temps">${t("mdi:printer-3d-nozzle-heat", "Ugello", "nozzle", "nozzle_target", 300)}${t("mdi:radiator", "Piatto", "bed", "bed_target", 110)}</div>
        ${chips ? `<div class="meta">${chips}</div>` : ""}`;
    }

    _spools(st) {
      const slots = this._ids.slots || [];
      if (!slots.length) return "";
      const loaded = this._s("loaded_slot");
      const html = slots.map((id, i) => {
        const s = this._hass.states[id];
        const n = i + 1;
        const mat = s?.state, col = s?.attributes?.color || "#777", rem = s?.attributes?.remaining;
        const empty = bad(mat);
        const on = !empty && !bad(loaded) && String(loaded) === String(n);
        return `<div class="tile spool${on ? " on" : ""}${empty ? " empty" : ""}"${this._mi(id)} style="--col:${esc(col)}">
            <div class="reel"></div><div class="m">${empty ? "Vuoto" : esc(mat)}</div>
            <div class="s">${on ? "IN USO" : `SLOT ${n}`}${isNum(rem) && !empty ? ` · ${rem}%` : ""}</div></div>`;
      }).join("");
      return `<div class="sec">Unità multicolore</div><div class="spools" style="--n:${Math.min(slots.length, 4)}">${html}</div>`;
    }

    _energy() {
      const ids = this._ids;
      if (!ids.power && !ids.plug && !ids.energy_today) return "";
      const plug = this._s("plug");
      const W = this._n("power");
      const amp = this._n("current"), volt = this._n("voltage");
      const max = Number(this._config.power_max) || 1300;
      const wPct = W === null ? 0 : Math.min(100, Math.sqrt(Math.max(W, 0) / max) * 100);
      const wCol = this._wColor(W);
      const wLabel = plug === "off" ? "Presa spenta" : W === null ? "Non disponibile" : W > 600 ? "Riscaldamento" : W > 30 ? "In lavoro" : "Standby";
      const pwr = ids.power || ids.plug ? `<div class="tile"${this._mi(ids.power || ids.plug)} style="--w:${wCol}">
          <div class="pwr"><div class="pic"><ha-icon icon="${plug === "off" ? "mdi:power-plug-off" : "mdi:lightning-bolt"}"></ha-icon></div>
            <div class="pmid"><div class="pv"><b>${W === null ? "—" : Math.round(W)}<small> W</small></b><span>${wLabel}</span></div>
              <div class="bar pbar"><div style="width:${wPct}%"></div></div></div>
            ${ids.current || ids.voltage ? `<div class="pside"><div>${amp === null ? "—" : amp.toFixed(2)} A</div><div>${volt === null ? "—" : Math.round(volt)} V</div></div>` : ""}
          </div>${this._chart(wCol)}</div>` : "";
      let en = "";
      if (ids.energy_today || ids.energy_month) {
        // stato in Wh, kWh o MWh: tutto in Wh
        const wh = (key, v) => {
          const st = this._st(key);
          if (!st || !isNum(v)) return null;
          const u = String(st.attributes?.unit_of_measurement || "Wh");
          return Number(v) * (u === "kWh" ? 1e3 : u === "MWh" ? 1e6 : 1);
        };
        const today = this._st("energy_today");
        en = `<div class="energy">
            ${this._stat("mdi:calendar-today", "Oggi", kwh(wh("energy_today", today?.state)), ids.energy_today)}
            ${this._stat("mdi:calendar-arrow-left", "Ieri", kwh(wh("energy_today", today?.attributes?.last_period)), ids.energy_today)}
            ${this._stat("mdi:calendar-month", "Mese", kwh(wh("energy_month", this._s("energy_month"))), ids.energy_month)}</div>`;
      }
      return `<div class="sec">Consumo</div>${pwr}${en}`;
    }

    // ------------------------------------------------------------------ grafico della potenza (storico di HA, senza librerie)

    _loadHistory() {
      const hours = Number(this._config.chart_hours) || 0;
      const id = this._ids.power;
      if (!hours || !id || !this._hass.connection || this._histBusy) return;
      if (this._hist && this._hist.id === id && Date.now() - this._hist.at < HISTORY_REFRESH) return;
      this._histBusy = true;
      const start = new Date(Date.now() - hours * 3600e3).toISOString();
      this._hass.connection.sendMessagePromise({ type: "history/history_during_period", start_time: start, entity_ids: [id],
        minimal_response: true, no_attributes: true, significant_changes_only: false })
        .then((res) => {
          const rows = res?.[id] || [];
          const pts = rows.map((r) => [((r.lu ?? r.lc) || 0) * 1000, Number(r.s)]).filter((p) => p[0] && !isNaN(p[1]));
          this._hist = { id, at: Date.now(), pts };
        })
        .catch(() => { this._hist = { id, at: Date.now(), pts: [] }; })
        .finally(() => { this._histBusy = false; if (this._visible()) { this._sig = ""; this._update(); } });
    }

    _chart(col) {
      const hours = Number(this._config.chart_hours) || 0;
      if (!hours || !this._ids.power) return "";
      const pts = [...(this._hist?.pts || [])];
      const now = Date.now(), t0 = now - hours * 3600e3;
      const cur = this._n("power");
      if (cur !== null) pts.push([now, cur]);
      if (pts.length < 2) return '<div class="chart"></div>';
      // media per intervalli di 2 minuti (a gradini: il valore resta finché non cambia)
      const step = 120000, n = Math.ceil((now - t0) / step);
      const vals = [];
      let j = 0, last = null;
      for (let i = 0; i < n; i++) {
        const a = t0 + i * step, b = a + step;
        let sum = 0, cnt = 0;
        while (j < pts.length && pts[j][0] < b) { if (pts[j][0] >= a) { sum += pts[j][1]; cnt++; } last = pts[j][1]; j++; }
        vals.push(cnt ? sum / cnt : last);
      }
      const max = Math.max(10, ...vals.filter((v) => v !== null));
      const W = 300, H = 64;
      const xy = vals.map((v, i) => (v === null ? null : [(i / (n - 1)) * W, H - 3 - (v / max) * (H - 10)]));
      const line = xy.filter(Boolean).map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
      const firstX = xy.find(Boolean)?.[0] ?? 0;
      const area = `${line}L${W},${H}L${firstX.toFixed(1)},${H}Z`;
      return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id="bp-a" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${col}" stop-opacity=".4"/><stop offset="100%" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
          <path d="${area}" fill="url(#bp-a)"/><path d="${line}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
        </svg><span class="cl">${hours} h · max ${Math.round(max)} W</span></div>`;
    }

    // ------------------------------------------------------------------ comandi

    _actions(st) {
      const ids = this._ids, out = [];
      const btn = (key, rgb, icon, name, cls = "") => {
        const armed = this._armed?.key === key;
        return `<div class="act${cls}${armed ? " armed" : ""}" style="--a:${rgb}" data-act="${key}" role="button" tabindex="0" title="${esc(name)}">
            <div class="ic"><ha-icon icon="${armed ? "mdi:help" : icon}"></ha-icon></div><div class="n">${armed ? "Confermi?" : esc(name)}</div></div>`;
      };
      if (ids.camera) out.push(btn("camera", "167,139,250", "mdi:cctv", "Camera"));
      if (st.active) {
        const paused = st.key === "paused";
        if (paused ? ids.resume : ids.pause) out.push(btn("pause", paused ? "16,185,129" : "245,158,11", paused ? "mdi:play" : "mdi:pause", paused ? "Riprendi" : "Pausa"));
        if (ids.stop) out.push(btn("stop", "239,68,68", "mdi:stop", "Stop"));
      } else if (ids.plug) {
        const on = this._s("plug") === "on";
        out.push(btn("plug", on ? "74,222,128" : "100,116,139", on ? "mdi:power" : "mdi:power-off", on ? "Presa on" : "Presa off", on ? " on" : ""));
      }
      return out.length ? `<div class="acts">${out.join("")}</div>` : "";
    }

    _disarm() {
      clearTimeout(this._armed?.timer);
      this._armed = null;
    }

    _action(key, el) {
      if (key === "camera") return this._moreInfo(this._ids.camera);
      if (this._armed?.key !== key) {
        this._disarm();
        this._armed = { key, timer: setTimeout(() => { this._armed = null; this._sig = ""; this._update(); }, ARM_MS) };
        this._sig = "";
        return this._update();
      }
      this._disarm();
      const st = this._status();
      let call;
      if (key === "pause") call = ["button", "press", st.key === "paused" ? this._ids.resume : this._ids.pause];
      else if (key === "stop") call = ["button", "press", this._ids.stop];
      else if (key === "plug") call = ["switch", this._s("plug") === "on" ? "turn_off" : "turn_on", this._ids.plug];
      if (call?.[2]) {
        Promise.resolve(this._hass.callService(call[0], call[1], { entity_id: call[2] })).catch((err) =>
          this.dispatchEvent(new CustomEvent("hass-notification", { detail: { message: err?.message || "Comando non riuscito" }, bubbles: true, composed: true })));
      }
      this._sig = "";
      this._update();
      const again = this.shadowRoot.querySelector(`[data-act="${key}"]`);
      if (again) { again.classList.add("sent"); setTimeout(() => again.classList.remove("sent"), 700); }
    }

    _moreInfo(id) {
      if (id) this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: id }, bubbles: true, composed: true }));
    }
  }

  customElements.define(TAG, BagaPrinterCard);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: TAG, name: "Baga Printer Card", description: "Stampante 3D Anycubic: intestazione compatta con lo stato, si apre con avanzamento, temperature, bobine, consumo e comandi.", preview: false, documentationURL: "https://github.com/ilbagatta/baga-printer-card" });
  console.info(`%c BAGA-PRINTER-CARD %c ${VERSION} `, "color:#fff;background:#7c5cff;font-weight:600", "color:#7c5cff;background:transparent");
})();
