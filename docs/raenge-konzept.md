# Ränge pro Übung – Konzept

Stand: 14.12.2026. Entschieden mit Robert und Matti und gebaut (nur Strength Level, keine weiteren Quellen).

## Ziel

Jede Übung, bei der es sicher geht, bekommt einen Rang: wie stark du darin bist, gemessen an anderen Trainierenden deines Geschlechts und Körpergewichts. Der Rang steht während des Trainings direkt an der Übung, Aufstiege feiert die Story nach dem Training. Wer zunimmt, ohne stärker zu werden, steigt ab.

## Datenbasis

- **Normtabellen** von Strength Level (über 46 Mio. gültige Einträge, 287 Übungen): pro Übung, Geschlecht und Körpergewicht fünf Grenzen. Sie liegen bei 5, 20, 50, 80 und 95 % der Trainierenden (Anfänger, Novize, Fortgeschritten, Erfahren, Elite). Wir übernehmen die Tabellen einmalig für die Referenzübungen, für Männer und Frauen, 45 bis 140 kg Körpergewicht in 5-kg-Schritten. Die Tabellen sind Werk von Strength Level; für die private App unkritisch, für eine öffentliche App vorher klären.
- **Kraft:** die beste geschätzte 1RM der letzten 8 Wochen (Epley wie in `records.e1rm`), nur aus Arbeitssätzen mit höchstens 12 Wiederholungen. Darüber wird die Schätzung zu ungenau.
- **Körpergewicht:** Schnitt der letzten 7 Tage aus den Wiege-Einträgen, nie ein einzelner Tag.
- **Langhanteln:** Das Gewicht zählt immer mit Stange (so tracken wir).

## Zuordnung (einmal pro Übung, per LLM)

Beim Anlegen einer Übung und einmalig für alle bestehenden wählt das LLM aus einer festen Liste von etwa 40 Referenzübungen (siehe unten) die passende aus. Es liefert eine Konfidenz mit und schlägt die Lesart „einzeln“ oder „zusammen“ vor. Es schätzt nie Kilogramm: Die Grenzen kommen immer aus den Tabellen.

- **Lang- und Kurzhantel:** bekommen immer einen Rang. Gibt es keine eigene Tabelle, nimmt das LLM die nächstverwandte Bewegung und markiert das als „Näherung“ (z. B. Kurzhantel-Preacher-Curl über den Kurzhantel-Curl).
- **Geräte und Kabel:** bekommen einen Rang nur, wenn der Übung ein Geräteprofil zugeordnet ist, es eine eigene Tabelle gibt, das LLM sich sicher ist und die Plausibilitätsprüfung passt. Ohne Geräteprofil kein Rang: Niemand wird zum Anlegen gedrängt (entschieden 13.12.2026). Die Geräteprofile gelten für alle Forge-Nutzer gemeinsam, wer ein Gerät einmal anlegt, macht es für alle nutzbar.
- **Kein Rang:** Übungen ohne Tabelle, zum Beispiel Bayesian Curl, Low-to-High Fly, Reverse Fly, Straight-Arm Pushdown, Crunches und Preacher Curl am Kabelturm.
- **Was das LLM liest:** Name, Ausrüstung und, falls zugeordnet, das Geräteprofil (Steckgewicht oder Scheiben, pro Seite oder gesamt). Wo das fehlt (Ausrüstung „Sonstiges“, kein Geräteprofil), rät es aus dem Namen und markiert die Zuordnung als unsicher.

## Neue Eigenschaft an der Übung: einzeln oder zusammen

Im Übungs-Editor eine Auswahl „Gewicht eingetragen als: eine Seite/Hantel · beide zusammen“. Sie gilt für Kurzhanteln, Kabel mit zwei Griffen und Geräte mit zwei Armen. Die Ränge rechnen damit auf die Konvention der Tabelle um (Kurzhantel-Tabellen gelten pro Hantel). Einmalig wird sie für alle bestehenden Übungen nachgetragen: LLM-Vorschlag, Plausibilitätsprüfung, und wo bekannt die Angaben von Robert und Matti (siehe unten). Die Auswahl verschiebt den Rang um bis zu 60 Prozentpunkte; sie ist deshalb Pflicht für einen Rang.

## Plausibilitätsprüfung

- **Bezugswert:** Pro Person der Median der Prozentwerte über die sicheren Übungen (Lang- und Kurzhantel).
- **Kurzhantel-Übung mehr als 30 Prozentpunkte daneben:** Das System schlägt die andere Lesart vor („Trägst du hier beide Hanteln zusammen ein?“).
- **Gerät mehr als 30 Prozentpunkte daneben:** kein Rang, bis man das Gerät bestätigt hat (z. B. Mattis Beinstrecker: 201,5 kg, das wären 98 %, bei sonst etwa 56 %).
- **Wann sie läuft:** nach der Zuordnung, wenn sich die Lesart ändert, und einmal pro Woche.

## Rangleiter

Sieben Ligen mit je drei Unterstufen, darüber Legende. Die Unterstufen zählen aufwärts: I ist die unterste, III die oberste, und die Zahl der Kerben ist die Stufe. Die Prozentangabe heißt „stärker als … der Trainierenden“.

| Liga | Prozentbereich |
|---|---|
| Eisen I–III | 0–5 % |
| Bronze I–III | 5–20 % |
| Silber I–III | 20–35 % |
| Gold I–III | 35–50 % |
| Platin I–III | 50–65 % |
| Diamant I–III | 65–80 % |
| Meister I–III | 80–95 % |
| Legende | über 95 % |

- **Echte Grenzen:** Die Grenzen bei 5, 20, 50, 80 und 95 % sind die echten Normen. Dazwischen wird auf der logarithmischen Gewichtsskala interpoliert, unter dem Anfänger-Wert linear bis zur Hälfte davon, über Elite bis 25 % darüber.
- **Abstand der Unterstufen:** Eine Unterstufe sind im mittleren Bereich etwa 4 bis 5 % Gewicht; bei kleinen Übungen (Curls, Seitheben) oft unter 1 kg. Deshalb zeigt der Fortschritt auch Wiederholungen.
- **Aufstieg sofort, Abstieg nach 7 Tagen:** Ein Aufstieg gilt sofort. Ein Abstieg erst, wenn man 7 Tage am Stück darunter liegt (Wasser auf der Waage, ein schlechter Tag).

## Körpergewicht und Abstieg

Gespeichert wird nur die Zuordnung, nie Kilogramm-Grenzen. Die Grenzen werden bei jedem Aufruf aus der Tabelle beim aktuellen Körpergewicht interpoliert. Beispiel Bankdrücken, Männer, gleiche 1RM von 85 kg:

| Körpergewicht | Grenze „Fortgeschritten“ | Rang |
|---|---|---|
| 65 kg | 78,5 kg | Platin II |
| 75 kg | 91,5 kg | Gold II |

Um Platin II nach dem Bulk zu halten, braucht es etwa 98 kg. Die Tabellen rechnen im mittleren Bereich fast wie ein Verhältnis (streng). Fühlt sich das beim Bulk zu hart an, ist eine flachere Kurve möglich (Exponent 0,67, dann etwa 94 kg).

## Anzeige

- **Einstellungen:**
  - „Ränge zeigen“ (an oder aus, im Präferenz-Speicher wie `ragnarok_enabled`).
  - „Geschlecht für die Kraftnormen“: männlich (Standard) oder weiblich.
- **Im Training:**
  - Unter jeder Übung mit Rang: Emblem, Rang, „stärker als 61 %“ und das Ziel zur nächsten Stufe, ausgerechnet für Gewichte, die es am Gerät gibt („2 Wiederholungen mehr mit 32,5 kg: Platin III“).
  - Ein Satz, der aufsteigen lässt, lässt das Emblem direkt im Satz aufglühen.
- **Übungsseite:** der Verlauf des Rangs über die Zeit.
- **Story nach dem Training:**
  - Eine eigene Seite „Ränge“. Jeder Aufstieg ist animiert: Das alte Emblem verglüht ins neue, der Balken füllt sich, die Prozent zählen hoch.
  - Abstiege stehen ruhig darunter, mit Grund („2 kg mehr auf der Waage“ oder „8 Wochen ohne diese Übung“).
  - Ohne Aufstieg und Abstieg keine Seite.

## MCP und Coach

Der MCP-Server und der Coach im Training bekommen dieselben Werkzeuge, damit man fragen kann, warum man einen Rang hat, wie stark die anderen wirklich sind und was zum nächsten Rang fehlt. Beide rechnen nichts selbst, sie lesen die Werte und Tabellen aus diesen Werkzeugen.

- **`get_exercise_rank(exercise)`:**
  - Rang, Unterstufe und „stärker als … %“.
  - Die beste geschätzte 1RM mit dem Satz und Datum, aus dem sie stammt.
  - Körpergewicht (7-Tage-Schnitt), Geschlecht, Referenzübung, Lesart einzeln/zusammen.
  - Die Grenzen aller Stufen in Kilogramm beim aktuellen Körpergewicht.
  - Was zur nächsten Unterstufe fehlt, als 1RM und als Beispielsätze mit Gewichten, die es am Gerät gibt.
  - Bei einem laufenden Abstieg: seit wann und warum (Körpergewicht oder Kraft).
- **`list_ranks()`:** alle Übungen mit Rang, und für die ohne Rang der Grund (kein Geräteprofil, keine Tabelle, unsicher, Plausibilitätsprüfung).
- **`get_strength_standards(reference, sex, bodyweight)`:**
  - Die Normtabelle selbst: die fünf Grenzen und die daraus gerechneten Ligen und Unterstufen.
  - Dazu die Datenbasis: Strength Level, Anzahl der Einträge, Definition der Perzentile.
  - Dazu ein ehrlicher Hinweis: Verglichen wird mit Strength-Level-Nutzern, die ihre Werte selbst eintragen, also eher trainierten Leuten, nicht mit der Gesamtbevölkerung.
- **`get_rank_history(exercise)`:** Auf- und Abstiege mit Datum, für Fragen wie „Seit wann bin ich Gold?“.

## Bilder

- **Acht Embleme:** sieben Ligen und Legende, generiert im Forge-Stil. Geschmiedete Wappen aus dem jeweiligen Material, Glut und warme Akzente, freigestellt auf dunklem Grund.
- **Unterstufen:** als 1 bis 3 geschmiedete, glühende Kerben auf der Platte unten, im Frontend dazugezeichnet, damit alle Stufen einer Liga einheitlich aussehen. Vorschau: `design-vorschau/raenge/kerben-vorschau.png` (Kerben mittig auf der Platte). Die weiteren Embleme werden aus dem Platin-Emblem als Vorlage gezeichnet, damit die Serie einheitlich bleibt.
- **Kosten:** etwa 30 Cent.

## Datenmodell (Entwurf)

- **`forge_exercises`:**
  - `rank_reference` (Schlüssel der Referenz oder leer)
  - `rank_approximate` (Näherung)
  - `rank_confidence`
  - `load_reading` (`single`, `combined` oder leer)
  - `rank_confirmed` (für Geräte nach der Plausibilitätsprüfung)
- **Neue Tabelle `forge_exercise_ranks`:** pro Übung die gehaltene Unterstufe, seit wann, und seit wann darunter (für den Abstieg nach 7 Tagen).
- **Präferenzen:** `ranks_enabled`, `strength_sex` (`m` als Standard).
- **Normtabellen:** als Daten-Datei im Backend (`app/data/strength_standards.json`), Referenzschlüssel → Geschlecht → Körpergewicht → fünf Grenzen.

## Referenzübungen (erste Liste)

- **Langhantel:** Kniebeuge, Frontkniebeuge, Bankdrücken, Schrägbankdrücken, Kreuzheben, Rumänisches Kreuzheben, Schulterdrücken, Langhantel-Rudern, Shrugs, Hip Thrust, Langhantel-Curl, EZ-Curl, T-Bar-Rudern.
- **Kurzhantel (pro Hantel):** Bankdrücken, Schrägbankdrücken, Schulterdrücken, Curl, Hammer Curl, Schrägbank-Curl, Rudern, Seitheben, Fliegende, Shrugs, Bulgarian Split Squat, Goblet Squat.
- **Körpergewicht plus Zusatz:** Klimmzüge, Chin-ups, Dips.
- **Geräte und Kabel (nur wenn sicher):** Latzug, Kabelrudern, Trizepsdrücken, Brustpresse, Schulterpresse an der Maschine, Beinstrecker, Beinbeuger sitzend und liegend, Beinpresse horizontal und schräg, Wadenheben an der Maschine, Butterfly an der Maschine, Kabel-Fly, Seitheben am Kabel, Hackenschmidt.

## Stand bei Robert und Matti (Prüfung vom 13.12.2026)

Robert, 63,3 kg, Median der sicheren Übungen 56 %:

| Übung | 1RM | Rang |
|---|---|---|
| Schrägbank-Curl (KH, einzeln) | 18,2 kg | Platin III (64 %) |
| Langhantel-Rudern | 75,8 kg | Platin II (60 %) |
| Shrugs | 106,7 kg | Platin II (59 %) |
| Cable Flys (zusammen) | 64,8 kg | Platin II (58 %) |
| Preacher Curl (KH, einzeln, Näherung) | 20,3 kg | Platin II (57 %) |
| Schrägbankdrücken (LH) | 70,0 kg | Platin II (56 %) |
| Bizeps-Curl (KH, einzeln) | 19,6 kg | Platin I (54 %) |
| Trizepsdrücken | 48,3 kg | Platin I (54 %) |
| Seitheben am Kabel (einzeln) | 13,7 kg | Platin I (50 %) |
| Latzug | 80,0 kg | Platin III (62 %) |
| Kabelrudern eng | 82,0 kg | Diamant I (65 %) |
| Beinstrecker | 80,5 kg | Gold II (43 %) |
| Brustpresse | 65,0 kg | Gold II (41 %) |
| Rumänisches Kreuzheben | 78,0 kg | Silber II (30 %) |
| EZ-Curl | 28,3 kg | Silber I (23 %) |
| Beinbeuger | 46,7 kg | Bronze III (19 %) |
| Beinpresse sitzend | 86,7 kg | Bronze III (17 %) |
| Hack Squat | 60,0 kg | unsicher (Schlittengewicht fehlt) |

Matti, 76,4 kg:

| Übung | 1RM | Rang |
|---|---|---|
| Incline Curl (KH, einzeln) | 24,7 kg | Diamant III (77 %) |
| Sitzendes Rudern | 100,1 kg | Diamant II (71 %, Daten älter als 8 Wochen) |
| Schrägbankdrücken (KH, zusammen) | 78,9 kg | Platin II (56 %) |
| Preacher Curl (KH, einzeln, Näherung) | 23,3 kg | Platin II (58 %) |
| Beinbeugen | 86,7 kg | Platin II (58 %) |
| Trizeps Pushdown | 58,8 kg | Platin II (57 %) |
| Seitheben (einzeln) | 14,7 kg | Gold III (45 %) |
| Schrägbankdrücken (LH) | 79,3 kg | Gold III (46 %) |
| Hackenschmidt | 182 kg | unsicher (Schlittengewicht) |
| Flys | 118,4 kg | unsicher (Gerät unbekannt, 82 %) |
| Latzug, Beinstrecken, Wadenheben | 120 / 201,5 / 260 kg | kein Rang, bis bestätigt (89 / 98 / 93 %) |

- **Matti:** Bei Flys, Seitheben, Sitzendem Rudern, Trizeps Pushdown, Trizeps über Kopf und Crunch steht die Ausrüstung auf „Sonstiges“, und keiner seiner Übungen ist ein Geräteprofil zugeordnet.
- **Robert:** Seine Geräteprofile stehen fast alle auf „unbekannt“.
- **Folge:** Mattis Geräte- und Kabelübungen bekommen erst einen Rang, wenn er ihnen ein Geräteprofil zuordnet; seine Hantelübungen bekommen ihn sofort. Das Profil „LifeFitness Machine“ ist der Beinstrecker (benutzt bei Roberts Seated Leg Extension).

## Offen

- Ein Gesamtrang aus den Hauptübungen, wie ein Konto-Rang.
- Ob der Abstieg beim Bulk mit der flacheren Kurve gerechnet werden soll.
- Frauen-Tabellen und Altersanpassung (Strength Level hat beides).

## Umsetzung (14.12.2026)

- **Backend:**
  - `app/data/strength_standards.json`: 43 Referenzübungen, Männer und Frauen, 10-kg-Zeilen. Die Daten kommen von Strength Level und wurden am 14.12.2026 übernommen.
  - `app/services/ranks.py`: Tabellen, Leiter, Lesart, Rang, Puffer beim Abstieg, Plausibilität, LLM-Zuordnung und die Werkzeuge.
  - `app/routes/ranks.py`: `/api/forge/ranks`, `/session/{id}`, `/{exercise}/history`, `/{exercise}/reading`.
  - Neue Tabellen `forge_exercise_ranks` und `forge_rank_events`, neue Spalten an `forge_exercises`.
  - Nach jedem abgeschlossenen Training werden die Ränge aktualisiert. Aufstiege landen mit der Session-ID in der Story.
- **Zuordnung:** Beim ersten Öffnen der Ränge ordnet das LLM alle noch nicht zugeordneten Übungen im Hintergrund zu. Eine umbenannte Übung oder eine Übung mit neuer Ausrüstung wird neu zugeordnet.
- **Coach und MCP:** `list_ranks`, `get_exercise_rank`, `get_strength_standards`, `get_rank_history`. Der Coach im Training hat `get_exercise_rank`.
- **Frontend:**
  - Embleme in `public/raenge/`, mit Kerben im Frontend.
  - Rangleiste im Training (`components/ranks/RankStrip.tsx`), die mit den heutigen Sätzen live mitrechnet und bei einem neuen Rang aufleuchtet.
  - Story-Seite „Neuer Rang“ mit Explosion (`sessionStory/RankUpSlide.tsx`).
  - Einstellungen „Ränge zeigen“ und „Kraftnormen für Männer/Frauen“.
  - Im Übungs-Editor „Gewicht eingetragen als“.
  - Vorschau unter `/preview/raenge`.
- **Einmalig nach dem Deploy:** `tools/set_load_readings.py` trägt die bekannten Angaben ein: Mattis Kurzhantel-Schrägbank zusammen, seine Curls und sein Seitheben einzeln, Roberts Cable Flys zusammen.
