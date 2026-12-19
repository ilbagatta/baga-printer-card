# Baga Printer Card

[![HACS Custom](https://img.shields.io/badge/HACS-Custom-41BDF5.svg)](https://hacs.xyz/docs/faq/custom_repositories/)
[![Release](https://img.shields.io/github/v/release/ilbagatta/baga-printer-card)](https://github.com/ilbagatta/baga-printer-card/releases)
[![License](https://img.shields.io/github/license/ilbagatta/baga-printer-card)](LICENSE)

Card Lovelace per le stampanti 3D Anycubic (integrazione `anycubic`, per esempio Kobra X con unità multicolore).

- **Chiusa**: icona, titolo e badge — stato o avanzamento, tempo rimanente, temperatura dell'ugello, potenza della presa.
  Un alone dal bordo alto prende il colore dello stato (in stampa, in pausa, completata, errore).
- **Aperta** (tocco sull'intestazione): file in stampa con anteprima, anello di avanzamento con layer, tempo rimanente,
  ora di fine, tempo trascorso, filamento; ugello e piatto con obiettivo; ventola, velocità, firmware; bobine
  dell'unità multicolore (con i grammi rimanenti da Spoolman, se c'è); consumo della presa con grafico delle ultime ore e energia di oggi, ieri e del mese;
  comandi camera, pausa/riprendi e stop (durante la stampa) o presa (a stampante ferma).
- **Costi**: durante la stampa, costo finora di filamento, energia e totale; accanto all'energia di oggi, ieri e del mese
  il suo costo.
- **Due pagine** (schede in alto nella card aperta): *Stampa* con tutto quanto sopra e *Storico*.
- **Storico delle stampe** degli ultimi giorni (predefiniti 30): totali del periodo (stampe, filamento, energia, costo) e
  l'elenco con data, durata, materiale, esito e costo di filamento, energia e totale di ogni stampa, 10 alla volta:
  si scorre con le frecce ‹ › o con uno scorrimento laterale del dito sull'elenco.
- **Nomi delle stampe**: matita accanto al nome per rinominare una stampa; il nome vale per tutti (vedi sotto).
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

## Costi e storico

- **Prezzo dell'energia**: per impostazione predefinita quello della rete nel dashboard Energia di Home Assistant (numero
  fisso o entità). Si forza con `energy_price` (€/kWh) o `energy_price_entity`.
- **Energia della stampa**: dalle statistiche a 5 minuti del sensore di energia della presa. Per impostazione predefinita
  è quello del dashboard Energia (consumo del dispositivo) legato a `power` o alla presa; si forza con `energy`.
- **Prezzo del filamento**: `filament_price` (€/kg) o `filament_price_entity`; `filament_prices` dà un prezzo per
  materiale, letto dal nome del file (`…_PETG_0.2_…`). I grammi sono quelli del sensore «filamento usato» dell'integrazione.
- **Storico**: le stampe si ricostruiscono dal recorder di Home Assistant: una stampa va dalla prima fase attiva al ritorno
  della stampante su «idle». Restano visibili quanto lo storico del recorder (`purge_keep_days`). Esito: *Completata*
  (avanzamento al 100%), *Interrotta*, *In corso*. I costi usano i prezzi attuali.

Il prezzo del filamento si imposta nell'editor visuale della card, sezione **Costi e storico** (*Prezzo filamento*, oppure
*Prezzo per materiale*), o in YAML:

```yaml
filament_price: 22
filament_prices: { PLA: 18, PETG: 20, TPU: 30 }
history_days: 30
history_max: 10
```

## Nomi delle stampe

Il nome di una stampa è quello del file (`obj1_PLA_0.2_1h.gcode` → *obj1*). Con la matita accanto al nome, nella stampa
in corso o nello Storico, se ne scrive uno nuovo: Invio o ✓ salva, Esc o ✕ annulla, un nome vuoto torna a quello del file.

I nomi si salvano in una **lista Da fare** di Home Assistant, così valgono per tutti gli utenti e i dispositivi:
*Impostazioni → Dispositivi e servizi → Aggiungi integrazione → Local To-do*, nome **Nomi stampe** (entità
`todo.nomi_stampe`, usata da sola). Un'altra lista si indica con `names_list`. Ogni stampa rinominata è una voce della lista:
titolo = nome, descrizione = data, file e `start=<ms>` (l'inizio della stampa, che la riconosce). Senza lista la matita
non compare. Serve lo storico (`history_days` maggiore di 0).

## Bobine e Spoolman

La stampante sa quanto filamento resta solo per le bobine che riconosce (`sku`); per le altre manda sempre 100%, e la card
in quel caso non mostra la percentuale. Con l'integrazione [Spoolman](https://github.com/Disane87/spoolman-homeassistant)
(HACS) la card mostra invece in ogni slot i **grammi rimanenti** della bobina e una barra del livello (rossa sotto il 10%).

La bobina di uno slot si trova dalla sua **posizione** (*location*) in Spoolman: quella non archiviata che finisce con
`S<n>` o `slot <n>`, per esempio `Kobra X S1` … `Kobra X S4` (con più stampanti vince quella che contiene il nome della
stampante). Si può indicare la posizione esatta con `spoolman_location` (`{n}` = numero dello slot) o le bobine a mano:

```yaml
spoolman_location: "Kobra X S{n}"
# oppure
entities:
  spoolman: [sensor.spoolman_spool_3, sensor.spoolman_spool_5, sensor.spoolman_spool_4, sensor.spoolman_spool_1]
```

Con `spoolman_url: http://<host-di-spoolman>:7912` accanto al titolo *Unità multicolore* compare il link **Spoolman ↗**,
che apre l'elenco delle bobine in una nuova scheda.

Non serve l'opzione dell'integrazione che crea le aree dalle posizioni. `spoolman: false` torna ai dati della stampante.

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
| `energy` | dal dashboard Energia | sensore di energia totale della presa (per l'energia di ogni stampa) |
| `energy_price`, `energy_price_entity` | prezzo della rete del dashboard Energia | €/kWh |
| `filament_price`, `filament_price_entity` | — | €/kg |
| `filament_prices` | — | €/kg per materiale, es. `{ PLA: 18, PETG: 20 }` |
| `history_days` | `30` | giorni dello storico delle stampe; `0` lo nasconde |
| `history_max` | `10` | stampe per sottopagina dello storico (i totali contano tutto il periodo) |
| `names_list` | `todo.nomi_stampe`, se esiste | lista Da fare dove si salvano i nomi dati alle stampe |
| `spoolman` | `true` | grammi rimanenti delle bobine dall'integrazione Spoolman |
| `spoolman_url` | — | indirizzo di Spoolman: link accanto alle bobine |
| `spoolman_location` | posizione che finisce con `S<n>` | posizione Spoolman dello slot, con `{n}`, es. `Kobra X S{n}` |
| `entities` | — | forza singole entità: `status`, `progress`, `layer`, `layers`, `remaining`, `elapsed`, `file`, `filament`, `nozzle`, `bed`, `nozzle_target`, `bed_target`, `fan`, `speed`, `paused`, `printing`, `pause_reason`, `firmware`, `thumbnail`, `camera`, `pause`, `resume`, `stop`, `loaded_slot`, `slots` (lista), `spoolman` (lista, una bobina per slot) |

Le entità della stampante si trovano da sole nel registro (piattaforma `anycubic` e `translation_key`), comprese quelle
dell'unità multicolore collegata. Tutte le opzioni principali si impostano anche dall'editor visuale.
