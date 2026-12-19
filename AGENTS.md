# AGENTS.md — Baga Printer Card

Card Lovelace per stampanti 3D Anycubic (`custom:baga-printer-card`), usata per la Kobra X sull'HA di casa.
Sostituisce la vecchia card `custom:button-card` in `../kobra-x-card.yaml`. Lingua: **italiano**, risposte brevi.

## Struttura

```
baga-printer-card.js   unico file servito (HACS "Dashboard" o /config/www): card + editor (getConfigForm di HA)
hacs.json              filename = baga-printer-card.js
README.md              installazione + opzioni
CHANGELOG.md           ## X.Y.Z — AAAA-MM-GG: titolo
LICENSE                GPL-3.0
```

- Stile ripreso da `growbox-summary-card` (`../../Integrations/growbox_manager`) e dalla `heating-summary-card` compatta
  (`../../Integrations/tado_heating_manager_cards`): intestazione `.chead` con badge, corpo `.wrap/.inner/.kids` che si apre,
  alone dal bordo alto col colore dello stato (`--c`), tessere `rgba(128,128,128,.10)`, tasti `.act` come Boost.
- Entità: `_resolve()` le prende da `hass.entities` (piattaforma `anycubic` + `translation_key`, mappa `KEYS`), anche dei
  dispositivi con `via_device_id` = stampante (unità multicolore). Presa e consumi solo da config. `entities:` forza le chiavi.
- `set hass` ridisegna solo se cambia la firma degli stati osservati; corpo ridisegnato (innerHTML) solo se aperta.
- Grafico: WS `history/history_during_period` (minimal_response), rinfrescato ogni 2 min, medie a intervalli di 2 min, SVG.
- Costi (0.2.0): prezzo energia da WS `energy/get_prefs` (rete: `number_energy_price`/`entity_energy_price`, sia formato
  `flow_from` sia piatto) o da config; sensore di energia = `device_consumption` con `stat_rate` = `power` (o stesso dispositivo).
- Storico stampe: `_fetchJobs()` segmenta la cronologia di `status` (prima fase attiva → `idle`; unknown/unavailable neutri,
  salvo > 30 min), nome da `file`, esito da `progress`/`stopping`. Grammi = massimo di `filament_used` vicino alla fine
  (finestra da max(inizio, fine−20 min); scartati i picchi di pochi secondi da centinaia di grammi che la Kobra X manda),
  in cache in `localStorage`. Energia = somma delle `change` delle statistiche a 5 min. Ricalcolo ogni 10 min e a fine stampa.
- Pagine (0.3.0): `_tab` = `main` | `hist` (schede `.tabs`, `data-tab`), storico in sottopagine `_hpage` da `history_max`
  (`data-pg`, swipe con touchstart/touchend su `.jobs`). Senza storico (`history_days: 0`) niente schede.
- Spoolman (0.4.0): `ids.spoolman` = sensori `spoolman` senza `translation_key` (uno per bobina, stato = grammi,
  attributi `location`, `initial_weight`, `remaining_weight`, `filament_multi_color_hexes`). `_spoolman(n)` sceglie al
  disegno la bobina dello slot da `location` (finisce con `S<n>`/`slot <n>`, o `spoolman_location` con `{n}`), o da
  `entities.spoolman`. La stampante manda `remaining` = 100 fisso per le bobine senza `sku`: mostrato solo con `sku`.
- Nomi delle stampe (0.5.0): lista Da fare `ids.names` (`names_list` o `todo.nomi_stampe`), letta con WS
  `todo/item/subscribe` in `_names` ({uid, start, name}); voce = summary nome, description con `start=<ms>` (inizio della
  stampa da `_fetchJobs`, tolleranza 90 s). Matita `data-ren`, modifica in `_edit`: mentre è aperta `_update` non ridisegna
  il corpo. Scrittura con `todo.add_item` / `update_item` / `remove_item` (nome vuoto o uguale al file = rimuove).
  `spoolman_url` (solo http/https): link «Spoolman» nell'intestazione delle bobine verso `<url>/spool`.
- Comandi pausa/stop/presa: primo tocco arma (3 s, «Confermi?»), secondo esegue.
- Versione in `VERSION` nel JS e in `CHANGELOG.md`.

## Regole

- JS puro, **nessuna dipendenza e nessuna build**. `node --check`; per provare usa jsdom nello scratchpad (mai nel repo)
  con un finto `hass` (states, entities, devices, connection.sendMessagePromise).
- Nome `baga-printer-card` e opzioni compatibili: le dashboard esistenti non vanno toccate.
- Niente dati delle installazioni reali nel repository (host, IP, entità personali): esempi generici nel README.
- Prima di scrivere sull'HA reale (`ssh ha`): backup e conferma dell'utente.

## Pubblicazione (GitHub + HACS)

Repository `ilbagatta/baga-printer-card` (pubblico) (tipo HACS "Dashboard"). Per una nuova versione: `VERSION` + CHANGELOG,
commit, tag `v<versione>` e `gh release create v<versione> --title v<versione> --notes "<frase breve>"` (mai `--generate-notes`):
HACS propone l'aggiornamento solo con una nuova release.

## Stato

- 0.1.0 scritta e provata con jsdom (2026-12-13), pubblicata su GitHub `ilbagatta/baga-printer-card` con release v0.1.0. Da fare: installazione da HACS
  sull'HA di casa, sostituzione della card in dashboard.
- 0.2.0 (2026-12-19): costi e storico delle stampe, provata con jsdom sullo storico reale esportato (sola lettura), pubblicata con release v0.2.0 (commit e2d1c0d).
- 0.3.0 (2026-12-19): card a due pagine (Stampa / Storico) con storico in sottopagine da 10, provata con jsdom, pubblicata con release v0.3.0.
- 0.4.0 (2026-12-19): grammi rimanenti delle bobine da Spoolman, provata con jsdom sugli stati reali (sola lettura), pubblicata con release v0.4.0 (commit 0dd0a6b).
- 0.5.0 (2026-12-19): nomi delle stampe in una lista Da fare condivisa, e link a Spoolman (`spoolman_url`), provata con
  jsdom (lista simulata), pubblicata con release v0.5.0. Sull'HA di casa va creata la lista Local To-do «Nomi stampe».
