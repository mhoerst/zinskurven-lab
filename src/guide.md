# Praktikanten-Guide: Zinsrisiko verstehen mit dem Zinskurven-Lab

> **Wie du mit diesem Guide lernst:** Du lernst am meisten, wenn du **vor** jeder Rechnung eine Antwort riskierst – auch wenn sie falsch ist. Jede Übung hat deshalb die Reihenfolge **① Schätzen → ② Aufdecken (App) → ③ Erklären**. Die Lösung steht erst hinter dem Aufklapp-Pfeil. Trage deine Schätzungen in das **Kalibrierungslog** (Abschnitt 8) ein. Das Ziel ist nicht, nie falsch zu liegen, sondern zu merken, *wo* dein Gefühl für Größenordnungen systematisch danebenliegt.

> **Daten-Hinweis:** Zinskurve und Historie sind **echte EZB-Daten** (AAA-Staatsanleihen, Svensson). Alle Portfolios, Bankbuch-Positionen, Spreads und Spread-Schocks sind **synthetische Beispieldaten**. Zahlen im Guide stammen vom Stand 03.12.2026 und ändern sich mit der Kurve – prüfe immer die App.

## 1. Überblick: Was macht die App?

| Reiter | Frage | Kernzahl |
|---|---|---|
| 1 Sensitivitäten | Wie reagiert mein Barwert auf +1 bp je Laufzeit? | KR01 je Bucket, PV01 = Σ KR01 |
| 2 Kurve & P&L | Was haben die echten Zinsbewegungen gekostet/gebracht? | ΔPV = Σ KR01·Δr |
| 3 Szenarien | Was passiert unter den sechs Aufsichtsschocks? | ΔPV je Szenario |
| 4 CSRBB | Was kosten ausweitende Credit Spreads? | CS01, ΔPV je Rating |
| 5 ΔEVE / ΔNII | Besteht die Bank den Ausreißertest? | ΔEVE/Tier 1, ΔNII/Tier 1 |
| 6 Backtest | Kann man Zinskurven prognostizieren? | RMSE vs. Random Walk |

**Lernpfad (empfohlen, ca. 4 Stunden):** Modul A (60 min) → Modul B (45 min) → Modul C (60 min) → Modul D (45 min) → Mischübungen (30 min). Plane **Pausen zwischen den Modulen** ein; verteiltes Üben über mehrere Tage (am besten 3 Termine) behält man deutlich länger als ein Marathon.

## 2. Modul A – PV01 und Key-Rate-Sensitivitäten (Reiter 1–3)

### Konzept
**PV01** ist die Barwertänderung bei einer Parallelverschiebung der Zinskurve um **+1 Basispunkt** (0,01 %). Ein **Key-Rate-01 (KR01)** misst dasselbe, aber nur für **einen** Laufzeitpunkt. Die Summe aller KR01 ergibt (näherungsweise) das PV01.

$$\Delta PV \approx \sum_i KR01_i \cdot \Delta r_i + \tfrac12 \sum_i \Gamma_i\, \Delta r_i^2$$

**Vorzeichen:** Wer eine Anleihe *besitzt* (Long), verliert bei steigenden Zinsen → KR01 **negativ**. Verbindlichkeiten haben **positives** KR01.

### Übung A1 – Vorzeichen und Größe (Schätzen vor Aufdecken)
Ein Bucket „10Y“ hat KR01 = −16.000 € je bp. Die 10Y-Rate steigt um 25 bp.

1. **Schätze** ΔPV (Vorzeichen und Größenordnung) *bevor* du rechnest.
2. Rechne: $\Delta PV = KR01 \cdot \Delta r$.
3. Gib im Reiter 1 das Beispiel ein und prüfe unter „Kurve & P&L“.

<details>
<summary>Lösung A1</summary>
ΔPV = −16.000 · 25 = **−400.000 €** (Verlust). Typischer Fehler: das Vorzeichen von KR01 zu ignorieren oder bp mit Prozent zu verwechseln (25 bp = 0,25 %).
</details>

### Übung A2 – PV01-Summe (Konsistenz)
Im Beispielportfolio: **Schätze** die Summe der KR01 (PV01). Ist sie positiv oder negativ? Aus welchen Buckets kommt der größte Beitrag? Vergleiche mit der Fußzeile der Tabelle.

<details>
<summary>Lösung A2</summary>
Die Summe ist negativ: Die langen Buckets (5Y–10Y) dominieren; nur 3M/6M sind positiv. Das Portfolio verliert bei steigenden Zinsen. Prüfe zusätzlich im Reiter 5: Die **Summe der EVE-KR01** (Button „EVE-KR01 übernehmen“) stimmt bis auf einen kleinen Konvexitätsrest mit dem EVE-PV01 überein – das ist ein wichtiger Konsistenztest.
</details>

### Übung A3 – Szenarien lesen
Reiter 3: **Schätze**, welches der sechs Szenarien für das Beispielportfolio am schlimmsten ist (parallel auf, Steepener, …). Begründe in einem Satz anhand der KR01-Verteilung. Aufdecken, dann erklären: Warum trifft ein Steepener (lange Zinsen ↑) ein Portfolio mit langen Positionen so hart?

<details>
<summary>Lösung A3</summary>
Meist der Parallel-Aufwärtsschock oder der Steepener: Beide erhöhen die langen Zinsen stark (parallel +200 bp; Steepener ≈ +100 bp lang, kurz fällt). Entscheidend ist, *wo* das KR01 liegt (5Y–10Y).
</details>

## 3. Modul B – CSRBB: Credit-Spread-Risiko (Reiter 4)

### Konzept
**CSRBB** ist das Risiko aus Änderungen des Marktpreises für Kreditrisiko – *nicht* erklärt durch IRRBB oder erwartete Ausfälle. Es betrifft Wertpapiere (Corporates, Covered Bonds, Bank-Anleihen). Die EBA-Leitlinien (EBA/GL/2022/14) verlangen die **Messung**, schreiben aber **keine Standardschocks** vor – deshalb sind die Schocks in der App **Annahmen**.

**CS01** ist die Barwertänderung bei +1 bp Spread:
$$CS01 \approx -N \cdot D_{spread} \cdot 0{,}0001$$
Spread-Duration ≈ Restlaufzeit-Duration; höhere Laufzeit → größeres CS01, höheres Rating-Risiko → größerer Schock.

### Übung B1 – Größenordnung
Ein 10-jähriger Bond, Nominal 100 Mio. €, Spread-Duration ≈ 8,5.

1. **Schätze** CS01 in € je bp.
2. Berechne aus der Formel. 3. Vergleiche mit der Tabelle im Reiter 4 (Zeile A / 10Y, andere Nominalhöhe).

<details>
<summary>Lösung B1</summary>
CS01 ≈ −100 Mio. · 8,5 · 0,0001 = **−85.000 € je bp**. In der App weicht der Wert leicht ab (Kupon, Diskontierung).
</details>

### Übung B2 – Vorher/Nachher mit Konvexität
Stelle das Szenario „Stress (2×)“ ein. **Schätze**: Ist der volle ΔPV größer oder kleiner als CS01 × Schock (linear)? Aufdecken (KPI „davon Konvexität“).

<details>
<summary>Lösung B2</summary>
Der Verlust ist kleiner als linear (Konvexität ist positiv: Der Preis fällt unterproportional). Je größer der Schock, desto größer die Differenz. Lineare Näherungen überschätzen Verluste bei großen Schocks.
</details>

### Übung B3 – Was ist eigentlich der Treiber?
Welche Zeilen tragen den größten Anteil am ΔPV: hohe Ratings mit viel Volumen oder BB mit wenig Volumen? **Schätze** Reihenfolge der Ratings nach ΔPV, dann Diagramm ansehen. Setze danach den BB-Schock auf 0 – wie ändert sich das Ergebnis?

<details>
<summary>Lösung B3</summary>
BBB/A tragen wegen Volumen × Schock den Großteil; BB ist wegen kleinen Volumens und hoher Schocks dennoch relevant. Konzentrationen in niedrigen Ratings sind der klassische CSRBB-Treiber.
</details>

## 4. Modul C – ΔEVE und ΔNII (Reiter 5)

### Konzept
- **EVE (Economic Value of Equity)** = Barwert der Aktiva − Barwert der Passiva, **ohne Eigenkapital**. Gemessen wird die **Barwertänderung** unter sechs Schocks.
- **NII (Net Interest Income)** = Zinsertrag − Zinsaufwand. **ΔNII (12M, konstante Bilanz)** zeigt, wie sich die Erträge im nächsten Jahr ändern, wenn Positionen auslaufen und zu neuen Zinsen ersetzt werden.
- **Ausreißertest (SOT):** EVE-Verlust im schlechtesten der sechs Szenarien > **15 % des Tier-1-Kapitals** (Art. 98 (5) CRD); NII-Verlust in den zwei Parallelszenarien über der NII-Schwelle (in der App 5 % T1 voreingestellt – Schwelle änderbar, bitte im Rechtstext der Delegierten VO (EU) 2024/856 gegenprüfen).

**Merkregel:** Zu viele langlaufende Festzins-Aktiva, finanziert kurz → EVE sinkt bei steigenden Zinsen. Zu viele variable Aktiva → NII sinkt bei fallenden Zinsen.

**Einlagen (NMD):** Sicht- und Spareinlagen haben keine feste Laufzeit. Man modelliert einen **Kernanteil** mit Ø-Laufzeit **höchstens 5 Jahre** (EBA/GL/2022/14). Die Annahme ist oft der größte Hebel im ganzen Modell.

### Übung C1 – Vorzeichen von ΔEVE (Schätzen vor Aufdecken)
Beispielbuch (Reiter 5, Tabelle „Bankbuch“): **Schätze** ΔEVE im Parallelschock **+200 bp**: Vorzeichen, Größe in % von Tier 1 (150 Mio. €). Nutze die Karte „Erst schätzen, dann aufdecken“ im Reiter.

<details>
<summary>Lösung C1</summary>
Negativ (Stand 03.12.2026: ca. −22 Mio. € ≈ −14,6 % T1 – knapp unter der 15-%-Grenze). Grund: Festzins-Kredite und Anleihen (Aktiva, längere Duration) verlieren mehr Barwert als Passiva. Die NMD-Kernlaufzeit puffert das.
</details>

### Übung C2 – Hebel NMD
Setze bei den Sichteinlagen die Ø-Laufzeit von 5 auf 1 Jahr. **Schätze** zuerst: Ändert sich ΔEVE im Aufwärtsschock zum Besseren oder Schlechteren? Um etwa wie viel? Aufdecken.

<details>
<summary>Lösung C2</summary>
Schlechter: Die Passiva werden kürzer, ihr Barwert sinkt bei höheren Zinsen kaum noch und fängt den Verlust der Aktiva nicht mehr auf. Stand 03.12.2026: ΔEVE parallel auf ca. −41 Mio. € (≈ −27 % T1) – der Test kippt auf „Ausreißer“. Lehre: Modellannahmen zu Einlagen verändern das Aufsichtsergebnis stark – sie müssen begründet und validiert sein.
</details>

### Übung C3 – EVE und NII widersprechen sich
Vergleiche beim Parallelschock auf/ab die Vorzeichen von ΔEVE und ΔNII. **Schätze** vorab: Haben beide dasselbe Vorzeichen? Erkläre den Unterschied mit „Barwert vs. Ertrag“.

<details>
<summary>Lösung C3</summary>
Nach unten: ΔEVE positiv (Aktiva gewinnen Barwert), ΔNII negativ (variable Aktiva werfen weniger ab, Einlagenzinsen sind bei 0 nach unten begrenzt). Beide Kennzahlen sind nötig; keine ersetzt die andere.
</details>

### Übung C4 – SOT-Check
Setze Tier 1 auf 120 Mio. € (Eingabefeld). **Schätze**, ob der Test dann bestanden wird. Aufdecken, dann rückwärts rechnen: Welches Tier 1 wäre die Grenze für das Beispiel (ΔEVE_worst / 15 %)?

<details>
<summary>Lösung C4</summary>
Bei ΔEVE ≈ −22 Mio. ist die Grenze ≈ 22 / 0,15 ≈ 146 Mio. €. Mit 120 Mio. € ist es ein **Ausreißer** (≈ −18 %).
</details>

## 5. Modul D – Prognose-Backtest (Reiter 6)

### Konzept
Kann man die Zinskurve prognostizieren? Wir testen **Out-of-sample** mit echten EZB-Monatsendwerten (2004–heute), expandierendem Trainingsfenster (≥ 60 Monate) und vergleichen:

- **Random Walk (RW):** Prognose = heutiger Zins. Sehr starker Benchmark.
- **Nelson-Siegel (NS):** Kurve = drei Faktoren (Niveau, Steigung, Krümmung):
$$y(\tau) = \beta_0 + \beta_1\tfrac{1-e^{-\lambda\tau}}{\lambda\tau} + \beta_2\Big(\tfrac{1-e^{-\lambda\tau}}{\lambda\tau}-e^{-\lambda\tau}\Big)$$
- **Dynamisches NS (Diebold-Li):** Die drei β werden je Monat geschätzt und per **AR(1)** fortgeschrieben.
- **Svensson-AR(1):** dasselbe mit den vier EZB-β des Svensson-Modells.

**Fehlermaß:** RMSE in Basispunkten je Laufzeit und Horizont. Ein Verhältnis RMSE(Modell)/RMSE(RW) **< 1** heißt: Das Modell schlägt den Random Walk.

### Übung D1 – Was schlägt den Random Walk?
**Schätze** vor dem Blick auf Reiter 6: Schlägt das dynamische NS den Random Walk bei 12 Monaten Horizont? (ja/nein, um wie viel Prozent?) Aufdecken.

<details>
<summary>Lösung D1</summary>
In dieser Stichprobe (Stand 03.12.2026) **nein**: Das Verhältnis liegt über 1 (DNS-AR(1) ca. 1,3 bei 12 M.). Der AR(1)-Mittelwert wird stark von der Niedrigzinsphase 2009–2021 geprägt und liegt nach der Zinswende 2022 systematisch daneben. Ehrliche Erkenntnis: Der Random Walk ist schwer zu schlagen.
</details>

### Übung D2 – Stichprobenabhängigkeit
Stelle „Auswertung ab 2022“ ein. **Schätze**, ob sich das Ranking der Modelle ändert, dann prüfe. Warum ist die Aussage „Modell X ist besser“ nur für eine Periode gültig?

<details>
<summary>Lösung D2</summary>
Das Ranking bleibt hier gleich (RW vorn), aber die Abstände ändern sich deutlich (DNS-AR(1) bei 12 M.: ca. 1,33 insgesamt, ca. 1,16 ab 2022; der RMSE des RW selbst steigt am kurzen Ende von ca. 98 auf ca. 183 bp). Das Ergebnis hängt von der Periode (Regimewechsel) ab; wenige unabhängige Beobachtungen bei langen Horizonten (überlappende Fenster, n kleiner als es scheint) machen Unterschiede statistisch unsicher. Daher: nie ein einzelnes Backtest-Ergebnis als Beweis nutzen.
</details>

### Übung D3 – Welche Laufzeit ist am schwersten?
**Schätze**: Bei welchen Laufzeiten ist der RMSE (12 M.) am größten – kurz oder lang? Aufdecken und begründen (Tipp: Geldpolitik wirkt am kurzen Ende).

<details>
<summary>Lösung D3</summary>
Das kurze Ende (3M–1Y) hat den höchsten RMSE (gesamte Stichprobe: ca. 98 bp bei 3M gegen ca. 76 bp bei 30Y; ab 2022 ca. 183 gegen 77 bp), weil die EZB-Leitzinsen 2022–2023 stark stiegen. Lange Zinsen bewegen sich weniger.
</details>

## 6. Mischübungen (Interleaving)

Die folgenden Aufgaben **mischen die Module bewusst**. Das fühlt sich schwerer an als Block-Üben – genau das ist der Lerneffekt, weil du jedes Mal erst erkennen musst, *welches* Werkzeug passt.

### M1 – Welches Werkzeug?
Ordne zu, ob KR01, CS01, ΔEVE, ΔNII oder Backtest-RMSE die richtige Kennzahl ist:

a) „Wie viel verlieren wir, wenn der 5Y-Zins um 10 bp steigt?“
b) „Was passiert mit unseren Erträgen 2027, wenn die EZB um 100 bp senkt?“
c) „Unsere BBB-Anleihen weiten sich um 80 bp aus.“
d) „Besteht die Bank den Aufsichtstest?“
e) „Hat unser Prognosemodell einen Mehrwert?“

<details>
<summary>Lösung M1</summary>
a) KR01 (5Y) · b) ΔNII · c) CS01/ΔPV im CSRBB-Reiter · d) ΔEVE/Tier 1 und ΔNII/Tier 1 (SOT) · e) RMSE-Verhältnis zum Random Walk.
</details>

### M2 – Eine Geschichte, drei Zahlen
Die EZB senkt die Zinsen, gleichzeitig weiten sich Spreads. **Schätze** die Vorzeichen für: (1) ΔPV Staatsanleihebestand, (2) ΔPV Corporate-Bestand, (3) ΔNII. Prüfe mit passenden Szenarien (Parallel ab in Reiter 3/5, Spread-Ausweitung in Reiter 4).

<details>
<summary>Lösung M2</summary>
(1) positiv (Zinsen ↓), (2) gemischt: Zinseffekt positiv, Spread-Effekt negativ – Netto hängt von Duration und Schockgröße ab, (3) bei variablen Aktiva negativ. Lehre: Risikotreiber getrennt messen und danach addieren.
</details>

### M3 – Plausibilitätscheck (Fehler finden)
Ein Kollege meldet: „PV01 des Portfolios +45.000 €, ΔEVE im Parallelschock-auf positiv, obwohl wir lange Festzins-Aktiva haben.“ Finde drei mögliche Fehlerquellen (Vorzeichenkonvention, Einheiten, EK im EVE, Floor, falsche Richtung der Schocks, NMD).

<details>
<summary>Lösung M3</summary>
Mögliche Ursachen: Vorzeichenkonvention vertauscht (KR01 Long positiv geführt), bp ↔ % verwechselt, Eigenkapital in EVE mitgezählt, NMD zu lang (Laufzeit > 5 Jahre) oder Passiva übersehen. Erst die Konvention prüfen, dann Einheiten, dann Annahmen.
</details>

## 7. Typische Fehler und Faustregeln

- **bp, % und Dezimal:** 1 bp = 0,01 % = 0,0001. Vor jeder Rechnung Einheit prüfen.
- **Vorzeichen:** Long = KR01 negativ. Immer erst Vorzeichen schätzen, dann Betrag.
- **Linear vs. voll bewertet:** Bei großen Schocks (±200 bp) ist die lineare Näherung ungenau.
- **EVE ≠ NII:** Barwert vs. Ertrag, andere Zeithorizonte, andere Treiber.
- **Beispieldaten ≠ Realität:** Alle Portfolios in der App sind synthetisch.
- **Ein Backtest ist kein Beweis:** Periode, Stichprobe und Fenster beeinflussen jedes Ergebnis.

## 8. Kalibrierungslog

**Zweck:** Du lernst, deine eigene Treffsicherheit einzuschätzen (Metakognition). Das schützt vor Über- und Unterschätzung.

In den Reitern 4 und 5 (Karte „🎯 Erst schätzen, dann aufdecken“) speichert die App deine Tipps lokal im Browser (kein Server) und zeigt **Trefferquote Vorzeichen** und **Größenordnung ±50 %**. Zusätzlich für die Übungen hier auf Papier oder in Excel:

| Datum | Übung | Mein Tipp | Ergebnis | Vorzeichen ✓/✗ | Größenordnung ✓/✗ | Was hat mich in die Irre geführt? |
|---|---|---|---|---|---|---|
| | | | | | | |

**Auswertung nach 2 Wochen (5 Minuten):**
1. Wie oft lag das Vorzeichen richtig? (Ziel: > 90 %)
2. Liegst du systematisch zu hoch oder zu niedrig?
3. Welches Modul hat die meisten Fehlschätzungen? → dort Konzept noch einmal lesen und die Übung nach 3 Tagen wiederholen (**Wiederholung mit Abstand**).

## 9. Lernplan über drei Termine

| Termin | Inhalt |
|---|---|
| 1 (Tag 1) | Module A + B, Kalibrierungslog beginnen |
| 2 (nach 2–3 Tagen) | Wiederholung A1/B1 **aus dem Gedächtnis**, dann Modul C |
| 3 (nach 1 Woche) | Modul D, Mischübungen M1–M3, Log auswerten |

## 10. Quellen und Grenzen

- **EZB:** Euro area yield curves (AAA, Svensson), Datensatz YC – https://data.ecb.europa.eu/data/datasets/YC
- **EBA/GL/2018/02** (IRRBB) Anhang III und **EBA/GL/2022/14** (IRRBB und CSRBB); **Delegierte VO (EU) 2024/856**; **Art. 98 (5) CRD**.
- **Diebold, F. X. / Li, C. (2006):** *Forecasting the term structure of government bond yields*, Journal of Econometrics 130.
- **Grenzen:** Staatskurve statt Swapkurve; synthetisches Bankbuch; keine Optionalitäten; NMD-Annahmen vereinfacht; CSRBB-Schocks sind Annahmen. Die App ist eine Lern- und Rechenhilfe, kein Meldewesen.
