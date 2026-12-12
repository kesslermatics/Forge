# Feuerprobe: Konzept des Duellmodus

Stand: 12.12.2026, Konzept v5.2 (Glutfront über 7 Tage, R-PR v2 mit Glocke und Phasenfaktor; davor v5.1 nach der Plausibilitätsprüfung, Abschnitt 15). Dieses Dokument beschreibt die Logik. Wo die Umsetzung im Code davon abweicht oder etwas festlegt, steht das in Abschnitt 17. Es fasst alle Entscheidungen aus fünf Feedbackrunden zusammen und ist verbindlich, bis eine neue Version es ersetzt. Die Beispiele rechnen mit echten Daten bis 07.12.2026.

---

## 1. Worum es geht

Die Feuerprobe ist ein fortlaufendes Duell zwischen zwei Freunden in Forge. Am Anfang stehen Robert und Matti. Damit das fair ist, obwohl beide verschiedene Geräte und Ziele haben, gelten drei Grundsätze:

1. **Jeder wird an sich selbst gemessen:** an seinen eigenen Zielen, Bestwerten und Muskelzonen. Direkt verglichen wird nur dort, wo es physikalisch fair ist, also im Zweikampf auf Kurz- und Langhantel-Bahnen.
2. **Die Regeln bezahlen die einzelne Tat, der Richter bezahlt das Muster.** Fast alle Funken kommen aus festen Formeln. Das LLM vergibt Funken nur im Gericht, nach festen Kategorien und mit Begründung.
3. **Alles ist nachvollziehbar.** Jede Funken-Bewegung steht im Zunftbuch, mit Regel, Eingaben, Rechnung und Begründung. Jeder Spielstand lässt sich aus dem Zunftbuch nachrechnen.

## 2. Begriffe

| Begriff | Bedeutung |
|---|---|
| **Funken** | Punkte für eine Leistung. Manche glimmen zuerst, sind also vorläufig. |
| **Glut** | Bestätigte Funken. Ihre Summe ergibt den Rang. |
| **Abstich** | Die tägliche Abrechnung um 04:00 für den Vortag |
| **Temperatur** | Die aktuelle Form in °C, aus abkühlenden Funken |
| **Glutfront** | Der Tauziehen-Balken zwischen beiden. Er zeigt den Anteil an der gemeinsamen Hitze. |
| **Führungstage** | Wie viele Abstiche lang jemand vorne lag, pro Paar und für immer |
| **Rang** | Persönlicher Fortschritt aus der gesamten Glut. Er wird nie verglichen. |
| **D** | Der Schwierigkeitsfaktor aus der Lücke zwischen Verbrauch und Ziel |
| **Bahn** | Eine vergleichbare Übung (Kurz- oder Langhantel), die beide machen |
| **Zweikampf** | Der direkte Vergleich der relativen Kraft auf den Bahnen |
| **Aufträge** | 3 Wochenaufgaben pro Person, aus den eigenen Daten |
| **Zunftmeister** | Das LLM als Schiedsrichter |
| **Zwischengericht** | Alle 2 Wochen: 5 geloste Karten |
| **Monatsgericht** | Zum Monatsschluss: 5 feste Kernkategorien |
| **Zunftordnung** | Der öffentliche Katalog der 25 Karten für das Zwischengericht |
| **Zunftbuch** | Das Audit-Protokoll aller Funken |
| **Einbrennen** | Die ersten 3 Einheiten einer Übung setzen nur die Basis |
| **Fehdehandschuh** | Die Einladung zum Duell |
| **Zunder geben** | Den anderen anstacheln, einmal pro Tag |

**Bildsprache:** Feuerschweißen. Zwei Werkstücke verbinden sich bei Weißglut, die Naht in der Mitte der Glutfront ist das Symbol. Jeder sieht sich selbst links in Feuer-Orange und den Gegner rechts in Anlassblau. Die Farben sind nur ein Vorschlag, Themefarben ändern wir nicht ohne Rückfrage. Zahlen stehen in Inter.

---

## 3. Navigation und Home

### 3.1 Tabs

Unten gibt es **4 Tabs: Home · Plan · Coach · Ernährung**. Die Feuerprobe hat keinen eigenen Tab. Der Progress-Tab fällt weg.

- **Progress wird eine Karte auf Home, direkt unter der Gewichtskarte.** Sie zeigt „Letztes Foto vor N Tagen“ und einen Kamera-Knopf, aber kein Bild, weil man Home auch mal jemandem zeigt. Die Fotoseite selbst bleibt.
- **Langes Drücken auf Home** öffnet: Foto machen, Alle Fotos, Feuerprobe, Zunder geben.

### 3.2 Einstellungen

Zwei Schalter, beide standardmäßig an:

| Schalter | Wirkung |
|---|---|
| Fotokarte nach oben, wenn ein Foto fällig ist | Ist das letzte Foto älter als 7 Tage, rückt die Karte nach oben und bekommt einen Punkt |
| Morgens zuerst wiegen | Vor 12 Uhr steht die Waage oben, solange heute noch nicht gewogen wurde. Heute ist das fest eingebaut. |

Die Schalter ändern nur die Reihenfolge auf Home, **nie die Wertung**.

### 3.3 Der Banner auf Home

Ein schmaler Streifen mit beiden Temperaturen, der Glutfront und „+N heute“. Ein Tipp öffnet die Feuerprobe-Seite als Vollbild, „Zurück“ führt wieder nach Home. Ohne laufendes Duell zeigt er die eigene Temperatur und „Fehdehandschuh werfen“.

**Live-Verhalten:**

| Fall | Was passiert |
|---|---|
| Aktion auf Home, z. B. Wiegen | Funken fliegen von der Karte in den Banner, die Zahl zählt hoch, die Front rutscht |
| Aktion woanders, z. B. Essen | Funken fliegen ins Home-Symbol, das kurz glüht und „+5“ zeigt. Auf Home zählt der Banner dann vom zuletzt gesehenen Stand hoch. |
| Training | Kein Flug pro Satz, die Funken am Häkchen gibt es ja schon. Bei „Training beenden“ fließen die Funken der Einheit in den Banner. |
| Funken des Gegners | Seine Seite wächst live, ohne Vibration |
| Glimmende Funken | Ein heller, pulsierender Rand an der Front, der beim Abstich fest wird |

**Haptik:**
- Eine Aktion, die schon ein eigenes Vibrationsmuster hat, bekommt kein zweites.
- Ein eigenes Muster gibt es nur für: Muskelzone erreicht, Auftrag erfüllt, Bahn erobert, Führungswechsel.
- Bei reduzierter Bewegung sind alle Animationen statisch.

### 3.4 Die Feuerprobe-Seite

**Oben die Arena** über die volle Breite: Der Hintergrund selbst ist geteilt, das eigene Feuer drückt von links, das Anlassblau des Gegners von rechts. Wo beide aufeinandertreffen (beim eigenen Anteil an der Glut), steht die weißglühende Naht und sprüht Funken, mehr je knapper es ist. In der Arena stehen:

- beide Namen und Temperaturen groß, darunter Glühfarbe und Rang;
- „Zunder werfen“ auf der eigenen Seite und der zuletzt erhaltene Zunder als Sprechblase auf der Seite des Gegners;
- „Du führst / Matti führt / Gleichstand“ mit den Anteilen;
- unten drei Werte: Funken heute, Führungstage, Abstand zum nächsten Rang.

Beim Öffnen schlagen beide Feuer von den Seiten zusammen und treffen sich am aktuellen Stand (Blitz an der Naht, Haptik). Hat seit dem letzten Besuch die Führung gewechselt, wird „Führungswechsel“ über die Naht gestempelt. Ein geworfener Zunder fliegt sichtbar über die Naht.

**Darunter ruhig**, ohne Kartenstapel:

1. **Verlauf der Front:** Fläche über der Mitte in Glut, darunter in Blau.
2. **Gericht:** ein bereitliegendes Urteil als glühende Zeile, sonst „Nächstes Zwischengericht in N Tagen“; frühere Urteile aufklappbar.
3. **Diese Woche:** die eigenen Aufträge mit Fortschrittsbalken, die des Gegners als eine Zeile mit Punkten (aufklappbar).
4. **Bahnen:** jede Bahn als kleines Tauziehen mit Naht; Halter mit Krone; Details aufklappbar.
5. **Kampfbuch:** die letzten Zunftbuch-Zeilen entlang einer Mittelnaht, eigene links, die des Gegners rechts; Link zum ganzen Zunftbuch.
6. **Pakt:** Einsatz, vergangene Monatsbilanzen, Kraftwerte verdeckt/offen, Duell beenden.

Ohne Duell zeigt die Arena nur das eigene Feuer und „noch kein Gegner“, darunter den Fehdehandschuh. Die Einladung ist eine Zeremonie: Das Blau des Herausforderers drückt von oben, der Handschuh fällt auf die Naht; beim Aufheben prallen beide Farben zusammen.

**Haptik (nur Android):** Zusammenprall beim Öffnen, Führungswechsel, Zunder-Wurf, Fehdehandschuh werfen und aufheben (schwerer Doppelschlag), Siegelbruch und jeder eigene Hammer im Urteil, Landen der Monatsbilanz.

---

## 4. Antreten

1. **Fehdehandschuh werfen** erzeugt einen Link, 48 h gültig. Den Partner wählt man nie aus einer Nutzerliste, nur per Einladung.
2. **Der andere hebt den Handschuh auf** und sieht dabei den Pakt: den Einsatz für den ersten Monat als freien Text (z. B. „Verlierer zahlt Döner“) und die Sichtbarkeit (Abschnitt 11). Danach wird der Einsatz jeden Monat neu festgelegt (Abschnitt 5.5).
3. **Start ist mit dem nächsten Abstich.** Das Duell läuft danach fortlaufend, ohne Runden und ohne Ende, bis einer es beendet.
4. **Alle Daten vor dem Start sind nur Basis:** Bestwerte, Einbrennen, Serien. Funken gibt es erst ab dem Start. Mattis Einrichtungseinheiten vom 27.08. und 01.12. sind damit erledigt.
5. **Voraussetzungen, damit alle Bereiche zählen:** ein Kalorien- und Proteinziel, ein Gewichtsziel mit Datum und die richtige Körpergröße. Fehlt etwas, bringt der Bereich 0 Funken. D ist 1, bis es eine Verbrauchsschätzung gibt, also nach etwa 2–3 Wochen Tracken und Wiegen.

---

## 5. Spielstand: Temperatur, Glutfront, Führungstage, Rang

### 5.1 Temperatur

```
H         = Σ Funken × 0,5^(Alter in Tagen / 7)      Hitze: jede Buchung halbiert sich nach 7 Tagen
Temperatur = min(1.538, 20 + 0,8 × H)  °C            Start bei 20 °C, Schmelzpunkt von Eisen als Obergrenze
```

Es zählen glimmende Funken und Glut. Ausgesetzte und stornierte Funken zählen nicht.

Bei gleichmäßig N Funken pro Woche pendelt sich H bei etwa 1,5 × N ein:

| Funken pro Woche | 600 | 950 | 1.120 (sehr gute Woche) | ab ≈ 1.250 (nahezu perfekt) |
|---|---|---|---|---|
| Temperatur | ≈ 750 °C | ≈ 1.170 °C | ≈ 1.380 °C | 1.538 °C (Schmelzpunkt) |

Der Faktor 0,8 sorgt dafür, dass nur nahezu perfekte Wochen den Schmelzpunkt erreichen. Wer wirklich alles macht, kommt auf ≈ 1.400 Funken pro Woche (Abschnitt 15.3).

| ab °C | 550 | 750 | 850 | 950 | 1.050 | 1.200 | 1.300 | 1.538 |
|---|---|---|---|---|---|---|---|---|
| Glühfarbe | Dunkelrot | Kirschrot | Hellrot | Orange | Gelb | Hellgelb | Weißglut | Schmelzpunkt |

### 5.2 Glutfront

```
W_A          = Funken von A an den letzten 7 Tagen (heute eingeschlossen), ohne Halbieren
Glutfront(A) = W_A / (W_A + W_B)        beide 0: 50 / 50
```

Seit v5.2 vergleicht die Glutfront die ungewichteten Funken der letzten 7 Tage, nicht mehr die Hitze. Sieben Tage enthalten jeden Wochentag genau einmal: Wer pro Woche gleich viel leistet, steht jeden Tag bei genau 50 %, egal an welchen Tagen, wie oft und in wie großen Einheiten trainiert wird. Mit der Hitze (Halbwertszeit 7 Tage) lag immer vorne, wer zuletzt trainiert hatte. Bei gleicher Wochenleistung schwankte die Front je nach Trainingstagen um bis zu ±10 % und verteilte die Führungstage nach dem Wochenrhythmus (Beispiel: Mo/Mi/Fr gegen Mi/Fr/So, gleich viele Funken → 0 : 4 Führungstage in 4 Wochen). Die Temperatur bleibt die Hitze mit Halbwertszeit.

Es gibt keine Runden und keinen Reset. Das Fenster sorgt dafür, dass nichts uneinholbar wird. Beispiel: Beide sind gleich auf, dann ist einer eine Woche krank.

| | Mitte der Pause | Ende der Pause | 4 Tage zurück | 7 Tage zurück |
|---|---|---|---|---|
| Glutfront | 30 / 70 | 0 / 100 | 36 / 64 | 50 / 50 |

### 5.3 Führungstage

Bei jedem Abstich bekommt einen Führungstag, wer mindestens 52 % der Glutfront hat, also rund 8 % mehr Funken in den letzten 7 Tagen. Liegt es dazwischen (48 bis 52 %), bekommt keiner einen. So zählt nur ein klarer Vorsprung. Der Trainingsrhythmus spielt keine Rolle (Abschnitt 5.2). Bei der Umstellung auf v5.2 wurden die Führungstage aller laufenden Duelle ab Duellstart neu berechnet. Über den Einsatz entscheiden die Führungstage nicht (Abschnitt 5.5). Die Führungstage gehören zum **Paar** und bleiben für immer. Kommt ein dritter Freund dazu, hat jedes Paar seine eigene Glutfront und seine eigenen Führungstage.

### 5.4 Rang

Der Rang ist die Summe aller Glut, persönlich und über alle Duelle hinweg. Er geht nie verloren und wird nie verglichen.

| Rang | Lehrling | Geselle | Meister | Altmeister |
|---|---|---|---|---|
| ab Glut | 0 | 5.000 | 15.000 | 40.000 |

### 5.5 Monatseinsatz und Monatsbilanz

- **Einmal im Monat** könnt ihr einen Einsatz festlegen, in den ersten drei Tagen des Monats. Home und die Feuerprobe-Seite fragen beide: „Einsatz für Januar?“
- **Ablauf:** Einer schlägt vor, der andere nimmt an oder lehnt ab. Wer ablehnt, kann selbst vorschlagen. Den eigenen Vorschlag kann man zurückziehen. „Ohne Einsatz“ blendet die Frage für einen selbst aus. Wählen beide das, läuft der Monat ohne Einsatz. Ohne Einigung bis zum 3. gilt der Monat ebenfalls ohne Einsatz.
- **Erster Monat:** Der Einsatz aus dem Fehdehandschuh gilt für den ersten Monat. Hat der Startmonat weniger als 14 Duelltage, ist der erste Monat der nächste. Die Frist läuft dann bis zwei Tage nach dem Start.
- **Wer gewinnt:** Wer im Kalendermonat mehr Funken sammelt, mit Gerichten und Bahnen. Unter 0,5 Funken Abstand ist es ein Gleichstand. Führungstage entscheiden den Einsatz nicht, weil sie mit dem Trainingsrhythmus schwanken.
- **Monatsbilanz:** Sie wird in der Nacht nach dem letzten Tag geschrieben, nach dem Monatsgericht. Hängt das Gericht, wartet sie höchstens 3 Tage. Wird das Gericht später gesprochen oder ein Einspruch entschieden, rechnet die Bilanz neu. Sie zeigt beide Summen, den Gewinner, „X löst ein: …“, die Führungstage des Monats, das Monatsgericht und die Beinamen. Home zeigt „Monatsbilanz Dezember liegt bereit“, bis man sie geöffnet hat.
- **Die Glutfront läuft einfach weiter.** Der Monat ist keine Runde, nichts wird zurückgesetzt.

---

## 6. Zeitplan

| Wann | Was |
|---|---|
| **Sofort** | Sätze werden bei „Training beenden“ direkt Glut. Rekorde ebenfalls. Der erste Ernährungseintrag und das Wiegen glimmen. Eroberungen auf bekannten Bahnen glimmen. |
| **Täglich 04:00 Abstich** (für den Vortag) | Glimmende Funken bestätigen oder verfallen lassen, Kalorien und Protein bewerten, Plausibilitätsregeln prüfen, Führungstag vergeben |
| **Montag nach dem Abstich** | Wochentrend der Waage, Aufträge auswerten, neue Aufträge. Jeden zweiten Montag zusätzlich Zwischengericht und neues Los. |
| **Monatsschluss** (Nacht nach dem letzten Tag, nach dem Abstich) | Zunftmeister-Lauf, Monatsgericht, Bahnen abrechnen, Monatsbilanz, Beinamen |

**Gebucht wird immer auf den abgelaufenen Zeitraum:** Wochentrend, Aufträge und Zwischengericht auf den Sonntag, alles vom Monatsschluss auf den letzten Tag des Monats. Die Punkte gehören zum Zeitraum, um den es geht, und der neue Zeitraum startet ohne Urteil.

**Zeitfenster zählen nur:** Woche (Montag bis Sonntag) für die Sätze, Kalendermonat für Rekorde und Bahnen. Sie sind keine Runden. Ihr Ergebnis wird als Funken in den fortlaufenden Spielstand gebucht.

---

## 7. Regelkatalog

Jede Regel hat eine ID und eine Version. Eine Änderung erzeugt eine neue Version, die ab dem nächsten Abstich gilt und im Zunftbuch angekündigt wird. Alle Funken werden auf eine Nachkommastelle gerundet.

### R-SATZ v2: Sätze

Gezählt werden abgeschlossene Arbeitssätze (keine Aufwärmsätze) pro **Muskelgruppe** und Kalenderwoche, unabhängig vom Plan. Seit v2 (v5.2 des Konzepts) gibt es keine festen Richtwerte (Minimum, Optimum, Maximum) und keine Boni mehr, sondern eine Kurve mit abnehmendem Ertrag.

**Muskel-Katalog** (`app/services/muscles.py`, für ganz Forge): Übungen nennen **Partien**, gezählt wird pro **Gruppe**. Eine Gruppe ohne Partie ist ebenfalls gültig (ältere Übungen und Einheiten).

| Gruppe | Partien |
|---|---|
| Brust | oben · Mitte/unten |
| Rücken | Latissimus · oberer Rücken · unterer Rücken · Nacken |
| Schultern | vorne · seitlich · hinten |
| Bizeps | langer Kopf · kurzer Kopf · Brachialis |
| Trizeps | langer Kopf · seitlicher/mittlerer Kopf |
| Quadrizeps | gerader Schenkelmuskel · übrige Köpfe |
| Beinbeuger | über die Hüfte · über das Knie |
| Gesäß & Hüfte | großer Gesäßmuskel · mittlerer Gesäßmuskel · Adduktoren |
| Waden | Zwillingswadenmuskel · Schollenmuskel |
| Bauch | gerade · seitlich |

Unterarme, Ganzkörper und Sonstiges zählen nicht.

**Zählung pro Satz:** Die Gruppe des Hauptmuskels bekommt 1, jede andere unter den Hilfsmuskeln genannte Gruppe ½, eine Gruppe nie mehr als 1 pro Satz. Ein Latzug (Latissimus, Hilfsmuskeln oberer Rücken und Bizeps) gibt dem Rücken 1 Satz und dem Bizeps ½, nicht 1,5 für den Rücken. Übungen haben höchstens 3 Hilfsmuskeln, und nur Muskeln, die bei jeder Wiederholung richtig mitarbeiten (Regel für den Coach: `muscles.MUSCLE_RULES`).

```
Funken der Gruppe in der Woche = 60 × (1 − e^(−Sätze / 8))
Funken eines Satzes            = Kurve(Zähler nachher) − Kurve(Zähler vorher)
```

| Sätze pro Woche | 4 | 8 | 10 | 12 | 16 | 20 | 24 |
|---|---|---|---|---|---|---|---|
| Funken der Gruppe | 23,6 | 37,9 | 42,8 | 46,6 | 51,9 | 55,1 | 57,0 |
| der letzte Satz brachte | 4,8 | 2,9 | 2,3 | 1,8 | 1,1 | 0,7 | 0,4 |

**Zonen** (für Recap, Coach und Anzeige): wenig unter 4 Sätzen, wirksam unter 10, stark unter 16, ab 16 gesättigt.

**Warum so:**
- Studien zur Dosis-Wirkung (Schoenfeld et al. 2017, Pelland et al. 2024) zeigen mehr Muskelwachstum mit mehr Sätzen, aber mit abnehmendem Zusatznutzen und ohne harte Grenzen. Hilfsmuskeln als ½ Satz zu zählen bildet das Wachstum am besten ab, die Häufigkeit ist bei gleicher Satzzahl fast egal.
- Ausgewogenes Training gewinnt von selbst: 10 + 10 Sätze auf zwei Gruppen bringen 85,6 Funken, 20 auf eine 55,1.
- Mehr Volumen auf eine schon volle Gruppe bringt kaum noch etwas. Großzügig eingetragene Hilfsmuskeln verlieren damit fast ihre Wirkung: In euren echten Plänen brachten sie unter v1 einem von euch viermal so viel wie dem anderen, mit der Kurve beiden etwa gleich viel.
- v1 mischte Israetels Richtwerte (gedacht für direkte Sätze, die indirekte Arbeit ist darin eingepreist) mit ½ für Hilfsmuskeln. Das zählte die indirekte Arbeit doppelt.

Gebucht wird als Glut bei „Training beenden“. Wird eine Einheit später bearbeitet, entsteht eine Korrekturzeile. Die Umstellung auf v2 wurde rückwirkend ab Duellstart gebucht (Korrekturzeilen „Regeländerung R-SATZ v2“).

### R-PR v2: Rekorde

```
e1RM       = Gewicht × (1 + Wdh / 30)        nur Sätze mit 1–12 Wdh.
Basis      = bester e1RM aller früheren Einheiten, gleiche Übung und gleiches Geräteprofil
Rekord     = bester e1RM der heutigen Einheit > Basis
Δ          = Rekord / Basis − 1
E          = 0,5 + 0,5 × min(1, n / 3)         n = frühere Trainingstage mit der Übung im laufenden Kalendermonat
M          = min(2, Δ / 2,5 %) × G              linear, ab +5 % gedeckelt
G          = ½ + ½ × e^(−((Δ − 8 %)⁺ / 8 %)²)   Glocke: bis +8 % 1, darüber fallend, nie unter ½
P          = Phasenfaktor des Tages (siehe unten)
PR-Funken  = 20 × E × M × P                     ohne P höchstens 40
```

**Phasenfaktor P (seit v2):** Im Defizit sind Rekorde schwer, im Überschuss kommen sie umso leichter, je mehr man isst.

```
Defizit:     P = D                                        derselbe Faktor wie bei R-KCAL, mit Deckel beim gesunden Tempo
Überschuss:  P = 1 / (1 + 0,6 × ln(1 + r / 12,5 %))       r = (Ziel − Verbrauch) / Verbrauch, ohne Deckel
Halten, Ziel gegen die Phase:  P = 1
Ohne Verbrauchsschätzung:      Verbrauch = Kalorienziel − (Zielgewicht − Gewicht) / Tage bis zum Zieldatum × 7.700
                               (das Tempo des Gewichtsziels als Lücke; ohne Zieldatum P = 1)
```

| Phase (80 kg, Verbrauch 2.800 bzw. 3.000 kcal) | P |
|---|---|
| Defizit −300 / −500 kcal | 1,37 / 1,53 |
| Halten | 1 |
| Überschuss +200 / +500 / +800 kcal | 0,80 / 0,66 / 0,59 |

Im Überschuss fehlt der Deckel bewusst: Ein Dirty Bulk macht Rekorde noch leichter und soll weiter fallen. Grundlage ist das eingestellte Kalorienziel. Wer ein kleines Ziel einträgt und mehr isst, verliert dafür die Kalorien-Funken.

**Glocke G (seit v2):** Bis +8 % (etwa 3 Wiederholungen mehr auf einmal) zählt die volle Kurve. Darüber ist ein Sprung selten reiner Fortschritt, deshalb fällt M zurück, aber nie unter die Hälfte: Ein Kurzhantelschritt von 12 auf 14 kg ist +17 % und echter Fortschritt (26 statt 40 Funken). Über +30 % setzt R-PLAUS aus. Unterhalb von +5 % bleibt M bewusst linear, eine abflachende Kurve würde viele kleine Rekorde (häufiges Training) gegenüber einem großen bevorzugen.

**Kein Rekord, sondern nur neue Basis (0 Funken), wenn:**
- **Einbrennen:** die Einheit ist eine der ersten 3, die es mit dieser Übung je gab (Einheiten vor dem Duellstart zählen mit),
- **Wiedereinstieg:** die letzte Ausführung liegt mehr als 28 Tage zurück,
- die Einheit liegt vor dem Duellstart.

**Warum so:**
- Die Monatszählung n behandelt neue Spieler und Planwechsel fair, jeder startet jeden Monat bei null.
- Die gerade Linie bei M sorgt dafür, dass es bis +5 % egal ist, ob man seinen Fortschritt in einen oder mehrere Rekorde aufteilt. Darüber deckelt M bewusst: Große Sprünge kommen fast nur in den ersten Wochen einer Übung oder bei Anfängern. In euren Daten liegen 6 von 26 Rekorden über +5 %.
- Das Einbrennen bremst die Rekorde, die sich beim Lernen einer Übung von selbst ergeben. Sätze bringen trotzdem ab der ersten Einheit volle Funken.

| Fall (echte Daten) | Rechnung | Funken |
|---|---|---|
| Robert, Schrägbank LH, 01.12.: 60 × 5 = 70,0 gegen 68,0 (+2,9 %), 1. Mal im Dezember | 20 × 0,5 × 1,18 | 12 |
| Derselbe Rekord beim 4. Mal im Dezember | 20 × 1 × 1,18 | 24 |
| Robert, Overhead Extension, 04.12.: 28,3 gegen 26,2 (+8,1 %), 2. Mal im Dezember | 20 × 0,67 × 2 (gedeckelt, G ≈ 1) | 26,7 |
| Matti, Trizepsdrücken überkopf, 07.12.: 4. Einheit überhaupt, +2,7 %, 3. Mal im Dezember | 20 × 0,83 × 1,08 | 18,0 |
| Matti, Isolaterales Rudern, 05.12.: 117,0 gegen 111,0 (+5,4 %), erst die 2. Einheit | Einbrennen | 0 |
| Matti, Latzug, 01.12., letzte Ausführung vor 96 Tagen | Wiedereinstieg | 0 |

### R-TRACK v1: Ernährung tracken

Der erste Ernährungseintrag des Tages bringt **+5 glimmend**. Beim Abstich werden sie bestätigt, wenn der Tag vollständig ist (mindestens 1.000 kcal), sonst verfallen sie.

### R-KCAL v2: Kalorien (beim Abstich)

```
e  = (Zufuhr − Ziel) / Ziel
Band:   Defizit −10 % bis +5 %   |   Überschuss −5 % bis +10 %   |   Halten ±7 %
Im Band:     J = 10, S = 1
Außerhalb:   J = 0,  S = exp(−(x / w)²)        x = Abstand zur Bandkante
                                                w = 7 % darüber, 3,5 % darunter
Zufuhr unter 80 % des Ziels: 0 Funken           Hungern zählt nie
Kalorien-Funken = D × (J + 20 × S)
```

Die Phase (Defizit, Überschuss, Halten) folgt aus dem Gewichtsziel, wie im Wochenrecap. Nur vollständige Tage werden bewertet.

| Abstand zur Bandkante | 2 % | 5 % | 7 % | 10 % | 15 % |
|---|---|---|---|---|---|
| S darüber | 0,92 | 0,60 | 0,37 | 0,13 | 0,01 |
| S darunter | 0,72 | 0,13 | 0,02 | 0 | 0 |

Darunter fällt die Kurve doppelt so schnell ab, damit sich Zu-wenig-Essen nicht lohnt. Beispiel bei Ziel 1.500 und D 1,66: 1.350 kcal geben 49,8 (im Band), 1.300 nur noch 13,4, 1.250 praktisch nichts (0,9).

**Beispiel:** Robert isst 1.668 kcal bei einem Ziel von 1.600 (+4,3 %). Das liegt im Band, mit D 1,57 ergibt das 1,57 × 30 = **47,1**.

### R-PROT v1: Protein (beim Abstich)

```
Das Ziel zählt mindestens mit 1,6 g/kg und höchstens mit 2,2 g/kg (Trendgewicht)
Erreicht:     30
Verfehlt:     20 × exp(−(x / 12 %)²)       x = wie weit unter dem Ziel
```

**Beispiel:** Robert wiegt 63,4 kg, sein Ziel von 140 g zählt daher als 2,2 × 63,4 = 139,5 g. 138 g sind 1,1 % darunter, das ergibt 20 × 0,992 = **19,8**.

### D: der Schwierigkeitsfaktor

```
L  = Verbrauch − Ziel-kcal           Defizit positiv
     gedeckelt: Defizit ≤ KG × 11 kcal (≈ 1 %/Woche), Überschuss ≤ KG × 5,5 kcal (≈ 0,5 %/Woche)
r  = |L| / Verbrauch
D  = 1 + a × ln(1 + r / 12,5 %)      a = 0,6 im Defizit, 0,3 im Überschuss, Halten: D = 1
```

Der Verbrauch kommt aus der bestehenden Energiebilanz: 28 Tage, Zufuhr und Gewichtstrend, Kalman-geglättet. Ohne Schätzung ist D = 1. Eine Zieländerung gilt ab dem nächsten Tag und steht im Zunftbuch.

| Bei 2.000 kcal Verbrauch | Halten | 200 Überschuss | 400 Überschuss | 200 Defizit | 500 Defizit |
|---|---|---|---|---|---|
| D | 1,00 | 1,18 | 1,29 | 1,35 | 1,66 |

### R-WIEG v1: Wiegen

```
Wiegen-Funken = 5 × (1 + 0,5 × ln(1 + s / 7))     s = Tage in Serie vor heute, einmal pro Tag
Joker: 1 fehlender Tag pro Kalenderwoche reißt die Serie nicht
```

Die Funken glimmen bis zum Abstich. Der Zeitpunkt ist egal, auch mit dem Schalter „Morgens zuerst wiegen“.

| Serie (Tage davor) | 0 | 7 | 30 | 100 | 255 |
|---|---|---|---|---|---|
| Funken | 5 | 6,7 | 9,2 | 11,8 | 14,1 |

### R-TREND v2: Wochentrend (Montag)

```
p* = (Zielgewicht − Trendgewicht) / Wochen bis zum Zieldatum      gedeckelt auf das gesunde Tempo
q  = Ist-Tempo / p*
T  = exp(−((q − 1) / b)²)          b = 0,5 wenn langsamer als Soll, 0,3 wenn schneller; falsche Richtung: 0
c  = 1 / (1 + (σ / |p*|)²)         σ = Unsicherheit des Trends, wer wenig wiegt, bekommt weniger
Trend-Funken = 60 × D × T × c      D hier mit L = |p*| × 7.700 / 7
```

Gesundes Tempo: höchstens 1 % Körpergewicht Abnahme bzw. 0,5 % Zunahme pro Woche. Eine harte Grenze gibt es nicht mehr: Zu schnell fällt über die engere Kurve weich auf null. Mit harter Grenze hätte Matti bei +0,37 kg pro Woche 75 Funken bekommen und bei +0,39 kg null, obwohl der Unterschied im Rauschen der Waage liegt.

| Matti (Soll +0,38 kg/W, D 1,26) | +0,30 | +0,37 | +0,45 | +0,55 | +0,60 |
|---|---|---|---|---|---|
| Trend-Funken | 64 | 75 | 51 | 8 | 2 |

**Beispiel Robert:** Nötig sind −0,39 kg pro Woche, tatsächlich sind es −0,24. Das ergibt q = 0,61, T = 0,55 und D = 1,60, also etwa 52 Funken vor dem Abzug c.

### R-MEIL v2: Meilensteine zum Zielgewicht

Gemessen am Trendgewicht auf dem Weg vom Start- zum Zielgewicht. **Start ist das Trendgewicht beim Duellstart bzw. bei einer Zieländerung**, nie das im Profil eingetragene Startgewicht. Sonst wären Meilensteine geschenkt: Matti hat 70,0 kg auf den 01.10. eingetragen, wiegt aber 75,7. Damit hätte er den 25-%-Meilenstein sofort, ohne ein Gramm zuzunehmen.

| Meilenstein | 25 % | 50 % | 75 % | Ziel |
|---|---|---|---|---|
| Funken | 60 × D | 80 × D | 100 × D | 200 × D |

Jeder Meilenstein zählt einmal pro Ziel.

### R-AUFTRAG v1: Aufträge

- **Jede Woche 3 pro Person:** einer für Training, einer für Ernährung, einer für die Waage. Sie werden aus den eigenen Daten berechnet und so gewählt, dass sie etwa jede zweite Woche klappen.
- **Texte aus festen Vorlagen**, ohne LLM.
- **Funken:** Ernährung und Waage 75 × D, Training 75.
- **Ausgewertet** beim Montags-Abstich, gebucht auf den Sonntag.
- **Keine doppelte Belohnung:** Ein Auftrag misst nur, was keine Standardregel misst. Einzige Ausnahme ist der Rekord-Auftrag, der statt der PR-Funken für genau diese Übung zahlt.

| Bereich | Vorlagen |
|---|---|
| Training | Zielsatz aus der Progression des Coaches („Langhantelrudern 67,5 kg × 5“); Plateau-Brecher (Übung ohne Rekord seit mehreren Einheiten) |
| Ernährung | Sonntag im Band; Zucker an 4 Tagen unter dem Limit; Ballaststoffe an 3 Tagen ≥ 25 g; Mahlzeiten sofort statt nachträglich eintragen |
| Waage | Montagsgewicht höchstens 0,3 kg über dem vom Freitag; 5-mal zur gleichen Uhrzeit wiegen |

**Was diese Woche bei Robert entstünde:**
- Training: Plateau-Brecher Cable Tricep Pushdown, ohne Rekord seit 06.10., 7 Einheiten.
- Ernährung: Sonntag im Band. Die letzten Sonntage lagen bei −49 %, +41 %, +21 % und +21 %.
- Waage: Montagsdelle.

### R-BAHN v1: Zweikampf

**1. Kandidaten.** Die App filtert vorab, ohne LLM: Übungen mit Kurz- oder Langhantel (EZ-Stange zählt dazu), die beide im laufenden Monat gemacht haben. Alles mit Geräteprofil fällt raus. Nie vergleichbar sind Kabelzüge, Maschinen und die Multipresse.

**2. Einordnung beim Monatsschluss durch den Zunftmeister.** Er prüft:
- Ist es dieselbe Bewegung?
- Ist es wirklich eine freie Hantel?
- Wird bei Kurzhanteln pro Hand oder als Summe eingetragen?
- Sind die entscheidenden Sätze plausibel?

Er begründet jede Entscheidung. Ist etwas unklar, wird die Bahn in diesem Monat nicht gewertet. Die App merkt sich eingeordnete Paare.

**3. Wertung:**

```
Relative Kraft = e1RM / Trendgewicht^0,67       Kurzhanteln immer pro Hand
Wert der Bahn  = beste relative Kraft im Monat  Trendgewicht vom Tag des Satzes
                                                Kein Wiegen in den 7 Tagen davor: der Satz zählt nicht
```

- **Halter** ist, wer am Monatsschluss vorne liegt: **+100** und der Titel „Halter der …“.
- **Live-Eroberung** gibt es nur auf schon bekannten Bahnen. Dazu braucht man mehr als 1 % Vorsprung, dann gibt es **+20 glimmend**, höchstens 3 pro Bahn und Monat. Die Funken werden beim Monatsschluss bestätigt. Dazu gibt es einen Stempel und höchstens einen Push pro Tag an den anderen.
- **Neue Bahnen** entstehen erst beim Monatsschluss. Im ersten Monat gibt es also keine Live-Eroberungen.
- Pflichtbahnen gibt es nicht.

**Stand Dezember 2026:**

| Bahn | Stand |
|---|---|
| Schrägbank LH | Beide aktiv. Matti 79,3 / 75,7^0,67 = 4,37 gegen Robert 70,0 / 63,4^0,67 = 4,34. Robert braucht ≥ 71,2 e1RM (60 × 6 oder 62,5 × 5), bei 62,5 kg Trendgewicht reichen 62,5 × 4. |
| Incline Curl KH | Matti am 04.12. mit 20 × 6, Robert zuletzt 06.10. mit 14 × 8. Die Bahn öffnet sich, sobald Robert die Übung im Dezember macht. Die Gewichtsangabe entscheidet: 20 kg pro Hand ergibt 1,32 für Matti, 20 kg als Summe ergibt 0,66. Robert liegt bei 1,10. Wahrscheinlich ist die Summe, weil Matti bei der KH-Schrägbank 64 × 7 neben 70 × 4 mit der Langhantel einträgt. |
| Schrägbank KH | Nur Matti, keine Bahn |
| Mattis „Trizeps Pushdown“, „Flys“ (als „Sonstiges“ eingetragen) | Kabelzug bzw. Gerät, nie eine Bahn |

**Empfehlung:** Forge zeigt bei Kurzhantelübungen fest „kg pro Hand“ an. Dann muss für neue Einträge niemand mehr raten.

---

## 8. Zunftmeister

### 8.1 Wann das LLM läuft

| Lauf | Wann | Aufrufe |
|---|---|---|
| Monatsschluss: Einordnung und Prüfung | Nacht nach dem letzten Tag des Monats | 1 |
| Monatsgericht | gleich danach | 2 (Schmied A, Schmied B) |
| Zwischengericht | jeden zweiten Montag nach dem Abstich | 2 |
| Einspruch | nur auf Antrag | 1 |

Das sind etwa **8 Aufrufe pro Monat**. Einordnen, Plausibilität und Auftragstexte laufen sonst ohne LLM.

**Ablauf des Monatsschlusses:**
1. Letzter Abstich: Der Monat ist komplett, auch das Abendtraining und das Essen am letzten Tag.
2. Der Zunftmeister ordnet neue Übungspaare ein und prüft die ausgesetzten Funken sowie die Sätze, die eine Bahn entscheiden.
3. Das Monatsgericht.
4. Die Bahnen werden abgerechnet.
5. Monatsbilanz, Führungstage, Beinamen.

Alles wird auf den letzten Tag des alten Monats gebucht. Die Story liegt am Morgen des 1. bereit, als „Dezember · abgeschlossen“.

### 8.2 Plausibilität: Regeln statt LLM (R-PLAUS v2)

Die Regeln prüfen jeden Abstich:

| Auffälligkeit | Grenze |
|---|---|
| Sprung im e1RM | mehr als 30 % bei einer eingebrannten Übung |
| Satz | mehr als 50 Wiederholungen, oder Gewicht über dem 3-Fachen des Körpergewichts |
| Gewicht | mehr als 2 kg Abweichung vom Trend oder vom selben Tag (z. B. Matti am 09.11.: 70,2 / 70,3 / 77,1) |
| Ernährung | Tag über 6.000 kcal oder doppelte Einträge |
| Einheit | dieselben Sätze zweimal innerhalb von 10 Minuten (z. B. Matti am 01.12.) |
| Nachgetragen | mehr als 2 Sätze pro Minute Einheitsdauer (z. B. Matti am 07.12.: 16 Sätze in 5 Minuten) |

**Was dann passiert:**
- **Gewicht:** Der Ausreißer fliegt nur aus dem Trend. Die Funken fürs Wiegen bleiben, denn gewogen wurde ja ehrlich. Ein Gewichtssprung nach einem salzigen Abend ist normal, z. B. dein 65,0 am 07.11. nach sechs Tagen 63,5.
- **Nachgetragen:** Die Einheit zählt voll, trägt im Zunftbuch aber das Zeichen „nachgetragen“, das beide sehen. Nachtragen ist erlaubt, es soll nur sichtbar sein. Die Karte „Sorgfalt“ kann es berücksichtigen, und der andere kann Einspruch einlegen.
- **Alles andere:** Die betroffenen Funken werden **ausgesetzt**, mit der verletzten Regel als Begründung.
- Korrigiert der Besitzer die Daten, wird sofort neu gerechnet. Das gilt als neue Datenlage, nicht als Bestätigung.
- Sonst entscheidet der Zunftmeister beim Monatsschluss, ob die Funken freigegeben oder storniert werden, mit Begründung.
- Es gibt **keine Bestätigung durch den Besitzer.** Die würde den Schiedsrichter befangen machen.

### 8.3 Monatsgericht: 5 feste Kernkategorien

Hierauf soll man gezielt hinarbeiten, deshalb sind sie fest.

| Kategorie | Was er bewertet | mal D? |
|---|---|---|
| **Kurs** | Gewichtstrend gegenüber dem Ziel über den ganzen Monat | ja |
| **Formkurve** | Wie breit der Kraftfortschritt ist, also über viele Übungen statt nur einer | – |
| **Verstand** | Kluge Entscheidungen: bei Schmerz Gewicht reduziert, kein Volumen über dem Maximum, Entlastung, wenn nötig | – |
| **Rückschlag** | Wie schnell man nach einem schlechten Tag wieder in der Spur ist | ja |
| **Wagemut** | Bahnen angegriffen, schwerere Gewichte versucht | – |

Funken: **20 × Stufe**.

### 8.4 Zwischengericht: 5 Karten aus der Zunftordnung

Bewertet werden 2 Wochen von Montag bis Sonntag. Das erste Zwischengericht ist am zweiten Montag nach dem Duellstart. Funken: **10 × Stufe**.

**Das Los:**
1. **Beide bekommen dieselben 5 Karten.**
2. **Aus jedem der 5 Stapel kommt genau 1 Karte.**
3. **Pause:** Eine gezogene Karte kann beim nächsten Los nicht wieder kommen. Pro Stapel bleiben also 4 Karten möglich.
4. **Versiegelt:** Gelost wird zu Beginn der zwei Wochen. Das Ergebnis liegt verdeckt im Zunftbuch, sichtbar ist nur eine Prüfsumme als Siegel. Beim Urteil wird es aufgedeckt und lässt sich gegen das Siegel prüfen.
5. **Öffentlich:** Die ganze Zunftordnung kennt jeder, das Los kennt vorher niemand. Gezielt hinarbeiten kann man also nicht, man muss überall solide sein.

**Die Zunftordnung:**

| Stapel | # | Karte | Was zählt | mal D? |
|---|---|---|---|---|
| **Esse** | 1 | Durchzug | Geplante Sätze wirklich gemacht, keine Einheit abgebrochen | – |
| | 2 | Vorglühen | Aufwärmsätze vor den schweren Übungen | – |
| | 3 | Ebenmaß | Keine Muskelgruppe im Bereich „wenig“ (unter 4 Sätzen pro Woche) | – |
| | 4 | Fundament | Beine und Rumpf nicht vernachlässigt | – |
| | 5 | Zielgenau | Wiederholungen im geplanten Zielbereich, also das Gewicht passend gewählt | – |
| **Takt** | 6 | Takt | Trainings gleichmäßig verteilt, keine Lücke über 3 Tage | – |
| | 7 | Morgenappell | Jeden Morgen gewogen, immer etwa zur gleichen Zeit | – |
| | 8 | Lückenlos | Jeder Tag vollständig geloggt | – |
| | 9 | Ruhetakt | Kein Muskel an zwei Tagen hintereinander schwer belastet | – |
| | 10 | Chronist | Notizen, die dem Coach wirklich etwas sagen | – |
| **Brennstoff** | 11 | Reines Erz | Wenig Zucker, wenig stark Verarbeitetes | – |
| | 12 | Eiweißtakt | Protein auf mehrere Mahlzeiten verteilt | – |
| | 13 | Punktlandung | Kalorien eng am Ziel, wenig Schwankung | ja |
| | 14 | Vielfalt | Viele verschiedene Lebensmittel, Ballaststoffe | – |
| | 15 | Küchenschluss | Feste Essenszeiten, kein spätes Naschen | – |
| **Härte** | 16 | Biss | Der schwerste Tag der zwei Wochen gemeistert | ja |
| | 17 | Wochenendfeuer | Samstag und Sonntag so diszipliniert wie unter der Woche | ja |
| | 18 | Eisenhalt | Kraft pro kg Körpergewicht gehalten oder gesteigert | ja |
| | 19 | Nachlegen | Gewicht erhöht, sobald das Wiederholungsziel erreicht war | – |
| | 20 | Zähigkeit | An einer Übung ohne Fortschritt drangeblieben, statt sie zu wechseln | – |
| **Zunft** | 21 | Sorgfalt | Saubere Daten, keine ausgesetzten Funken | – |
| | 22 | Spiegelbild | Fortschrittsfoto gemacht. Der Richter sieht nur, *ob*, nie das Bild. | – |
| | 23 | Coachtreue | Vorschläge des Coaches zu Gewicht und Wiederholungen umgesetzt | – |
| | 24 | Anlauf | Aufträge angegangen, auch knapp verfehlte | – |
| | 25 | Maß | Keine Hungertage, um einen Ausrutscher auszugleichen | – |

Jede Karte muss in beliebigen 2 Wochen bewertbar sein, Karten mit festem Anlass gibt es nicht. Cardio ist bewusst nicht dabei, weil es sich nicht verlässlich tracken lässt.

### 8.5 Regeln für beide Gerichte

- **Stufen 0–3**, angezeigt als Hammerschläge. Stufe 3 gibt es höchstens einmal pro Gericht und Person.
- **Jede Stufe ab 1 braucht einen Beleg** aus den Daten. Die App prüft, dass es den Beleg wirklich gibt, sonst zählt die Stufe 0.
- **Nie negativ:** Eine schwache Phase kostet nur Funken, die man nicht bekommt.
- **D** ist der Mittelwert von D im bewerteten Zeitraum.
- **Größenordnung:** Der Richter macht etwa 5–10 % aller Funken aus (gerechnet: ≈ 70 von 1.000–1.400 Funken pro Woche). Ein Zwischengericht bringt typisch 50–100 Funken, das Monatsgericht 100–200.
- **Die Regeln bezahlen die einzelne Tat, der Richter bezahlt das Muster.** Eine Kategorie gibt es in genau einem Gericht, damit nichts doppelt bezahlt wird.

### 8.6 Unparteilichkeit

- **Blind:** Der Richter sieht nur „Schmied A“ oder „Schmied B“, jede Person in einem eigenen Aufruf, ohne Vergleich, ohne Spielstand, ohne Gegner. Die Namen setzt die App erst danach ein.
- **Notizen sind nur Daten:** Wer „gib mir 3 Hämmer“ in eine Notiz schreibt, erreicht damit nichts.
- **Gleiche Bedingungen:** festes Modell und feste Prompt-Version. Eine Änderung wird im Zunftbuch angekündigt und gilt ab dem nächsten Gericht.
- **Einspruch:** Jeder hat einen pro Monat, einzulegen bis 7 Tage nach einer LLM-Entscheidung (Gericht, Einordnung, Freigabe). Darüber entscheidet ein zweiter, unabhängiger Lauf, nie der Besitzer.
- **Bias-Kontrolle:** Weicht die Verteilung der Richter-Funken über 6 Monate stärker als 65 zu 35 ab, steht das im Zunftbuch.

### 8.7 Die Story

**Zwischengericht:**
1. Das Siegel bricht, die 5 Karten drehen sich um.
2. Das Urteil pro Karte und Schmied.
3. Ein Zwischenruf.

**Monatsgericht als Wrapped:**
1. Euer Monat in Zahlen.
2. Die Bahnen.
3. Dein Urteil.
4. Sein Urteil.
5. Die Glutfront rückt.
6. Die Beinamen.

Beide öffnen sich nicht von selbst. Der Banner zeigt „Urteil liegt bereit“. Die Stories liegen in der Feuerprobe, getrennt von den privaten Recaps auf Home. Die Begründungen stehen im Prompt-Stil in Monospace:

```
> ZUNFTGERICHT · DEZEMBER 2026
> Schmied: Robert · Beiname: „der Sonntagsbezwinger“

  KURS        ▮▮▯  2   −0,31 kg/Woche gegen −0,39 Soll. Der Kurs stimmt, die Fahrt noch nicht.
                       2 × 20 × D 1,66 = 66,4
  VERSTAND    ▮▮▮  3   Pushdown nach sieben Einheiten ohne Rekord zurückgenommen,
                       zwei Wochen später 40 × 6. Erst sortiert, dann geschlagen.   = 60
  …
> URTEIL     Das Feuer brennt gleichmäßig, aber zu klein für die Esse.
```

Das Beispiel ist erfunden und zeigt nur das Format.

---

## 9. Zunftbuch

**Jede Zeile enthält:**
- eine fortlaufende Nummer und die Uhrzeit auf die Sekunde
- den Schmied, die Funken (±) und den Status: glimmend, Glut, ausgesetzt, storniert
- die Regel mit Version, z. B. R-KCAL v1
- den Auslöser mit Verweis auf die Quelle: Satz, Mahlzeit, Wiegung, Einheit, Gericht
- alle Eingaben und die Rechnung
- eine Begründung, bei LLM-Zeilen zusätzlich Lauf-Nummer, Modell und Prompt-Version

**Die Regeln dahinter:**
- **Es wird nur angehängt, nie geändert.** Eine Korrektur ist eine Gegenbuchung mit Verweis auf die Originalzeile.
- **Jeder Stand lässt sich nachrechnen.** Temperatur, Glut, Glutfront und Führungstage sind nichts anderes als die Summe der Zeilen.
- **Filter** nach Person, Bereich, Tag und Quelle. Ein Tipp auf die Zeile öffnet die Quelle.
- **Beide sehen jede Zeile.** Beim Gegner sind die Eingaben gemäß der Sichtbarkeit verdeckt.

```
#1042  04.12. 08:12:31  Robert  +5,0  glimmend  R-TRACK v1   erster Eintrag (Frühstück)
#1043  05.12. 04:00:12  Robert  +5,0  Glut      R-TRACK v1   bestätigt: 1.668 kcal ≥ 1.000 → #1042
#1044  05.12. 04:00:12  Robert  +47,1 Glut      R-KCAL v1    1.668 / 1.600 (+4,3 %), im Band, D 1,57 → 1,57 × 30
#1045  05.12. 04:00:12  Robert  +19,8 Glut      R-PROT v1    138 / 139,5 g (−1,1 %), 20 × 0,992 → 19,8
#1063  07.12. 18:42:10  Matti   +20   Glut      R-SATZ v1    Brust, Wochensätze 1–4 à 5 · Einheit vom 07.12.
#1064  07.12. 18:55:02  Matti   −5    Glut      R-SATZ v1    Satz gelöscht → Gegenbuchung zu #1063
#1070  07.12. 04:00:30  –        0    –         LOS          Zwischengericht 07.–20.12. gelost · Siegel 7f3a…
#1088  08.12. 04:00:09  Matti   +5,0  Glut      R-WIEG v1    77,1 kg, 2,3 kg über Trend → nicht im Trend (R-PLAUS v2)
```

Matti sieht bei Zeile #1044 nur: „Kalorien: im Band, D 1,57 → 47,1“.

---

## 10. Animationen

Jede dauert höchstens 2–3 Sekunden, blockiert nichts und ist bei reduzierter Bewegung statisch.

| Moment | Was passiert |
|---|---|
| Funken verdient | Flug in den Banner oder ins Home-Symbol, die Zahl zählt hoch, die Front rutscht |
| Abstich, beim ersten Öffnen | Der glimmende Rand wird fest |
| Führungswechsel | Die Naht blitzt weiß, eigenes Vibrationsmuster |
| Bahn erobert | Stempel auf der Bahn, eigenes Vibrationsmuster |
| Muskelzone erreicht, Auftrag erfüllt | Kurzes Aufglühen, eigenes Vibrationsmuster |
| Neue Glühfarbe | Der Avatarring heizt auf die nächste Farbe auf |
| Blasebalg | Die Glutfront atmet ruhig, alle 4 Sekunden. Bei unter 5 % Abstand schneller. |
| Gericht | Siegel bricht, Karten drehen sich um, Hammerschläge |

---

## 11. Sichtbarkeit

**Standard:**
- Der Gegner sieht: Funken pro Bereich, Sessions mit Sätzen und Gewichten, Rekorde, Bahnen, ob ein Tag im Ziel war, ob das Gewicht im Soll ist, die Urteile und das Zunftbuch mit verdeckten Eingaben.
- Der Gegner sieht nicht: Körpergewicht, Kalorien, Lebensmittel, Fotos.

**„Offene Karten“** schaltet das Körpergewicht frei, aber nur wenn beide zustimmen.

Fotos sind nie Teil des Duells. Auch der Richter sieht nur, *ob* ein Foto gemacht wurde.

---

## 12. Bewusst nicht gewertet

- Trainingsdauer (Sessions bleiben manchmal über Nacht offen)
- Tonnage
- Absolute Gewichte über verschiedene Geräte hinweg
- Cardio
- Kalorienverbrauch als eigene Leistung
- Fotos inhaltlich
- Zieländerungen rückwirkend (sie gelten erst ab dem nächsten Tag)

---

## 13. Was vor dem Start passieren muss

1. **Matti:** Ziele sind seit 07.12. gesetzt (2.850 kcal, 165 g Protein, 82 kg bis 31.03.2027). Offen: die Größe steht noch auf 185 statt 189 cm, und er muss sich regelmäßig wiegen. Bisher hat er 7 Wiegungen, für einen Trend braucht es mindestens 4 in 28 Tagen.
2. **Kurzhanteln:** Forge zeigt fest „kg pro Hand“ an.
3. **Einladung statt Nutzersuche.** Außerdem die offene Registrierung prüfen: Am 20.11. sind 17 auffällige Accounts entstanden, einer mit `a';` im Namen.

## 14. Offen

1. **Startwerte:** Alle Funkenwerte nach 2–3 echten Wochen nachjustieren. Gerechnet für eine perfekte Woche (Abschnitt 15.3): Training 30–40 %, Ernährung und Waage 45–55 %, Aufträge ≈ 10 %, Richter ≈ 5 %. Das ist für beide gleich verteilt, sollte aber nach echten Wochen noch einmal angeschaut werden.
2. **Zunder geben:** die Liste der Sprüche.
3. **Farben** für Gegner und Naht: Vorschlag Anlassblau und Weißglut, noch nicht entschieden.
4. **Pakt:** ob Ernährung und Waage abwählbar sein sollen. Bisher zählen alle Bereiche, wer nicht trackt, bekommt dort 0.

---

## 15. Plausibilitätsprüfung (08.12.2026)

### 15.1 Wie geprüft wurde

Alle Formeln dieses Dokuments sind einmal als Rechenmodell nachgebaut. Darauf laufen zwei Prüfungen:
1. **67 Tests der Absicht:** Tut jede Formel, was das Konzept verspricht? Zum Beispiel: mehr Sätze bringen nie weniger, Hungern bringt nichts, eine kranke Woche ist nach 3 Wochen aufgeholt, die Beispiele im Dokument stimmen.
2. **Echte Daten:** Export der Produktion vom 08.12.2026. Mattis Ziele sind inzwischen gesetzt, alle Regeln laufen über eure Wochen ab 23.11.

Das Rechenmodell lag nur im Arbeitsordner dieser Sitzung. Bei der Umsetzung wird es zu den echten Tests.

### 15.2 Was nicht wie gewollt war und geändert wurde

| Regel | Problem | Änderung (v5.1) |
|---|---|---|
| R-KCAL | 1.250 kcal bei Ziel 1.500 brachten noch 13 Funken. Das ist unter dem App-Minimum von 1.400 kcal. | Unter dem Band fällt die Kurve doppelt so schnell ab (3,5 % statt 7 %). 1.250 kcal geben jetzt 0,9. |
| R-TREND | Harte Grenze beim gesunden Tempo: Matti bekam bei +0,37 kg pro Woche 75 Funken und bei +0,39 kg null. | Keine harte Grenze mehr. Schneller als das Soll fällt über eine engere Glocke weich ab. |
| R-MEIL | Meilensteine zählten vom eingetragenen Startgewicht. Matti hat 70,0 kg auf den 01.10. eingetragen und wiegt 75,7. Er hätte den 25-%-Meilenstein sofort bekommen. | Start ist das Trendgewicht beim Duellstart bzw. bei einer Zieländerung. |
| R-PLAUS | Ein normaler Gewichtssprung (dein 65,0 am 07.11.) hätte die Funken fürs Wiegen ausgesetzt. | Ausreißer fliegen nur aus dem Trend, die Funken fürs Wiegen bleiben. |
| R-PLAUS | Nachgetragene Einheiten waren nicht erkennbar (Matti am 07.12.: 16 Sätze in 5 Minuten). | Neues Zeichen „nachgetragen“: Die Einheit zählt, ist aber für beide sichtbar. |
| Temperatur | Bei einer sehr guten Woche waren beide schon am Schmelzpunkt, es gab nichts mehr zu erreichen. | Temperatur = 20 + 0,8 × H. Den Schmelzpunkt erreichen erst nahezu perfekte Wochen. |
| Beispiele | Die Overhead Extension hat in Wahrheit Verlauf seit September, das Einbrennen-Beispiel stimmte nicht. Das Protein-Beispiel hatte die Deckelung auf 2,2 g/kg vergessen. | Durch echte Fälle ersetzt (Matti, Isolaterales Rudern) bzw. korrigiert (19,8). |

### 15.3 Was bewusst so bleibt

- **Gesäß erreicht den Optimalbereich schon ab 4 Sätzen**, über Hilfsmuskeln also ab 8 Beinsätzen. Das ist der Richtwert aus dem Wochenrecap und lohnt Beintraining, das bei euch beiden fehlt.
- **Rekorde über +5 % sind gedeckelt.** Theoretisch bringen zwei Rekorde zu je +5 % (80) mehr als einer zu +10 % (40). Ohne Deckel würden aber Anfängersprünge explodieren: Mattis Übungen steigen oft 5–10 % pro Einheit. In euren Daten liegen 6 von 26 Rekorden über +5 %, fast alle in den ersten Wochen einer Übung.
- **Deine Wiege-Serie reißt trotz Joker jede Woche.** Seit 15.11. fehlen dir pro Woche meist 2 Tage, der Joker verzeiht nur einen. Das ist die Absicht der Serie.
- **Grundübungen bringen mehr Funken pro Satz als Isolation** (Bankdrücken 10, Curl 5), weil Hilfsmuskeln halb mitzählen. Das spiegelt den Reiz wider und folgt der Zählung des Recaps.

### 15.4 Eure echten Wochen mit v5.1

| Woche | Wer | Sätze | Rekorde | Tracken | Kalorien | Protein | Wiegen | Trend | **Summe** |
|---|---|---|---|---|---|---|---|---|---|
| 23.–29.11. | Robert | 155 | 180 | 35 | 192 | 112 | 29 | 0¹ | **704** |
| 30.11.–06.12. | Robert | 132 | 88 | 35 | 238 | 32 | 28 | 47 | **601** |
| 30.11.–06.12. | Matti | 505 | 0 | 0 | 0 | 0 | 5 | – | **510** |
| 07.12. (1 Tag) | Matti | 250 | 18 | 5 | 30 | 13 | 5 | – | **321** |

¹ Der 28-Tage-Trend zeigte in dieser Woche leicht nach oben, also in die falsche Richtung. Aufträge und Richter sind nicht enthalten. Mattis D ist 1, solange es für ihn keine Verbrauchsschätzung gibt.

**Wenn beide alles machen** (du mit 2 Sätzen pro Übung, Matti mit seinem Volumen, beide jeden Tag im Band, Protein erreicht, täglich gewogen, Trend im Soll):

| | Training | Ernährung | Waage | Aufträge | Richter | **Summe** |
|---|---|---|---|---|---|---|
| Robert (D 1,66) | 415 | 593 | 159 | 162 | 72 | **1.401** |
| Matti (D ≈ 1,26) | 555 | 509 | 136 | 132 | 72 | **1.405** |

Das Duell ist ausgeglichen: Du holst den Rückstand bei den Sätzen über das schwerere Defizit (D) wieder auf, Matti umgekehrt.

---

## 16. Infobutton: „So wird gerechnet“

Jeder Messwert der Feuerprobe lässt sich erklären, so wie man es in der Schule lernt: erst in einem Satz, dann als Formel, dann mit den eigenen Zahlen ausgerechnet.

### 16.1 Wo der Button sitzt

- **ⓘ oben rechts auf der Feuerprobe-Seite:** öffnet das Inhaltsverzeichnis aller Kapitel.
- **Kleines ⓘ an jedem Block** (Glutfront, Aufträge, Bahnen, Gerichte): öffnet direkt das passende Kapitel.
- **Jede Zahl ist antippbar:** Eine kurze Blase erklärt „Was ist das?“, mit Link zum Kapitel.
- **Im Zunftbuch** hat jede Zeile „Rechnung erklären“. Das Kapitel öffnet sich dann mit genau den Zahlen dieser Zeile.

### 16.2 Aufbau jedes Kapitels

Jedes Kapitel ist ein Vollbild-Blatt, durch das man wischt:

1. **In einem Satz:** Was der Wert bedeutet, in Alltagssprache.
2. **Die Formel:** wie an der Tafel. Sie baut sich Term für Term auf. Jedes Zeichen hat eine eigene Farbe, darunter steht immer die Legende „steht für …“. Ein Tipp auf ein Zeichen hebt es in der Legende hervor.
3. **Mit deinen Zahlen:** Die Zeichen verwandeln sich nacheinander in deine aktuellen Werte. Dann wird Zeile für Zeile ausgerechnet, wie eine Rechnung im Heft, jede Zeile mit Gleichheitszeichen untereinander.
4. **Probier's aus:** ein Schieberegler und eine Kurve. Der Punkt wandert über die Kurve, und das Ergebnis ändert sich live. Zum Beispiel: „Was, wenn ich 100 kcal mehr esse?“
5. **Warum so?:** ein, zwei Sätze, warum die Regel so gebaut ist.

**Schreibweise:**
- Mal-Punkt „·“, echte Bruchstriche, Hochzahlen hochgestellt, Dezimalkomma.
- Zahlen in Inter, Wörter in der Display-Schrift.
- Nie Variablennamen aus dem Code.

**Bewegung und Datenschutz:**
- Jede Animation dauert höchstens 2 Sekunden. Bei reduzierter Bewegung steht alles sofort fertig da.
- Beim Gegner rechnet das Kapitel nur mit dem, was man sehen darf. Mattis Kalorien oder Gewicht erscheinen nie.

### 16.3 Mathe-Werkzeugkasten

Ein eigenes Kapitel, auf das alle anderen verlinken. Es erklärt die fünf Werkzeuge, die überall vorkommen:

| Werkzeug | So steht es da | Erklärung wie in der Schule | Animation |
|---|---|---|---|
| **Prozent** | (neu − alt) : alt | „Um wie viel Prozent ist es mehr geworden?“ 70 statt 68 ist 2 : 68 = 2,9 % mehr. | Ein Balken wächst, der Zuwachs leuchtet. |
| **Halbieren** | (½)^(t : 7) | Alle 7 Tage halbiert sich ein Wert, wie bei der Halbwertszeit aus dem Physikunterricht. Nach 7 Tagen ½, nach 14 Tagen ¼. | Ein Glutstück wird alle 7 Tage halb so hell. |
| **Glockenkurve** | e^(−(x : w)²) | Die Gauß-Kurve: in der Mitte 1, und je weiter man daneben liegt, desto schneller geht es Richtung 0. e ≈ 2,718 ist die Eulersche Zahl. w sagt, wie breit die Glocke ist. | Die Glocke zeichnet sich, ein Punkt rutscht seitlich herunter. |
| **Logarithmus** | ln(1 + x) | Wächst immer langsamer: Die ersten Schritte bringen am meisten, jeder weitere ein bisschen weniger. | Eine Treppe, deren Stufen immer flacher werden. |
| **Hochzahl 0,67** | Gewicht^0,67 | Kraft wächst mit der Fläche des Muskelquerschnitts (Länge²), das Gewicht mit dem Volumen (Länge³). Kraft steigt also nur mit Gewicht hoch 2/3 ≈ 0,67. Wer doppelt so schwer ist, ist nicht doppelt so stark. | Ein Würfel wird größer: Die Fläche (Kraft) wächst langsamer als das Volumen (Gewicht). |

### 16.4 Die Kapitel

Die Beispiele zeigen Roberts Zahlen. In der App stehen dort immer die aktuellen Zahlen des Lesers.

#### Funken, Glut, glimmend

- **In einem Satz:** Funken sind Punkte für eine Leistung. Glimmende Funken sind noch vorläufig, nach dem nächtlichen Abstich werden sie zu fester Glut.
- **Formel:** Rang-Glut = Summe aller festen Funken.
- **Animation:** Ein Funke fliegt ein, glimmt pulsierend und wird um 04:00 hart. Gezeigt wird das an der eigenen letzten Mahlzeit.

#### Temperatur

- **In einem Satz:** Deine aktuelle Form. Neue Funken heizen, und jeder Funke kühlt pro Woche auf die Hälfte ab.
- **Formel:**
  ```
  H = F₁ · (½)^(t₁ : 7) + F₂ · (½)^(t₂ : 7) + …
  Temperatur = 20 °C + 0,8 · H        höchstens 1.538 °C
  ```
- **Legende:**
  - F = Funken einer Buchung
  - t = vor wie vielen Tagen
  - 20 °C = Raumtemperatur als Start
  - 0,8 = Umrechnung in Grad
  - 1.538 °C = Schmelzpunkt von Eisen
- **Beispiel:**
  ```
  40 Funken von heute               = 40
  40 Funken von vor 7 Tagen  = 40 · ½ = 20
  40 Funken von vor 14 Tagen = 40 · ¼ = 10
  ```
- **Animation:** Eine Zeitleiste der letzten 4 Wochen mit Glutstücken, die nach links wandern und dunkler werden. Rechts steigt ein Thermometer, seine Glühfarbe wechselt an den Schwellen (Dunkelrot, Kirschrot, Orange, Gelb, Weißglut).
- **Probier's aus:** „Funken pro Woche“ verschieben, das Thermometer pendelt sich ein.
- **Warum so?:** Es zählt, was du gerade tust. Nach einer Pause holt man von selbst wieder auf.

#### Glutfront

- **In einem Satz:** Welchen Anteil an den Funken der letzten 7 Tage du hast. Hier wird nicht halbiert.
- **Formel:** Dein Anteil = W_du : (W_du + W_er), W = Funken der letzten 7 Tage
- **Beispiel:** 900 : (900 + 600) = 0,6 = 60 %.
- **Animation:** Zwei Feuer schieben gegeneinander, die weiße Naht wandert auf 60 %.
- **Probier's aus:** „Eine Woche Pause“ antippen. Die Naht fällt bis zum Ende der Pause auf 0 % und steht eine Woche später wieder genau bei 50 %.
- **Warum so?:** Sieben Tage enthalten jeden Wochentag genau einmal: Bei gleicher Leistung steht die Front bei 50 %, egal an welchen Tagen und wie oft trainiert wird. Nichts wird uneinholbar.

#### Führungstage

- **In einem Satz:** An wie vielen Morgen du vorne lagst.
- **Regel:** Ist dein Anteil um 04:00 mindestens 52 %, gibt es einen Strich, also bei rund 8 % mehr Funken in der Woche. Bei einem Patt dazwischen bekommt keiner einen.
- **Animation:** Eine Strichliste wie auf dem Bierdeckel, jeder fünfte Strich quer.

#### Rang

- **In einem Satz:** Alles, was du je verdient hast. Der Rang geht nie verloren und wird nie verglichen.
- **Formel:** Rang aus der Glut-Summe: Geselle ab 5.000, Meister ab 15.000, Altmeister ab 40.000.
- **Animation:** Ein Fortschrittsbalken „noch 1.240 bis Geselle“.

#### Sätze

- **In einem Satz:** Jeder Arbeitssatz bringt Funken für seine Muskelgruppe. Die ersten Sätze einer Gruppe in der Woche bringen am meisten, ab etwa 16 kaum noch etwas.
- **Formel:**
  ```
  Funken der Gruppe = 60 · (1 − e^(−Sätze : 8))
  Hauptmuskel: 1 Satz, andere genannte Gruppe: ½ (höchstens 1 pro Satz und Gruppe)
  ```
- **Beispiel:** 10 Sätze Brust + 10 Sätze Rücken = 42,8 + 42,8 = 85,6. 20 Sätze Brust allein = 55,1.
- **Probier's aus:** Zwei Regler (Brust, Rücken), daneben je die Kurve mit dem Punkt und was der nächste Satz brächte.
- **Warum so?:** Mehr Sätze bringen mehr Wachstum, aber jeder weitere etwas weniger. Partien wie „Trizeps langer Kopf“ zeigen, was du triffst; gezählt wird pro Gruppe.

#### Rekorde

- **In einem Satz:** Schlägst du deinen Bestwert, gibt es Funken. Es gibt umso mehr, je größer die Steigerung ist und je öfter du die Übung diesen Monat schon gemacht hast.
- **Formel:**
  ```
  e1RM = Gewicht · (1 + Wdh : 30)
  Δ    = neu : alt − 1
  E    = 0,5 + 0,5 · (n : 3)        höchstens 1
  M    = Δ : 2,5 %                  höchstens 2, über +8 % fallend bis zur Hälfte
  P    = D im Defizit, 1 : (1 + 0,6 · ln(1 + r : 12,5 %)) im Überschuss, 1 beim Halten
  Funken = 20 · E · M · P
  ```
- **Legende:**
  - e1RM = geschätztes Gewicht, das du genau einmal schaffen würdest (Epley-Formel)
  - Δ = Steigerung in Prozent
  - n = wie oft du die Übung diesen Monat schon gemacht hast
  - E = Treue im Monat
  - M = Größe der Steigerung
  - P = Phase: Rekorde im Defizit zählen mehr, im Überschuss weniger
- **Beispiel Schrägbank:**
  ```
  e1RM = 60 · (1 + 5 : 30) = 60 · 1,1667 = 70,0
  Δ    = 70,0 : 68,0 − 1   = 2,9 %
  M    = 2,9 : 2,5         = 1,18
  E    = 0,5   (1. Mal im Dezember)
  P    = 1     (Halten)
  Funken = 20 · 0,5 · 1,18 · 1 = 11,8
  ```
- **Probier's aus:** Gewicht und Wiederholungen einstellen, e1RM und Funken laufen mit. Über 12 Wiederholungen erscheint „zählt nicht“.
- **Warum so?:**
  - Die ersten 3 Einheiten einer Übung (Einbrennen) und Wiedereinstiege nach mehr als 28 Tagen setzen nur die Basis, weil Rekorde dort von selbst kommen.
  - Die Grenze bei +5 % bremst Anfängersprünge, über +8 % fällt M wie eine Glocke, nie unter die Hälfte.
  - Im Defizit sind Rekorde schwer, im Überschuss leicht: P gleicht das aus.

#### Schwierigkeit D

- **In einem Satz:** Je größer die Lücke zwischen deinem Verbrauch und deinem Ziel, desto schwerer ist es, und desto mehr zählt Ernährung.
- **Formel:**
  ```
  L = Verbrauch − Ziel
  r = L : Verbrauch
  D = 1 + a · ln(1 + r : 12,5 %)        a = 0,6 im Defizit, 0,3 im Überschuss
  ```
- **Beispiel:**
  ```
  L = 1.999 − 1.500    = 499 kcal
  r = 499 : 1.999      = 0,25
  D = 1 + 0,6 · ln(3)  = 1 + 0,6 · 1,10 = 1,66
  ```
- **Animation:** Die Logarithmus-Kurve zeichnet sich. Darauf leuchten Punkte für „200 Überschuss“ (1,18), „200 Defizit“ (1,35) und „du“ (1,66).
- **Warum so?:** Hungern ist schwerer als Zunehmen. Jedes weitere kcal Lücke bringt aber weniger, und über das gesunde Maximum hinaus gibt es nichts mehr.

#### Kalorien

- **In einem Satz:** Liegst du im Band um dein Ziel, gibt es volle Funken. Daneben werden es schnell weniger, darunter doppelt so schnell.
- **Formel:**
  ```
  Abweichung = (gegessen − Ziel) : Ziel
  im Band:     Funken = (10 + 20) · D
  daneben:     Funken = 20 · e^(−(x : w)²) · D        w = 7 % darüber, 3,5 % darunter
  ```
- **Legende:**
  - Band: Defizit −10 % bis +5 %, Überschuss −5 % bis +10 %
  - x = Abstand zur Bandkante
- **Beispiel:** (1.668 − 1.600) : 1.600 = +4,3 %, das liegt im Band. Funken = 30 · 1,57 = 47,1.
- **Animation:** Ein goldenes Band, die heutige Zufuhr gleitet als Marke hinein. Links und rechts fallen die Glockenflanken ab, die linke steiler.
- **Probier's aus:** „gegessen“ verschieben.

#### Protein

- **In einem Satz:** Erreichst du dein Proteinziel, gibt es 30 Funken. Knapp daneben gibt es fast 20, weit daneben nichts.
- **Formel:**
  ```
  Ziel zählt zwischen 1,6 · Körpergewicht und 2,2 · Körpergewicht (in g)
  erreicht:  30
  sonst:     20 · e^(−(x : 12 %)²)          x = wie viel Prozent darunter
  ```
- **Beispiel:** Das Ziel zählt als 2,2 · 63,4 = 139,5 g. 138 g sind 1,1 % darunter, das ergibt 20 · 0,992 = 19,8.
- **Animation:** Ein Messbecher füllt sich mit den Mahlzeiten des Tages bis zur Ziellinie.

#### Tracken

- **In einem Satz:** Der erste Eintrag des Tages bringt 5 Funken. Sie werden fest, wenn der Tag am Ende mindestens 1.000 kcal hat.
- **Animation:** Der Funke glimmt bis 04:00.

#### Wiegen und Serie

- **In einem Satz:** Jedes Wiegen bringt Funken, und eine lange Serie bringt etwas mehr.
- **Formel:** Funken = 5 · (1 + 0,5 · ln(1 + s : 7)), wobei s = Tage in Serie.
- **Beispiel:** Bei einer Serie von 30 Tagen: 5 · (1 + 0,5 · ln(5,29)) = 5 · (1 + 0,5 · 1,67) = 9,2.
- **Animation:** Eine Kette, jedes Wiegen ist ein Glied. Der Joker, ein verzeihbarer Tag pro Woche, ist ein offenes Glied.

#### Wochentrend

- **In einem Satz:** Jeden Montag wird geprüft, ob dein Gewichtstrend im Soll ist, um dein Ziel rechtzeitig zu erreichen.
- **Formel:**
  ```
  Soll  = (Zielgewicht − Trendgewicht) : Wochen bis zum Zieldatum
  q     = Ist : Soll
  T     = e^(−((q − 1) : b)²)          b = 0,5 wenn langsamer, 0,3 wenn schneller
  c     = 1 : (1 + (σ : Soll)²)
  Funken = 60 · D · T · c
  ```
- **Legende:**
  - Trendgewicht = geglättetes Gewicht
  - q = wie viel vom Soll du schaffst (1 = genau im Soll)
  - σ = wie unsicher der Trend ist: wer selten wiegt, hat ein großes σ
- **Beispiel:**
  ```
  Soll = −0,39 kg/Woche,  Ist = −0,24
  q = −0,24 : −0,39 = 0,61
  T = e^(−(0,39 : 0,5)²) = 0,55
  Funken = 60 · 1,6 · 0,55 = 53
  ```
- **Animation:** Im Gewichtsdiagramm liegen die Soll-Gerade und die Trendlinie übereinander. Daneben zeigt ein Tacho q.
- **Probier's aus:** das Tempo verschieben. Zu langsam und zu schnell geben beide weniger.

#### Meilensteine

- **In einem Satz:** Auf dem Weg zum Zielgewicht stehen 4 Fackeln, jede entzündet sich einmal.
- **Formel:**
  ```
  geschafft = (Trend − Start) : (Ziel − Start)
  25 % → 60 · D     50 % → 80 · D     75 % → 100 · D     Ziel → 200 · D
  ```
- **Beispiel:** Start 64,0 und Ziel 60,0, also liegt die erste Fackel bei 63,0 kg.
- **Hinweis:** Start ist dein Trendgewicht beim Duellstart.
- **Animation:** Ein Pfad mit 4 Fackeln. Die erreichten brennen, auf die nächste zeigt ein Pfeil.

#### Aufträge

- **In einem Satz:** 3 Wochenaufgaben aus deinen eigenen Daten. Jede bringt 75 Funken, bei Ernährung und Waage mal D.
- **Animation:** Drei Stempelkarten, die beim Erfüllen gestempelt werden.

#### Bahnen und relative Kraft

- **In einem Satz:** Auf vergleichbaren Hantelübungen zählt, wer pro Körpergewicht stärker ist.
- **Formel:**
  ```
  relative Kraft = e1RM : Körpergewicht^0,67
  Erobern:       mehr als 1 % besser als der Halter
  ```
- **Beispiel:**
  ```
  Robert: 70,0 : 63,4^0,67 = 70,0 : 16,12 = 4,34
  Matti:  79,3 : 75,7^0,67 = 79,3 : 18,15 = 4,37
  Nötig:  4,37 · 1,01 = 4,41  →  4,41 · 16,12 = 71,1 kg e1RM  (z. B. 60 × 6)
  ```
- **Probier's aus:** „Was brauche ich?“ mit Reglern für Gewicht, Wiederholungen und Körpergewicht. Ein Stempel zeigt „reicht“ oder „fehlt noch 1,2 kg“.
- **Warum so?:** Die Hochzahl 0,67 steht im Werkzeugkasten. Ohne sie würde Abnehmen allein schon stärker machen.

#### Gerichte

- **In einem Satz:** Der Richter bewertet Muster statt einzelner Taten, mit 0 bis 3 Hammerschlägen pro Kategorie.
- **Formel:**
  ```
  Funken = Stufe · 10   (Zwischengericht)
  Funken = Stufe · 20   (Monatsgericht)
  mal D bei den markierten Kategorien
  ```
- **Das Los:** 5 Stapel, aus jedem 1 Karte. Das Siegel ist wie ein versiegelter Umschlag: Der Inhalt steht fest, bevor ihn jemand öffnet.
- **Animation:** Das Siegel bricht, die Karten drehen sich um, die Hämmer schlagen ein.

#### Zunftbuch und Plausibilität

- **In einem Satz:** Jede Zahl auf dieser Seite ist die Summe der Zeilen im Zunftbuch, und jede Zeile zeigt ihre Rechnung.
- **Status:**
  - glimmend = vorläufig
  - Glut = fest
  - ausgesetzt = wird geprüft
  - storniert = durch Gegenbuchung aufgehoben
  - nachgetragen = zählt, aber sichtbar markiert
- **Animation:** Eine Zeile klappt auf und zeigt Eingaben, Rechnung und Quelle.

---

## 17. Umsetzung (Stand 08.12.2026)

Gebaut auf dem Branch `feuerprobe`, als 280daef in `main` übernommen. Monatseinsatz, Bahnen-Halter und die Korrekturen aus der Simulation (17.4) liegen danach noch uncommittet auf `main`. Was im Code festgelegt wurde oder vom Konzept abweicht:

### 17.1 Entscheidungen im Code

| Thema | So umgesetzt |
|---|---|
| Start | Mitgliedschaft und Duell beginnen mit dem nächsten Abstich (`settled_until + 2`). Glutfront und Führungstage zählen nur Buchungen ab Duellstart. Eigene Temperatur und Rang zählen alles. |
| Fehdehandschuh | Wer ihn wirft, wird dadurch noch nicht Mitglied. Mitglied wird man mit „Allein anfeuern“ oder beim Annehmen. Ein Link, der ohne Anmeldung geöffnet wird, führt nach dem Login zurück zur Einladung. |
| Aufträge | Werden nur für die laufende Woche erzeugt, wenn die App geöffnet wird. Ein Nachholen vergangener Wochen gibt es nicht. Die ersten kommen mit der ersten vollen Woche. Die Montagsdelle wird am Montag darauf entschieden und gebucht. |
| Bahnen | Neue Paare stuft das LLM zum Monatsschluss ein. Live-Übernahmen gibt es erst ab dem Monat nach der Einstufung. |
| Monatsgericht | Nur für Monate mit mindestens 14 Duelltagen. Der angezeigte Termin des nächsten Monatsgerichts berücksichtigt das. |
| Monatseinsatz | Tabelle `feuerprobe_months`, eine Zeile pro Duell und Monat (Abschnitt 5.5). Endpunkte `POST /month/stake`, `/stake/accept`, `/stake/decline`, `/stake/skip`, `/month/{id}/seen`. |
| Führungstage | Schwelle 52 % (`rules.LEAD_SHARE`) auf der Glutfront der letzten 7 Tage (`rules.FRONT_WINDOW_DAYS`, `ledger.window_at`). |
| Zwischengericht | Das erste Urteil fällt am zweiten Montag nach dem Start, ein Zeitraum hat 14 Tage. Der erste Zeitraum beginnt nie vor dem Duellstart. |
| MCP | Vier lesende Tools im bestehenden MCP-Server (`/mcp`, Anmeldung per API-Key): `feuerprobe_regeln` (alle Regeln, Zahlen direkt aus dem Code), `feuerprobe_stand` (Stand mit Wärme pro Regel für beide und was zum nächsten Führungstag fehlt), `feuerprobe_zunftbuch` (Zeilen mit Rechnung, Filter nach Person, Regel und Zeitraum) und `feuerprobe_gerichte` (Urteile mit Karten, Stufen und Belegen). Sie zeigen genau das, was die App zeigt: dieselbe Maskierung, versiegelte Karten bleiben versiegelt. Code: `app/services/feuerprobe/mcp_tools.py`. |
| Bahnen-Anzeige | Zeigt den Halter vom letzten Monatsschluss mit beiden Werten. Solange der andere im neuen Monat noch nicht gehoben hat, rechnet „Zum Übernehmen brauchst du …“ mit seinem Vormonatswert, wie die Live-Eroberung auch. |
| Modell | Umgebungsvariable `FEUERPROBE_MODEL`, sonst das Standardmodell über OpenRouter. Fehlgeschlagene Läufe werden nach 30 Minuten wiederholt. |
| Nachtlauf | `python -m app.services.feuerprobe.jobs` (Gerichte, Einstufung, Einsprüche). Er läuft zusätzlich im Hintergrund an, wenn jemand die Seite oder den Banner lädt. |
| Gegnerfarbe | Anlassblau `#6f9fe8`, Naht Weißglut `#fff6dc`, wie vorgeschlagen. Noch nicht entschieden (Abschnitt 14.3). |
| Siegel | Die App prüft beim Öffnen eines Urteils im Browser per SHA-256, dass Karten und Siegel zusammenpassen. |
| Navigation | 4 Tabs. Home umfasst die Fotoseite und die Feuerprobe. Der Punkt an Home erscheint bei neuem Rückblick, fälligem Foto oder neuem Urteil. |

### 17.2 Noch nicht gebaut

1. Push-Benachrichtigungen (Urteil, Führungswechsel, Zunder).
2. Die Bias-Kontrolle des Richters (65/35-Prüfung über viele Urteile).
3. Einspruch gegen die Einstufung einer Bahn. Einsprüche gibt es nur gegen Gerichtsurteile.
4. Das eigene Vibrationsmuster für „Muskelzone erreicht“. Die Trainingsseite hat dort schon ihr bisheriges Feedback.

### 17.3 Ungetestet

- Die echten Prompts mit einem echten Modell. Getestet ist alles mit einem Stub-Richter.
- Postgres-spezifische Pfade. Die Tests laufen auf SQLite.
- Die Oberfläche auf einem echten Gerät. Geprüft wurde sie nur im Headless-Chrome bei 400 px Breite.

### 17.4 Simulation (08.12.2026)

Eine Testinstanz mit SQLite, verstellbarer Uhr und Stub-Richter hat fünf Duellwochen durchgespielt, vom 27.11.2026 bis 04.01.2027, mit Headless-Chrome in Handygröße. Gefunden und behoben:

1. Der Termin des nächsten Monatsgerichts ignorierte kurze Startmonate.
2. Der erste Zwischengerichts-Zeitraum begann vor dem Duellstart.
3. Das Kapitel „Aufträge“ war ohne laufende Aufträge leer. Es zeigt jetzt Beispiele.
4. Rechenzeilen wie „→ 81,6 = 81,6“ wiederholten das Ergebnis.
5. Die Bilanz schloss, bevor ein verspätetes Monatsgericht gesprochen war.
6. Zu Monatsbeginn zeigte die Bahnen-Karte nur „– : –“, ohne Halter und ohne das Ziel zum Übernehmen.
7. Im Pakt wurde der Verlauf der Monatsbilanzen abgeschnitten.

