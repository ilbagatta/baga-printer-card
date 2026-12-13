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
