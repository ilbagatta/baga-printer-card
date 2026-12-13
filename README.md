# Baga Printer Card

[![HACS Custom](https://img.shields.io/badge/HACS-Custom-41BDF5.svg)](https://hacs.xyz/docs/faq/custom_repositories/)
[![Release](https://img.shields.io/github/v/release/ilbagatta/baga-printer-card)](https://github.com/ilbagatta/baga-printer-card/releases)
[![License](https://img.shields.io/github/license/ilbagatta/baga-printer-card)](LICENSE)

Card Lovelace per le stampanti 3D Anycubic (integrazione `anycubic`, per esempio Kobra X con unità multicolore).

- **Chiusa**: icona, titolo e badge — stato o avanzamento, tempo rimanente, temperatura dell'ugello, potenza della presa.
  Un alone dal bordo alto prende il colore dello stato (in stampa, in pausa, completata, errore).
- **Aperta** (tocco sull'intestazione): file in stampa con anteprima, anello di avanzamento con layer, tempo rimanente,
  ora di fine, tempo trascorso, filamento; ugello e piatto con obiettivo; ventola, velocità, firmware; bobine
  dell'unità multicolore; consumo della presa con grafico delle ultime ore e energia di oggi, ieri e del mese;
  comandi camera, pausa/riprendi e stop (durante la stampa) o presa (a stampante ferma).
- I comandi chiedono conferma: primo tocco «Confermi?», secondo tocco entro 3 s.
- Tocco su un valore → dettagli dell'entità.

Nessuna dipendenza (niente button-card, card-mod o apexcharts): il grafico usa lo storico di Home Assistant.

## Installazione

### HACS

[![Apri la repository in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=ilbagatta&repository=baga-printer-card&category=plugin)

Oppure HACS → menu ⋮ → *Repository personalizzati* → `https://github.com/ilbagatta/baga-printer-card`, tipo **Dashboard**;
installa *Baga Printer Card* e ricarica il browser.

### Manuale
Copia `baga-printer-card.js` in `/config/www/` e aggiungi la risorsa `/local/baga-printer-card.js` (tipo *JavaScript module*).

## Configurazione

```yaml
type: custom:baga-printer-card
title: Kobra X                       # facoltativo: predefinito il nome del dispositivo
plug: switch.presa_stampante         # facoltativi: presa e misure
power: sensor.presa_stampante_potenza
current: sensor.presa_stampante_corrente
voltage: sensor.presa_stampante_tensione
energy_today: sensor.stampante_energia_oggi   # utility_meter giornaliero: «ieri» = attributo last_period
energy_month: sensor.stampante_energia_mese
```

| Opzione | Predefinito | |
|---|---|---|
| `title` | nome del dispositivo | |
| `icon` | secondo lo stato | |
| `device_id` | la prima stampante trovata | se ce n'è più di una |
| `compact` | `true` | `false`: sempre aperta, senza freccia |
| `plug`, `power`, `current`, `voltage` | — | presa smart della stampante |
| `energy_today`, `energy_month` | — | sensori di energia (Wh, kWh o MWh) |
| `power_max` | `1300` | fondo scala della barra della potenza (W) |
| `chart_hours` | `3` | ore del grafico della potenza; `0` lo nasconde |
| `entities` | — | forza singole entità: `status`, `progress`, `layer`, `layers`, `remaining`, `elapsed`, `file`, `filament`, `nozzle`, `bed`, `nozzle_target`, `bed_target`, `fan`, `speed`, `paused`, `printing`, `pause_reason`, `firmware`, `thumbnail`, `camera`, `pause`, `resume`, `stop`, `loaded_slot`, `slots` (lista) |

Le entità della stampante si trovano da sole nel registro (piattaforma `anycubic` e `translation_key`), comprese quelle
dell'unità multicolore collegata. Tutte le opzioni principali si impostano anche dall'editor visuale.
