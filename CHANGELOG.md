# Changelog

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
