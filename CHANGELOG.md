# Changelog

## 0.5.0 — 2026-12-19: nomi delle stampe
- Matita accanto al nome della stampa (in corso e nello Storico): si scrive un nome nuovo, Invio o ✓ salva, Esc o ✕ annulla; un nome vuoto torna al nome del file.
- I nomi si salvano in una lista Da fare di Home Assistant (predefinita `todo.nomi_stampe`, da creare con l'integrazione Local To-do), una voce per stampa riconosciuta dall'ora di inizio: valgono per tutti gli utenti e i dispositivi e si aggiornano subito ovunque.
- Nuova opzione `names_list`, anche nell'editor visuale.
- Nuova opzione `spoolman_url`: link «Spoolman ↗» accanto al titolo «Unità multicolore», apre l'elenco delle bobine in una nuova scheda.

## 0.4.0 — 2026-12-19: bobine da Spoolman
- Con l'integrazione Spoolman per Home Assistant, ogni slot dell'unità multicolore mostra i grammi rimanenti della bobina e una barra del livello (in rosso sotto il 10%); il tocco apre il sensore Spoolman, il passaggio del mouse mostra marca, nome e grammi.
- La bobina di uno slot è quella non archiviata la cui posizione Spoolman finisce con `S<n>` o `slot <n>`, per esempio `Kobra X S1`. Nuove opzioni `spoolman` (predefinita `true`), `spoolman_location` (modello con `{n}`) ed `entities.spoolman` (lista per slot); le prime due anche nell'editor visuale.
- Bobine multicolore di Spoolman: rocchetto con i colori a spicchi.
- Senza Spoolman la percentuale della stampante compare solo per le bobine riconosciute (`sku`): per le altre la stampante manda sempre 100.

## 0.3.0 — 2026-12-19: card a due pagine
- Card aperta divisa in due pagine con schede in alto: *Stampa* (stato, costi, temperature, bobine, consumo, comandi) e *Storico*.
- Storico in sottopagine da `history_max` stampe (predefinito 10), con frecce ‹ ›, puntini e scorrimento laterale col dito.
- Riaprendo la card si torna sulla pagina *Stampa*.

## 0.2.0 — 2026-12-19: costi e storico delle stampe
- Costo della stampa in corso: filamento (grammi × €/kg), energia (kWh × €/kWh) e totale.
- Costo accanto all'energia di oggi, ieri e del mese.
- Storico delle stampe ricostruito dal recorder (predefiniti 30 giorni): totali del periodo e, al tocco, elenco con data, durata, materiale, esito e costi di ogni stampa.
- Prezzo dell'energia e sensore di energia presi dal dashboard Energia di HA; nuove opzioni `energy`, `energy_price`, `energy_price_entity`, `filament_price`, `filament_price_entity`, `filament_prices`, `history_days`, `history_max` (anche nell'editor visuale).

## 0.1.0 — 2026-12-13: prima versione
- Card `custom:baga-printer-card` per stampanti Anycubic: intestazione compatta con badge (stato/avanzamento, tempo rimanente, ugello, potenza) che si apre al tocco.
- Aperta: lavoro in corso con anteprima, anello di avanzamento e tempi, temperature, unità multicolore, consumo della presa con grafico delle ultime ore, comandi (camera, pausa/riprendi, stop, presa) con conferma al secondo tocco.
- Entità della stampante trovate dal registro dell'integrazione `anycubic`; presa e consumi configurabili anche dall'editor visuale.
