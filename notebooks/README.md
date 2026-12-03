# Zinskurven-Lab · Jupyter-Notebooks für Praktikanten

Sieben Notebooks (Deutsch) führen Schritt für Schritt von den EZB-Rohdaten zu Zinsrisikomessung im Bankbuch. Alle Notebooks sind **mit Ausgaben gespeichert** (du siehst sofort die Ergebnisse) und als **HTML** unter [`html/`](html/index.html) verfügbar; die Web-App verlinkt im Reiter „7 · Praktikanten-Guide“ darauf.

> **Nur öffentliche Daten.** Zinskurven: EZB Data Portal (Datensatz `YC`, AAA-Staatsanleihen, Svensson). Bilanz, Portfolio, Spreads und Schocks in Notebook 05/06 sind **synthetische Lernbeispiele**. Keine Daten oder Parameter einer Bank. Bitte auch eigene Auswertungen nicht mit internen Daten in dieses Repository legen.

## Inhalt

| # | Notebook | Inhalt | Dauer |
|---|---|---|---|
| 01 | `01_ezb_daten` | EZB-SDMX-API, Long→Wide, Qualitätschecks, Monatsend-Reihe | 30 min |
| 02 | `02_ns_svensson` | Nelson-Siegel/Svensson, Fit, festes τ (Diebold-Li) | 45 min |
| 03 | `03_pca` | PCA: Level/Slope/Curvature, Stabilität, Rekonstruktion | 45 min |
| 04 | `04_prognoseturnier` | Rolling-Backtest: RW, AR, DNS, VAR; Diebold-Mariano-Tests | 60 min |
| 05 | `05_stress_eve_nii` | 6 BCBS-Schocks, ΔEVE/ΔNII, Key-Rate-Profil, Floor, Swap-Hedge | 75 min |
| 06 | `06_csrbb` | CSRBB: CS01, Spread-Duration, Szenarien, Zins+Spread | 45 min |
| 07 | `07_uebungen` | 10 Aufgaben mit Prüfzellen und Lösungen | 90 min |

`irrlab.py` enthält die gemeinsamen Funktionen (NS/Svensson, Fits, Diebold-Mariano, BCBS-Schocks).

## Schnellstart

```bash
cd notebooks
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
jupyter lab                # Notebook 01 zuerst ausführen: erzeugt data/ecb_yc_monthly.csv
```

Alles auf einmal neu ausführen und HTML erzeugen: `bash run_all.sh`.

## Lernweg

1. In Reihenfolge arbeiten (01 → 07). Vor jedem Abschnitt die „**Erst schätzen**“-Frage beantworten.
2. Notebook **07** erst nach 04–06 lösen; Lösungen sind eingeklappt, im HTML sichtbar.
3. Nach 2–3 Tagen die Aufgaben noch einmal ohne Hilfe lösen (verteiltes Üben).

## Wichtige Ergebnisse (Stand der Daten: 02.12.2026)

* **PCA:** 3 Faktoren erklären 97,5 % der Varianz der Monatsänderungen (PC1 75,9 %, PC2 16,2 %, PC3 5,4 %).
* **Prognoseturnier:** Kein Modell schlägt den Random Walk signifikant (Diebold-Mariano, 36 Tests); DNS und VAR sind teils signifikant *schlechter*. Das deckt sich mit dem Backtest-Reiter der App.
* **Spielzeug-Bilanz:** schlechtester ΔEVE-Fall „Parallel hoch“ (≈ −20 % des Tier 1 → Ausreißer); ΔNII dagegen positiv. Ein Payer-Swap von ca. 500 Mio. bringt die Bilanz unter die 15 %-Schwelle.
* **CSRBB:** Beispielportfolio CS01 ≈ −0,23 Mio. EUR/bp; Stress (2×) kostet ≈ 7,7 % des (fiktiven) Kernkapitals.

## Grenzen

* Lernbeispiele, keine aufsichtskonforme Implementierung (EBA-RTS 2022/09, EBA/GL/2022/14 beachten).
* Die AAA-Staatskurve ist nicht die Bewertungskurve einer Bank (dort: €STR/Swap + Margen).
* Zahlen im README stammen vom Datenstand 02.12.2026; neue Datenabrufe ändern sie leicht.
* Quellen: EZB Data Portal (YC); BCBS d368 (IRRBB-Standard); EBA/GL/2022/14; Diebold & Li (2006); Litterman & Scheinkman (1991); Diebold & Mariano (1995); Harvey, Leybourne & Newbold (1997).
