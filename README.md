# Zinskurven-Lab

Statische Web-App (kein Backend, kein Build-Schritt) für das Risikocontrolling: **PV01 / Key-Rate-Sensitivitäten je Laufzeit-Bucket auf die aktuelle EUR-Zinskurve anwenden.**
Nur öffentliche Marktdaten (EZB) und synthetische Beispieldaten – keine Bankdaten im Repository.

## Funktionen
1. **Sensitivitäten**: Buckets frei editierbar (3M … 30Y), Einfügen aus Excel/CSV (Tab, `;`, `,`; deutsche und englische Zahlen), optional Gamma je Bucket.
   **Vorzeichenkonvention: KR01 = Δ Barwert in EUR je +1 bp** (Long-Anleihe negativ). Γ in EUR/bp², ΔPV = KR01·Δr + ½·Γ·Δr².
2. **Kurve & P&L**: aktuelle EZB-Kurve, Δr je Bucket gegenüber Vortag/1W/1M/3M/YTD/frei wählbarem Datum, P&L-Attribution Σ KR01ᵢ·Δrᵢ (Wasserfall + Tabelle).
3. **Szenarien**: sechs aufsichtliche IRRBB-Schocks für EUR (parallel 200 bp, kurz 250 bp, lang 100 bp; EBA/GL/2018/02 Anh. III, Delegierte VO (EU) 2024/856 Art. 1–2, Anh. I; Post-Schock-Floor −150 bp + 3 bp/Jahr), eigene Bucket-Schocks, ΔPV je Bucket/Summe, schlechtester Fall, Matrix.
4. **Lineare Näherung** + optionaler Konvexitätsterm; Mini-Labor zeigt den Näherungsfehler.
5. **Diagramme** (SVG): Kurve (inkl. €STR), Δr je Bucket, ΔPV-Wasserfall, ΔPV je Szenario. Dunkelmodus.
6. **Lernmodus** mit KaTeX (lokal gebündelt, funktioniert offline).
7. **Portfolios** lokal speichern (localStorage), Export/Import JSON & CSV.

## Daten
* Quelle: EZB, *Euro area yield curves*, AAA-Staatsanleihen (Svensson, Spotraten, stetige Verzinsung), Datensatz `YC/B.U2.EUR.4F.G_N_A.SV_C_YM` (β0–β3, τ1, τ2). Die Kurve wird aus den Svensson-Parametern für beliebige Bucket-Laufzeiten berechnet.
* €STR: `EST/B.EU000A2X2A25.WT` (nur Referenzpunkt in der Grafik).
* Lade-Reihenfolge: **Live-Abruf der EZB-API** → statische `data/curve.json` (von der CI geschrieben) → zuletzt im Browser gespeicherte Kurve. Die App zeigt Herkunft und Stichtag oben an.
* **CORS**: Die EZB-Data-API sendet `access-control-allow-origin: *` (geprüft am 03.12.2026), Browseraufrufe funktionieren daher direkt. Falls das geändert wird oder ein Firmenproxy blockt, greift automatisch die CI-Variante: `.gitlab-ci.yml` holt die Daten per `scripts/fetch-curve.mjs` bei jedem Pipeline-Lauf und veröffentlicht sie als `data/curve.json` mit der Seite. Für tägliche Aktualisierung einen **Pipeline-Zeitplan** anlegen (CI/CD → Zeitpläne, z. B. `30 18 * * 1-5`).
* Offline: Service Worker cached App und Kurve; ohne Netz wird die letzte Kurve verwendet.

## Grenzen (bewusst)
Staatskurve statt Swap-/€STR-Kurve; Δr am Bucket-Knoten statt Dreiecks-Gewichtung; keine Kreuz-Gammas, keine Spreads/Optionen; aufsichtlich wird voll neu bewertet, hier linear (± Konvexität); *t* im Schock ist die Bucket-Laufzeit statt Bandmitte. Rechenhilfe, kein Ersatz für das offizielle IRRBB-Meldewesen.

## Entwicklung
```
npm test                 # Unit-Tests (Node ≥ 20, keine Abhängigkeiten): Handrechnungen, EZB-Abgleich, Parser, Schocks
npm run fetch            # data/curve.json von der EZB aktualisieren
npm run serve            # http://localhost:8080 (ES-Module brauchen http, nicht file://)
npm i && npm run e2e     # Headless-Browsertest mit Playwright (benötigt Chrome/Chromium)
```
Struktur: `src/core.js` (reiner Rechenkern), `src/data.js` (Laden/Cache), `src/charts.js` (SVG), `src/app.js` (UI), `vendor/katex` (MIT).
