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
 *   energy: sensor.…_energy        # facoltativo: energia totale della presa (predefinita: quella del dashboard Energia)
 *   energy_price: 0.23             # facoltativo: €/kWh (predefinito: prezzo della rete nel dashboard Energia)
 *   energy_price_entity: sensor.…  # facoltativo: prezzo da un'entità (€/kWh)
 *   filament_price: 20             # €/kg del filamento
 *   filament_price_entity: input_number.…   # facoltativo: prezzo da un'entità (€/kg)
 *   filament_prices: { PLA: 18, PETG: 20, TPU: 30 }   # facoltativo: €/kg per materiale (dal nome del file)
 *   history_days: 30               # storico delle stampe (0 = niente storico)
 *   history_max: 10                # stampe per sottopagina nella pagina «Storico»
 *   names_list: todo.nomi_stampe   # lista Da fare dove salvare i nomi dati alle stampe (predefinita se esiste)
 *   spoolman: true                 # predefinito true: grammi rimanenti delle bobine dall'integrazione Spoolman
 *   spoolman_url: http://spoolman.local:7912   # facoltativo: link a Spoolman accanto alle bobine
 *   spoolman_location: "Kobra X S{n}"   # facoltativo: posizione Spoolman dello slot n (predefinito: finisce con S<n>)
 *   entities:                      # facoltativo: forza singole entità (chiavi in KEYS) e le bobine
 *     status: sensor.…
 *     slots: [sensor.…_slot_1, …]
 *     spoolman: [sensor.spoolman_spool_3, …]   # bobina Spoolman di ogni slot, nell'ordine degli slot
 */
(() => {
  const TAG = "baga-printer-card";
  const VERSION = "0.5.0";
  if (customElements.get(TAG)) return;

  const PLATFORM = "anycubic";
  const SPOOLMAN = "spoolman"; // integrazione Spoolman: un sensore per bobina (stato = grammi rimanenti, attributo location)
  const NAMES_LIST = "todo.nomi_stampe"; // lista Da fare dei nomi dati alle stampe (summary = nome, description = start=<ms>)
  const NAME_TOL = 90e3; // stessa stampa se l'inizio differisce meno di 90 s
  const SPOOL_LOW = 10; // % rimanente sotto cui la bobina è segnata in rosso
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
  const JOBS_REFRESH = 600000; // storico delle stampe: ricalcolo ogni 10 min (e alla fine di una stampa)
  const GAP_OFF = 1800000; // stato non disponibile per più di 30 min: stampante spenta, la stampa è finita lì
  const ST_IDLE = /^(idle|free|ready|standby)$/;
  const ST_NONE = /^(unknown|unavailable|none|offline|)$/;
  const MATERIAL = /_(PLA|PETG|ABS|ASA|TPU|PA|PC)[^_]*_([\d.]+)_/i;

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
  const toMs = (v) => (typeof v === "number" ? (v < 1e11 ? v * 1000 : v) : Date.parse(v));
  const fileTitle = (f) => String(f || "").replace(/\.(gcode|3mf)$/i, "").replace(/_(PLA|PETG|ABS|ASA|TPU|PA|PC).*$/i, "")
    .replace(/\(\d+\)/g, "").replace(/[_-]+/g, " ").trim();
  const money = (v, cur) => {
    if (v === null || v === undefined || isNaN(v)) return "—";
    try { return new Intl.NumberFormat("it-IT", { style: "currency", currency: cur || "EUR" }).format(v); }
    catch (e) { return `${v.toFixed(2).replace(".", ",")} ${cur || "€"}`; }
  };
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
    .sec.lnk { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .sec.lnk a { display: inline-flex; align-items: center; gap: 3px; color: var(--primary-color); text-decoration: none; --mdc-icon-size: 13px; }
    .sec.lnk a:hover, .sec.lnk a:focus-visible { text-decoration: underline; outline: none; }

    /* lavoro in corso */
    .job { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .thumb { width: 52px; height: 52px; flex: none; border-radius: 14px; overflow: hidden; display: grid; place-items: center;
             background: rgba(128,128,128,.10); color: rgb(var(--c2)); --mdc-icon-size: 28px; }
    .thumb img { width: 100%; height: 100%; object-fit: contain; }
    .jtxt { flex: 1; min-width: 0; }
    .jt { font-size: 15px; font-weight: 600; }
    .jt, .jn { display: flex; align-items: center; gap: 4px; min-width: 0; }
    .nm { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .renb { flex: none; display: inline-flex; padding: 2px; border-radius: 6px; cursor: pointer; opacity: .55; --mdc-icon-size: 15px; color: var(--secondary-text-color); }
    .renb:hover, .renb:focus-visible { opacity: 1; outline: none; background: rgba(128,128,128,.15); }
    .renf { display: flex; align-items: center; gap: 4px; min-width: 0; flex: 1; }
    .renf input { flex: 1; min-width: 0; font: inherit; font-size: 14px; font-weight: 600; color: var(--primary-text-color);
                  background: rgba(128,128,128,.12); border: 1px solid var(--primary-color); border-radius: 8px; padding: 4px 8px; outline: none; }
    .renf .renb { opacity: 1; --mdc-icon-size: 18px; padding: 4px; }
    .renf .renb.ok { color: var(--primary-color); }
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
    .reel.mc { background: radial-gradient(circle, var(--card-background-color, #1c1c1c) 0 22%, rgba(0,0,0,.25) 23% 27%, transparent 28%), var(--mc); }
    .spool.empty .reel { opacity: .3; --col: rgba(128,128,128,.6); }
    .spool .lvl { width: 70%; height: 3px; border-radius: 2px; background: rgba(128,128,128,.22); overflow: hidden; }
    .spool .lvl i { display: block; height: 100%; border-radius: 2px; background: var(--secondary-text-color); }
    .spool.low .lvl i { background: #ef4444; }
    .spool.low .s { color: #ef4444; }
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
    .sub { font-size: 11.5px; color: var(--secondary-text-color); margin-top: 1px; white-space: nowrap; overflow: hidden;
           text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
    .tile.tot { border-color: rgba(var(--c),.35); background-color: rgba(var(--c),.08); }

    /* storico delle stampe */
    /* pagine: Stampa / Storico */
    .tabs { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 4px; padding: 3px; border-radius: 12px;
            background: rgba(128,128,128,.10); }
    .tab { display: flex; align-items: center; justify-content: center; gap: 6px; padding: 6px 8px; border-radius: 9px; cursor: pointer;
           font-size: 12.5px; font-weight: 600; color: var(--secondary-text-color); user-select: none; -webkit-tap-highlight-color: transparent;
           transition: background-color .2s ease, color .2s ease; }
    .tab ha-icon { --mdc-icon-size: 16px; display: inline-flex; }
    .tab:hover { color: var(--primary-text-color); }
    .tab.on { background: var(--card-background-color, #1c1c1c); color: var(--primary-text-color); box-shadow: 0 1px 4px rgba(0,0,0,.18); }
    .tab.on ha-icon { color: rgb(var(--c)); }
    .tab:focus-visible, .pg:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 1px; }
    .pager { display: flex; align-items: center; gap: 8px; }
    .pg { width: 34px; height: 30px; flex: none; border-radius: 10px; display: grid; place-items: center; cursor: pointer;
          background: rgba(128,128,128,.10); --mdc-icon-size: 20px; user-select: none; -webkit-tap-highlight-color: transparent; }
    .pg:hover { background: rgba(128,128,128,.18); }
    .pg.dis { opacity: .3; pointer-events: none; }
    .pinfo { flex: 1; text-align: center; font-size: 12px; color: var(--secondary-text-color); font-variant-numeric: tabular-nums; }
    .dots { display: flex; justify-content: center; gap: 5px; margin-top: 4px; }
    .dots i { width: 6px; height: 6px; border-radius: 50%; background: rgba(128,128,128,.35); }
    .dots i.on { background: rgb(var(--c)); }
    .hsum { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
    .jobs { display: flex; flex-direction: column; gap: 6px; }
    .jrow { display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 10px; row-gap: 3px; align-items: center; }
    .jn { font-size: 13.5px; font-weight: 600; }
    .jm, .jd { font-size: 11.5px; color: var(--secondary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
               font-variant-numeric: tabular-nums; }
    .jd { grid-column: 1 / -1; display: flex; gap: 12px; }
    .jd span { display: inline-flex; align-items: center; gap: 3px; }
    .jd ha-icon { --mdc-icon-size: 13px; display: inline-flex; }
    .jc { grid-row: 1 / 3; grid-column: 2; font-size: 15px; font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; }
    .out { font-weight: 600; }
    .out.ok { color: #10b981; } .out.ko { color: #ef4444; } .out.run { color: rgb(124,92,255); }
    .hnote { font-size: 11px; color: var(--secondary-text-color); }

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
      this._jobs = null; // { at, list, from }: stampe ricostruite dallo storico
      this._prefs = undefined; // preferenze del dashboard Energia (undefined = da leggere)
      this._tab = "main"; // pagina: main (stampa) o hist (storico)
      this._hpage = 0; // sottopagina dello storico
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
          { type: "expandable", name: "", title: "Costi e storico", flatten: true, schema: [
            { name: "energy", selector: { entity: { domain: "sensor", device_class: "energy" } } },
            { type: "grid", name: "", flatten: true, schema: [
              { name: "energy_price", selector: { number: { min: 0, max: 5, step: 0.001, mode: "box", unit_of_measurement: "€/kWh" } } },
              { name: "energy_price_entity", selector: { entity: { domain: ["sensor", "input_number", "number"] } } },
              { name: "filament_price", selector: { number: { min: 0, max: 500, step: 0.5, mode: "box", unit_of_measurement: "€/kg" } } },
              { name: "filament_price_entity", selector: { entity: { domain: ["sensor", "input_number", "number"] } } },
              { name: "history_days", selector: { number: { min: 0, max: 150, step: 1, mode: "box", unit_of_measurement: "giorni" } } },
              { name: "history_max", selector: { number: { min: 1, max: 50, step: 1, mode: "box" } } },
            ] },
            { name: "names_list", selector: { entity: { domain: "todo" } } },
            { name: "filament_prices", selector: { object: {} } },
          ] },
          { type: "expandable", name: "", title: "Bobine (Spoolman)", flatten: true, schema: [
            { name: "spoolman", selector: { boolean: {} } },
            { name: "spoolman_url", selector: { text: { type: "url" } } },
            { name: "spoolman_location", selector: { text: {} } },
          ] },
        ],
        computeLabel: (s) => ({
          title: "Titolo", icon: "Icona", device_id: "Stampante", compact: "Compatta (si apre al tocco)", plug: "Presa",
          power: "Potenza", current: "Corrente", voltage: "Tensione", energy_today: "Energia oggi", energy_month: "Energia mese",
          power_max: "Scala potenza", chart_hours: "Ore del grafico",
          energy: "Energia totale (predefinita: dashboard Energia)", energy_price: "Prezzo energia (predefinito: dashboard Energia)",
          energy_price_entity: "Prezzo energia da entità", filament_price: "Prezzo filamento", filament_price_entity: "Prezzo filamento da entità",
          filament_prices: "Prezzo per materiale (es. PLA: 18)", history_days: "Giorni di storico", history_max: "Stampe per sottopagina", names_list: "Lista Da fare dei nomi delle stampe (predefinita: todo.nomi_stampe)",
          spoolman: "Grammi rimanenti da Spoolman", spoolman_location: "Posizione Spoolman dello slot (es. Kobra X S{n})",
          spoolman_url: "Indirizzo di Spoolman (link accanto alle bobine)",
        }[s.name] || s.name),
      };
    }

    setConfig(config) {
      if (config?.entities != null && (typeof config.entities !== "object" || Array.isArray(config.entities))) throw new Error("'entities' deve essere un elenco chiave: entità");
      if (config?.filament_prices != null && (typeof config.filament_prices !== "object" || Array.isArray(config.filament_prices))) throw new Error("'filament_prices' deve essere un elenco materiale: €/kg");
      this._config = { compact: true, power_max: 1300, chart_hours: 3, history_days: 30, history_max: 10, ...(config || {}) };
      this._ids = null;
      this._sig = "";
      this._hist = null;
      this._jobs = null;
      this._build();
    }

    getCardSize() { return this._config?.compact && !this._open ? 1 : 9; }
    getGridOptions() { return { columns: 12, min_columns: 6, rows: "auto" }; }

    set hass(hass) {
      const first = !this._hass;
      this._hass = hass;
      if (!this._config) return;
      if (!this._ids || first || this._regSize !== Object.keys(hass.entities || {}).length) this._ids = this._resolve();
      const sig = this._watch().map((id) => { const s = hass.states[id]; return s ? `${s.state}${s.attributes.entity_picture || ""}${s.attributes.color || ""}${s.attributes.remaining ?? ""}${s.attributes.last_period ?? ""}${s.attributes.location ?? ""}${s.attributes.archived ?? ""}` : "-"; }).join("|");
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
      this._unsubNames();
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
      for (const k of ["plug", "power", "current", "voltage", "energy_today", "energy_month", "energy_price_entity", "filament_price_entity"]) if (c[k]) ids[k] = c[k];
      ids.names = c.names_list || (hass.states[NAMES_LIST] ? NAMES_LIST : null);
      if (this._prefs?.priceEntity) ids.energy_price_pref = this._prefs.priceEntity;
      // bobine Spoolman: i sensori principali (senza translation_key); quale slot si decide da «location» al disegno
      ids.spoolman = c.spoolman === false ? [] : Object.values(reg)
        .filter((e) => e.platform === SPOOLMAN && !e.translation_key && e.entity_id.startsWith("sensor.")).map((e) => e.entity_id);
      const over = c.entities || {};
      for (const [k, v] of Object.entries(over)) {
        if (!v) continue;
        if (k === "spoolman") ids.spoolman_slots = [].concat(v);
        else ids[k] = k === "slots" ? [].concat(v) : v;
      }
      return ids;
    }

    _watch() {
      const ids = this._ids || {};
      const lists = ["slots", "spoolman", "spoolman_slots"];
      return [...Object.entries(ids).filter(([k]) => !lists.includes(k)).map(([, v]) => v), ...lists.flatMap((k) => ids[k] || [])];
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
        if (e.target.closest?.(".renf input")) {
          if (e.key === "Enter") { e.preventDefault(); this._rename("ok"); }
          else if (e.key === "Escape") { e.preventDefault(); this._rename("no"); }
          return;
        }
        if (e.key !== "Enter" && e.key !== " ") return;
        if (e.target.closest?.("[data-mi], [data-act], [data-tab], [data-pg], [data-ren], .chead")) { e.preventDefault(); this._click(e); }
      });
      // storico: scorrimento a destra/sinistra sull'elenco cambia sottopagina
      this._el.body.addEventListener("touchstart", (e) => { this._sw = e.touches.length === 1 && e.target.closest?.(".jobs") ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
      this._el.body.addEventListener("touchend", (e) => {
        if (!this._sw) return;
        const t = e.changedTouches[0], dx = t.clientX - this._sw[0], dy = t.clientY - this._sw[1];
        this._sw = null;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) this._goPage(dx < 0 ? 1 : -1);
      }, { passive: true });
      this._applyOpen();
      if (this._hass) this._update();
    }

    _click(e) {
      if (e.target.closest(".renf input")) return;
      const ren = e.target.closest("[data-ren]");
      if (ren) { e.stopPropagation(); return this._rename(ren.dataset.ren); }
      const act = e.target.closest("[data-act]");
      if (act) return this._action(act.dataset.act, act);
      const tab = e.target.closest("[data-tab]");
      if (tab) { if (this._tab !== tab.dataset.tab) { this._edit = null; this._tab = tab.dataset.tab; this._hpage = 0; this._sig = ""; this._update(); } return; }
      const pg = e.target.closest("[data-pg]");
      if (pg) return this._goPage(Number(pg.dataset.pg));
      const mi = e.target.closest("[data-mi]");
      if (mi) { e.stopPropagation(); return this._moreInfo(mi.dataset.mi); }
      if (e.target.closest(".chead") && this._config.compact) this._toggle();
    }

    _goPage(d) {
      if (this._edit) return;
      const n = this._pages();
      const p = Math.min(Math.max(this._hpage + d, 0), n - 1);
      if (p === this._hpage) return;
      this._hpage = p;
      this._sig = "";
      this._update();
    }

    _pageSize() { return Math.max(1, Number(this._config.history_max) || 10); }
    _pages() { return Math.max(1, Math.ceil((this._jobs?.list?.length || 0) / this._pageSize())); }
    _hasHistory() { return !!(Number(this._config.history_days) && this._ids.status); }

    _toggle() {
      this._edit = null;
      this._open = !this._open;
      if (this._open) { this._tab = "main"; this._hpage = 0; } // si riapre sulla pagina della stampa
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
      // stampa appena finita: lo storico si ricalcola alla prossima apertura
      if (this._wasActive && !st.active && this._jobs) this._jobs.at = 0;
      this._wasActive = st.active;
      if (!this._visible()) return;
      this._loadHistory();
      this._loadPrefs();
      this._loadJobs();
      this._subNames();
      if (this._edit) return; // nome in modifica: il corpo non si ridisegna finché non si conferma o annulla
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
      if (!this._hasHistory()) this._tab = "main";
      const tabs = this._hasHistory() ? `<div class="tabs" role="tablist">${[["main", "mdi:printer-3d", "Stampa"], ["hist", "mdi:history", "Storico"]]
        .map(([k, i, n]) => `<div class="tab${this._tab === k ? " on" : ""}" data-tab="${k}" role="tab" tabindex="0" aria-selected="${this._tab === k}"><ha-icon icon="${i}"></ha-icon>${n}</div>`).join("")}</div>` : "";
      const page = this._tab === "hist" ? [this._history()]
        : [this._job(st), this._progress(st), this._cost(st), this._temps(), this._spools(st), this._energy(), this._actions(st)];
      return [tabs, ...page].filter(Boolean).join("");
    }

    _job(st) {
      let file = this._s("file") || "";
      if (bad(file)) file = "";
      const meta = file.match(MATERIAL);
      const last = this._jobs?.list?.[0], cj = last && file && last.file === file ? last : null; // stampa in corso o ultima
      const title = cj ? this._jobName(cj) : fileTitle(file);
      const pic = this._st("thumbnail")?.attributes?.entity_picture;
      const thumb = pic && file ? `<img src="${esc(pic)}" alt="">` : `<ha-icon icon="${st.i}"></ha-icon>`;
      const sub = title ? (meta ? `${meta[1].toUpperCase()} · ${meta[2]} mm` : esc(st.t)) : st.key === "idle" ? "Nessuna stampa in corso" : esc(st.t);
      const reason = this._s("pause_reason");
      const note = st.key === "paused" && !bad(reason) ? `<div class="warnbox"><ha-icon icon="mdi:alert"></ha-icon><span>${esc(reason)}</span></div>` : "";
      return `<div class="job"><div class="thumb"${this._mi(pic && file ? this._ids.thumbnail : null)}>${thumb}</div>
          <div class="jtxt"><div class="jt">${cj ? this._nameHtml(cj) : `<span class="nm">${title ? esc(title) : esc(this._el.title.textContent)}</span>`}</div><div class="js">${sub}</div></div></div>${note}`;
    }

    _stat(icon, label, val, id, sub, cls = "") {
      return `<div class="tile${cls}"${this._mi(id)}><div class="lbl"><ha-icon icon="${icon}"></ha-icon>${label}</div><div class="val">${val}</div>${sub !== undefined ? `<div class="sub">${sub}</div>` : ""}</div>`;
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

    // bobina Spoolman dello slot n: da entities.spoolman, o la bobina non archiviata la cui posizione è
    // spoolman_location (con {n}) oppure finisce con «S<n>» / «slot <n>» (a pari merito vince quella col nome della stampante)
    _spoolman(n) {
      const c = this._config, ids = this._ids, states = this._hass.states;
      if (c.spoolman === false) return null;
      if (ids.spoolman_slots) { const id = ids.spoolman_slots[n - 1]; return (id && states[id]) || null; }
      const want = c.spoolman_location ? String(c.spoolman_location).replace(/\{n\}/g, n).trim().toLowerCase() : null;
      const dev = String(this._device?.name_by_user || this._device?.name || "").trim().toLowerCase();
      let best = null, score = -1;
      for (const id of ids.spoolman || []) {
        const s = states[id], a = s?.attributes;
        if (!a || a.archived === true || !("location" in a) || !isNum(a.remaining_weight ?? s.state)) continue;
        const loc = String(a.location || "").trim().toLowerCase();
        if (!loc) continue;
        let sc;
        if (want) { if (loc !== want) continue; sc = 1; }
        else {
          const m = loc.match(/(?:^|[^a-z0-9])(?:s|slot\s*)(\d+)$/);
          if (!m || Number(m[1]) !== n) continue;
          sc = dev && loc.includes(dev) ? 1 : 0;
        }
        if (sc > score) { score = sc; best = s; }
      }
      return best;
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
        const sp = empty ? null : this._spoolman(n);
        let info = "", lvl = "", low = false, tip = "", mc = "";
        if (sp) {
          const a = sp.attributes, g = Number(a.remaining_weight ?? sp.state), tot = Number(a.initial_weight || a.filament_weight) || 0;
          const pct = tot > 0 ? Math.max(0, Math.min(100, (g / tot) * 100)) : null;
          low = pct !== null && pct < SPOOL_LOW;
          info = ` · ${Math.round(g)} g`;
          if (pct !== null) lvl = `<div class="lvl"><i style="width:${pct.toFixed(1)}%"></i></div>`;
          tip = `${[a.filament_vendor_name, a.filament_name].filter(Boolean).join(" ")} — ${Math.round(g)} g${tot ? ` di ${Math.round(tot)} g` : ""}`;
          const hexes = String(a.filament_multi_color_hexes || "").split(",").map((h) => h.trim()).filter((h) => /^[0-9a-f]{6}$/i.test(h));
          if (hexes.length > 1) {
            const step = 100 / hexes.length;
            mc = `;--mc:conic-gradient(${hexes.map((h, k) => `#${h} ${(k * step).toFixed(2)}% ${((k + 1) * step).toFixed(2)}%`).join(",")})`;
          }
        } else if (!empty && isNum(rem) && s?.attributes?.sku) info = ` · ${rem}%`; // senza RFID la stampante manda sempre 100
        return `<div class="tile spool${on ? " on" : ""}${empty ? " empty" : ""}${low ? " low" : ""}"${this._mi(sp ? sp.entity_id : id)} style="--col:${esc(col)}${mc}"${tip ? ` title="${esc(tip)}"` : ""}>
            <div class="reel${mc ? " mc" : ""}"></div><div class="m">${empty ? "Vuoto" : esc(mat)}</div>
            <div class="s">${on ? "IN USO" : `SLOT ${n}`}${info}</div>${lvl}</div>`;
      }).join("");
      const url = /^https?:\/\//i.test(String(this._config.spoolman_url || "").trim()) ? String(this._config.spoolman_url).trim().replace(/\/+$/, "") : "";
      const head = url ? `<div class="sec lnk"><span>Unità multicolore</span><a href="${esc(url)}/spool" target="_blank" rel="noopener noreferrer" title="Apri Spoolman">Spoolman<ha-icon icon="mdi:open-in-new"></ha-icon></a></div>`
        : `<div class="sec">Unità multicolore</div>`;
      return `${head}<div class="spools" style="--n:${Math.min(slots.length, 4)}">${html}</div>`;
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
        const ep = this._energyPrice();
        const cell = (icon, label, v, id) => this._stat(icon, label, kwh(v), id, ep === null ? undefined : money(v === null ? null : (v / 1000) * ep, this._cur()));
        en = `<div class="energy">
            ${cell("mdi:calendar-today", "Oggi", wh("energy_today", today?.state), ids.energy_today)}
            ${cell("mdi:calendar-arrow-left", "Ieri", wh("energy_today", today?.attributes?.last_period), ids.energy_today)}
            ${cell("mdi:calendar-month", "Mese", wh("energy_month", this._s("energy_month")), ids.energy_month)}</div>`;
      }
      return `<div class="sec">Consumo</div>${pwr}${en}`;
    }

    // ------------------------------------------------------------------ costi

    _cur() { return this._hass.config?.currency || "EUR"; }

    // prezzo da un'entità, riportato all'unità voluta (kWh o kg) se l'unità è per Wh, MWh o g
    _priceOf(id, per) {
      const s = id && this._hass.states[id];
      if (!s || !isNum(s.state)) return null;
      const v = Number(s.state), u = String(s.attributes?.unit_of_measurement || "").replace(/\s/g, "");
      if (per === "kWh") return /\/Wh$/i.test(u) ? v * 1e3 : /\/MWh$/i.test(u) ? v / 1e3 : v;
      return /\/g$/i.test(u) ? v * 1e3 : v;
    }

    _energyPrice() {
      const c = this._config;
      if (c.energy_price_entity) return this._priceOf(c.energy_price_entity, "kWh");
      if (isNum(c.energy_price)) return Number(c.energy_price);
      if (this._prefs?.priceEntity) return this._priceOf(this._prefs.priceEntity, "kWh");
      return isNum(this._prefs?.price) ? Number(this._prefs.price) : null;
    }

    _filPrice(mat) {
      const c = this._config, map = c.filament_prices || {};
      if (mat) {
        const k = Object.keys(map).find((m) => m.toUpperCase() === String(mat).toUpperCase());
        if (k && isNum(map[k])) return Number(map[k]);
      }
      if (c.filament_price_entity) return this._priceOf(c.filament_price_entity, "kg");
      return isNum(c.filament_price) ? Number(c.filament_price) : null;
    }

    _energyId() { return this._config.energy || this._prefs?.energy || null; }

    // costo di una stampa: { fil, en, tot } in valuta (null se manca il dato o il prezzo)
    _costOf(grams, wh, file) {
      const mat = (String(file || "").match(MATERIAL) || [])[1];
      const fp = this._filPrice(mat), ep = this._energyPrice();
      const fil = grams !== null && grams !== undefined && fp !== null ? (grams / 1000) * fp : null;
      const en = wh !== null && wh !== undefined && ep !== null ? (wh / 1000) * ep : null;
      return { fil, en, tot: fil === null && en === null ? null : (fil || 0) + (en || 0), mat };
    }

    _cost(st) {
      if (!st.active) return "";
      const grams = this._n("filament");
      const job = this._jobs?.list?.find((j) => !j.end);
      const wh = job ? job.wh : null;
      const file = this._s("file");
      if (this._filPrice((String(file || "").match(MATERIAL) || [])[1]) === null && this._energyPrice() === null) return "";
      const c = this._costOf(grams, wh, file), cur = this._cur();
      return `<div class="sec">Costo della stampa</div><div class="energy">
          ${this._stat("mdi:printer-3d-nozzle", "Filamento", money(c.fil, cur), this._ids.filament, grams === null ? "—" : `${Math.round(grams)} g`)}
          ${this._stat("mdi:lightning-bolt", "Energia", money(c.en, cur), this._energyId(), wh === null ? "—" : `≈ ${kwh(wh)}`)}
          ${this._stat("mdi:cash", "Totale", money(c.tot, cur), null, "finora", " tot")}</div>`;
    }

    // preferenze del dashboard Energia: prezzo della rete e sensore di energia legato alla presa
    _loadPrefs() {
      const conn = this._hass.connection;
      if (this._prefs !== undefined || this._prefsBusy || !conn) return;
      this._prefsBusy = true;
      conn.sendMessagePromise({ type: "energy/get_prefs" })
        .then((p) => {
          let price = null, priceEntity = null;
          for (const g of (p?.energy_sources || []).filter((x) => x.type === "grid")) {
            for (const f of g.flow_from || [g]) {
              if (!priceEntity && f.entity_energy_price) priceEntity = f.entity_energy_price;
              if (price === null && isNum(f.number_energy_price)) price = Number(f.number_energy_price);
            }
          }
          const reg = this._hass.entities || {}, list = p?.device_consumption || [];
          const near = this._ids.power || this._ids.plug, dev = near && reg[near]?.device_id;
          const hit = list.find((d) => near && d.stat_rate === near) || list.find((d) => dev && reg[d.stat_consumption]?.device_id === dev);
          this._prefs = { price, priceEntity, energy: hit?.stat_consumption || null };
          if (priceEntity) this._ids.energy_price_pref = priceEntity; // osservata: il prezzo cambia il disegno
        })
        .catch(() => { this._prefs = {}; })
        .finally(() => { this._prefsBusy = false; if (this._visible()) { this._sig = ""; this._update(); } });
    }

    // ------------------------------------------------------------------ storico delle stampe (dal recorder di HA)

    _loadJobs() {
      const days = Number(this._config.history_days) || 0;
      if (!days || !this._ids.status || !this._hass.connection || this._jobsBusy || this._prefs === undefined) return;
      if (this._jobs && Date.now() - this._jobs.at < JOBS_REFRESH) return;
      this._jobsBusy = true;
      this._fetchJobs(days)
        .then((list) => { this._jobs = { at: Date.now(), list }; })
        .catch(() => { this._jobs = { at: Date.now(), list: this._jobs?.list || [], err: true }; })
        .finally(() => { this._jobsBusy = false; if (this._visible()) { this._sig = ""; this._update(); } });
    }

    async _fetchJobs(days) {
      const ids = this._ids, conn = this._hass.connection, now = Date.now(), from = now - days * 864e5;
      const iso = (t) => new Date(t).toISOString();
      const hist = (ents, a, b) => conn.sendMessagePromise({ type: "history/history_during_period", start_time: iso(a), end_time: iso(b),
        entity_ids: ents, minimal_response: true, no_attributes: true, significant_changes_only: false });
      const res = await hist([ids.status, ids.file, ids.progress].filter(Boolean), from, now);
      const rows = (id) => (res?.[id] || []).map((r) => [toMs(r.lu ?? r.lc), String(r.s ?? "")]).filter((p) => p[0]).sort((a, b) => a[0] - b[0]);

      // una stampa va dalla prima fase attiva (riscaldamento, livellamento, stampa, …) al ritorno su idle;
      // unknown/unavailable non contano, salvo che durino più di 30 min (stampante spenta)
      const jobs = [];
      let cur = null, none = null;
      const close = (t) => { cur.end = t; jobs.push(cur); cur = null; };
      for (const [t, raw] of rows(ids.status)) {
        const s = raw.toLowerCase();
        if (ST_NONE.test(s)) { if (cur && none === null) none = t; continue; }
        if (ST_IDLE.test(s)) { if (cur) close(none !== null && t - none > GAP_OFF ? none : t); none = null; continue; }
        if (cur && none !== null && t - none > GAP_OFF) close(none);
        none = null;
        if (!cur) cur = { start: t, end: null, printed: false, stopped: false };
        if (s === "printing" || s.includes("pause")) cur.printed = true;
        if (/stop|cancel/.test(s)) cur.stopped = true;
      }
      if (cur) { if (none !== null && now - none > GAP_OFF) close(none); else jobs.push(cur); }

      const files = rows(ids.file), progs = rows(ids.progress);
      const list = jobs.filter((j) => j.printed);
      for (const j of list) {
        const e = j.end ?? now;
        const f = files.filter(([t, v]) => t >= j.start - 60e3 && t <= e + 180e3 && !bad(v) && v.trim());
        j.file = f.length ? f[f.length - 1][1] : "";
        const p = progs.filter(([t, v]) => t >= j.start && t <= e + 60e3 && isNum(v)).map(([, v]) => Number(v));
        j.prog = p.length ? Math.max(...p) : null;
        j.outcome = !j.end ? "run" : j.stopped ? "ko" : j.prog !== null && j.prog >= 99 ? "ok" : "ko";
      }

      // filamento: il sensore sale durante la stampa e torna a 0 alla fine; vale il massimo vicino alla fine
      if (ids.filament) {
        const key = `${TAG}:fil:${ids.filament}`;
        let cache = {};
        try { cache = JSON.parse(localStorage.getItem(key) || "{}") || {}; } catch (e) { cache = {}; }
        for (const j of list) {
          if (!j.end) { j.grams = this._n("filament"); continue; }
          if (isNum(cache[j.start])) { j.grams = Number(cache[j.start]); continue; }
          // dall'inizio della stampa al più tardi: prima il sensore ha ancora il valore della stampa precedente
          const r = await hist([ids.filament], Math.max(j.start, j.end - 20 * 60e3), j.end + 3 * 60e3).catch(() => null);
          // il sensore cresce a piccoli passi; la stampante manda a volte per pochi secondi un valore enorme (picco): scartato
          let prev = null, best = null;
          for (const v of (r?.[ids.filament] || []).map((x) => x.s).filter(isNum).map(Number)) {
            if (prev !== null && v - prev > Math.max(20, prev * 0.5)) continue;
            prev = v;
            best = best === null ? v : Math.max(best, v);
          }
          j.grams = best;
          if (j.grams !== null && now - j.end > 5 * 60e3) cache[j.start] = j.grams;
        }
        const keep = {};
        for (const j of list) if (isNum(cache[j.start])) keep[j.start] = cache[j.start];
        try { localStorage.setItem(key, JSON.stringify(keep)); } catch (e) { /* niente cache */ }
      }

      // energia: statistiche a 5 minuti del sensore di energia della presa (variazione per intervallo)
      const eid = this._energyId();
      if (eid && list.length) {
        const t0 = Math.min(...list.map((j) => j.start)) - 5 * 60e3;
        const st = await conn.sendMessagePromise({ type: "recorder/statistics_during_period", start_time: iso(t0), end_time: iso(now),
          statistic_ids: [eid], period: "5minute", types: ["change"], units: { energy: "Wh" } }).catch(() => null);
        const b = (st?.[eid] || []).map((x) => [toMs(x.start), Number(x.change)]).filter((x) => x[0] && !isNaN(x[1]));
        for (const j of list) {
          const e = j.end ?? now, sel = b.filter(([t]) => t + 300e3 > j.start && t < e);
          j.wh = sel.length ? sel.reduce((a, [, v]) => a + v, 0) : null;
        }
      }
      list.forEach((j) => { if (j.grams === undefined) j.grams = null; if (j.wh === undefined) j.wh = null; });
      // partenze annullate subito (meno di 5 min e niente filamento): non sono stampe
      return list.filter((j) => !(j.outcome === "ko" && j.end - j.start < 5 * 60e3 && (j.grams ?? 0) < 0.5)).reverse(); // dalla più recente
    }

    // ------------------------------------------------------------------ nomi delle stampe (lista Da fare condivisa)

    _subNames() {
      const id = this._ids.names, conn = this._hass.connection;
      if (this._namesFor === id) return;
      this._unsubNames();
      this._namesFor = id;
      this._names = [];
      if (!id || !conn?.subscribeMessage) return;
      const msg = { type: "todo/item/subscribe", entity_id: id };
      this._namesUnsub = conn.subscribeMessage((ev) => {
        this._names = (ev?.items || []).map((it) => {
          const m = String(it.description || "").match(/start=(\d+)/);
          return m && String(it.summary || "").trim() ? { uid: it.uid, start: Number(m[1]), name: String(it.summary).trim() } : null;
        }).filter(Boolean);
        if (this._visible() && !this._edit) { this._sig = ""; this._update(); }
      }, msg).catch(() => { this._namesUnsub = null; });
    }

    _unsubNames() {
      const u = this._namesUnsub;
      this._namesUnsub = null;
      this._namesFor = undefined;
      if (u) Promise.resolve(u).then((f) => typeof f === "function" && f()).catch(() => {});
    }

    _nameItem(j) { return (this._names || []).find((n) => Math.abs(n.start - j.start) < NAME_TOL); }
    _jobName(j) { return this._nameItem(j)?.name || fileTitle(j.file) || "Senza nome"; }

    _nameHtml(j) {
      const k = String(Math.round(j.start));
      if (this._edit?.k === k) {
        return `<span class="renf"><input type="text" maxlength="120" value="${esc(this._edit.v)}" aria-label="Nome della stampa">
          <span class="renb ok" data-ren="ok" role="button" tabindex="0" title="Salva"><ha-icon icon="mdi:check"></ha-icon></span>
          <span class="renb" data-ren="no" role="button" tabindex="0" title="Annulla"><ha-icon icon="mdi:close"></ha-icon></span></span>`;
      }
      const pen = this._ids.names && this._hass.states[this._ids.names]
        ? `<span class="renb" data-ren="${k}" role="button" tabindex="0" title="Rinomina"><ha-icon icon="mdi:pencil"></ha-icon></span>` : "";
      return `<span class="nm">${esc(this._jobName(j))}</span>${pen}`;
    }

    // data-ren: <inizio> apre la modifica, «ok» salva, «no» annulla; nome vuoto = torna al nome del file
    async _rename(what) {
      if (what === "no") { this._edit = null; this._sig = ""; return this._update(); }
      if (what !== "ok") {
        const j = this._jobs?.list?.find((x) => String(Math.round(x.start)) === what);
        if (!j) return;
        this._edit = { k: what, v: this._jobName(j), j };
        this._el.body.innerHTML = this._body(this._status()); // _update non ridisegna il corpo durante la modifica
        const inp = this._el.body.querySelector(".renf input");
        if (inp) { inp.focus(); inp.select(); }
        return;
      }
      const ed = this._edit, inp = this._el.body.querySelector(".renf input");
      if (!ed) return;
      const name = (inp ? inp.value : ed.v).trim().replace(/\s+/g, " ");
      this._edit = null;
      const j = ed.j, item = this._nameItem(j), list = this._ids.names;
      const auto = fileTitle(j.file) || "Senza nome";
      try {
        if (!name || name === auto) { if (item) await this._hass.callService("todo", "remove_item", { item: item.uid }, { entity_id: list }); }
        else if (item) { if (item.name !== name) await this._hass.callService("todo", "update_item", { item: item.uid, rename: name }, { entity_id: list }); }
        else {
          const when = new Date(j.start).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" });
          await this._hass.callService("todo", "add_item", { item: name, description: `${when} · ${j.file || "senza file"} · start=${Math.round(j.start)}` }, { entity_id: list });
        }
        // aggiornamento subito, senza aspettare la sottoscrizione
        const ns = (this._names || []).filter((n) => n !== item);
        if (name && name !== auto) ns.push({ uid: item?.uid, start: j.start, name });
        this._names = ns;
      } catch (err) {
        this._toast(`Nome non salvato: ${err?.message || err}`);
      }
      this._sig = "";
      this._update();
    }

    _toast(message) { this.dispatchEvent(new CustomEvent("hass-notification", { detail: { message }, bubbles: true, composed: true })); }

    _history() {
      const days = Number(this._config.history_days) || 0;
      if (!days || !this._ids.status) return "";
      const head = () => `<div class="sec">Ultimi ${days} giorni</div>`;
      if (!this._jobs) return `${head()}<div class="empty">Caricamento…</div>`;
      const list = this._jobs.list, cur = this._cur();
      if (!list.length) return `${head()}<div class="empty">${this._jobs.err ? "Storico non disponibile." : "Nessuna stampa nel periodo."}</div>`;
      const sum = { g: 0, wh: 0, fil: 0, en: 0, tot: 0, hasG: false, hasWh: false, hasF: false, hasE: false };
      const rows = list.map((j) => {
        if (!j.end) j.grams = this._n("filament"); // stampa in corso: grammi dal sensore
        const c = this._costOf(j.grams, j.wh, j.file);
        if (j.grams !== null) { sum.g += j.grams; sum.hasG = true; }
        if (j.wh !== null) { sum.wh += j.wh; sum.hasWh = true; }
        if (c.fil !== null) { sum.fil += c.fil; sum.hasF = true; }
        if (c.en !== null) { sum.en += c.en; sum.hasE = true; }
        if (c.tot !== null) sum.tot += c.tot;
        return { j, c };
      });
      const out = { ok: "Completata", ko: "Interrotta", run: "In corso" };
      const tiles = `<div class="hsum">
          ${this._stat("mdi:counter", "Stampe", String(list.length), null, `${list.filter((j) => j.outcome === "ok").length} complete`)}
          ${this._stat("mdi:printer-3d-nozzle", "Filamento", sum.hasG ? `${Math.round(sum.g)} g` : "—", null, sum.hasF ? money(sum.fil, cur) : "—")}
          ${this._stat("mdi:lightning-bolt", "Energia", sum.hasWh ? kwh(sum.wh) : "—", null, sum.hasE ? money(sum.en, cur) : "—")}
          ${this._stat("mdi:cash", "Totale", sum.hasF || sum.hasE ? money(sum.tot, cur) : "—", null, `${days} giorni`, " tot")}</div>`;
      const size = this._pageSize(), pages = this._pages();
      this._hpage = Math.min(this._hpage, pages - 1);
      const from = this._hpage * size;
      const fmt = (t) => new Date(t).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
      const items = rows.slice(from, from + size).map(({ j, c }) => {
        const h = ((j.end ?? Date.now()) - j.start) / 3600e3;
        return `<div class="tile jrow">
            <div class="jn" title="${esc(j.file)}">${this._nameHtml(j)}</div>
            <div class="jc">${money(c.tot, cur)}</div>
            <div class="jm">${fmt(j.start)} · ${dur(h)}${c.mat ? ` · ${esc(c.mat.toUpperCase())}` : ""} · <span class="out ${j.outcome}">${out[j.outcome]}</span></div>
            <div class="jd"><span><ha-icon icon="mdi:printer-3d-nozzle"></ha-icon>${j.grams === null ? "—" : `${Math.round(j.grams)} g`} · ${money(c.fil, cur)}</span>
              <span><ha-icon icon="mdi:lightning-bolt"></ha-icon>${kwh(j.wh)} · ${money(c.en, cur)}</span></div></div>`;
      }).join("");
      const ep = this._energyPrice(), fp = this._filPrice(null);
      const note = `Prezzi attuali: ${ep === null ? "energia non impostata" : `${String(ep).replace(".", ",")} €/kWh`} · ${fp === null && !this._config.filament_prices ? "filamento non impostato" : fp === null ? "filamento per materiale" : `${String(fp).replace(".", ",")} €/kg`}`;
      const pager = pages > 1 ? `<div><div class="pager">
          <div class="pg${this._hpage ? "" : " dis"}" data-pg="-1" role="button" tabindex="0" aria-label="Più recenti"><ha-icon icon="mdi:chevron-left"></ha-icon></div>
          <div class="pinfo">Stampe ${from + 1}–${Math.min(from + size, list.length)} di ${list.length}</div>
          <div class="pg${this._hpage < pages - 1 ? "" : " dis"}" data-pg="1" role="button" tabindex="0" aria-label="Più vecchie"><ha-icon icon="mdi:chevron-right"></ha-icon></div></div>
          ${pages <= 12 ? `<div class="dots">${Array.from({ length: pages }, (_, i) => `<i class="${i === this._hpage ? "on" : ""}"></i>`).join("")}</div>` : ""}</div>` : "";
      return `${head()}${tiles}<div class="sec">Stampe</div><div class="jobs">${items}</div>${pager}<div class="hnote">${note}</div>`;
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
