# Ragnarök – Spielkonzept für Forge (Entwurf)

Stand: 12.12.2026, Entwurf v5. v1 bis v3 hat Robert durchgesprochen; seine Entscheidungen sind eingearbeitet und in Abschnitt 12 aufgelistet. Das Spiel heißt **Ragnarök**. Ersetzt die Feuerprobe (ihr Konzept und Code liegen in der Git-Geschichte, Commit 280daef und Folgende). Alle Zahlen stammen aus den echten Daten bis 12.12.2026.

---

## 1. Grundsätze

1. **Jeder spielt gegen sich selbst.** Gemessen wird nur an den eigenen Bestwerten und Zielen. Es gibt keine geplanten Einheiten als Maßstab. Wer sich selbst betrügt, betrügt nur sich.
2. **Passiv mitgespielt.** Das Spiel läuft durch das ganz normale Tracken: trainieren, Essen eintragen, wiegen. Man muss nichts extra tun, nur nachsehen, wie die Stadt wächst.
3. **Stufen sind echte Kraft.** Eine Gym-Stufe steht für echten Fortschritt und wird deshalb nie abgezogen. Verlieren kann man Gold, Einkommen und Gebäude in Trümmern, nie Stufen.
4. **Zusammen statt gegeneinander.** Zu zweit spielt man freiwillig in Raids gegen einen gemeinsamen Gegner. Wer mehr Schaden macht, steht nur zum Spaß oben.

## 2. Warum nicht mehr die Feuerprobe

Die Feuerprobe wertet zwei Menschen direkt gegeneinander, die gerade Gegenteiliges tun:

- **Robert:** Diät von 64 auf 60 kg bis 07.02.2027, stabil ~3 Einheiten pro Woche.
- **Matti:** Aufbau von 70 auf 82 kg bis 31.03.2027, zuletzt 4–6 Einheiten pro Woche.

Jede Ausgleichsformel fühlt sich für einen von beiden unfair an. Darum wuchs das Konzept auf über 1000 Zeilen.

Was die Daten fürs Spiel sagen:

| | Robert | Matti |
|---|---|---|
| Bestwerte | 56 % der Wiederholungen einer Übung bringen einen neuen e1RM-Bestwert | 41 % |
| Übungen | 28 | 19 |
| Lieblingsübungen | Cable Flys, Trizeps-Pushdown, Schrägbank (LH), Langhantelrudern | Trizeps überkopf, Pushdown, Latzug, Flys, Schrägbankdrücken |
| Tracken | Essen jeden Tag, Wiegen fast täglich | seit einer Woche Essen, selten wiegen |

Bestwerte fallen noch oft, später seltener und in einer Diät besonders selten. Deshalb zählt Fortschritt in Prozent, und „gehalten“ zählt auch (Abschnitt 4).

## 3. Die Stadt

- **Die Schmiede** steht in der Mitte, wie das Rathaus in Clash of Clans. Ihre Stufe (24 Stufen in 8 Titeln, jeder Aufstieg mit einer Prüfung) ist dein Rang aus XP (Abschnitt 11).
- **Gym-Plätze kommen langsam dazu, fast bodenlos:**
  - Man startet mit **einem** Gym für die Lieblingsübung.
  - Der zweite Platz kommt nach etwa 2 Wochen Fortschritt, der dritte nach etwa einem Monat. Danach kommt einer bei jeder oder jeder zweiten Schmiede-Stufe, mit immer größeren Abständen.
  - Welche Übung ein Gym bekommt, entscheidest du. So wächst die Stadt über Jahre, und die Lieblingsübungen werden immer weiter ausgebaut.
  - Die Schwellen werden so gesetzt, dass bei normalem Training etwa ein neuer Platz pro Monat oder seltener kommt; das Feintuning folgt mit echten Daten.
- **Viertel nach Muskelgruppen** liegen drumherum: Brust, Rücken, Schultern, Arme, Beine, Rumpf. Die Zuordnung folgt der Hauptmuskelgruppe der Übung (Taxonomie aus `forge/muscles.ts`).
- **Die Stadt zeigt deine Balance:** Wer die Beine vernachlässigt, hat ein kleines Bein-Viertel.
- **Pause:** Die eigene Stadt lässt sich jederzeit pausieren (Krankheit, Urlaub). Das friert Koloss, Verfall und Trümmer ein. Ein laufender Raid zu zweit läuft weiter.

## 4. Die Gyms

**Grundstein:**
- Jede Übung hat nach 3 Einheiten ihren Grundstein.
- Der beste e1RM aus diesen dreien ist das **Fundament**. So bläht die erste, oft zu leichte Einheit nichts auf.
- Gemessen wird pro Übung und Maschine (Schlüssel: Übungs-ID mit Maschinen-ID).

**Stufen, fast unendlich:**
- **+1 Stufe für jede volle +2,5 %** auf das Fundament.
- Bei etwa 10 Wiederholungen ist das fast genau **eine Wiederholung mehr bei gleichem Gewicht** (Epley). Das ist leicht zu verstehen und leicht zu spüren.
- Jeder Satz zählt, auch bei 20 Wiederholungen: Jede Übung wird nur mit sich selbst verglichen, und Sprünge durch einen Wechsel des Wiederholungsbereichs fängt die Glocke ab. Übungen ohne Gewicht steigen über Wiederholungen.
- Jeder Bestwert baut sichtbar weiter: Ein Gerüst wächst, die nächste Stufe wird fertig.
- **Beispiele** (vom ersten Wert gerechnet; mit Fundament etwas weniger): Robert Schrägbank +11 % → Stufe 5, Latzug +20 % → Stufe 8; Matti Latzug +8,5 % → Stufe 4.
- Angeben ist fair: Stufe 12 heißt 12 × 2,5 % eigener Fortschritt, egal wie schwer.

**Gehalten** (für den Verfall) heißt: ein Arbeitssatz **höchstens einen Gewichtsschritt** unter dem Bestwert, bei gleichen Wiederholungen. Die Schrittweite kennt Forge aus Maschinenprofil und Verlauf: Kurzhanteln meist 2 kg, Kabel und Maschinen 2,5 kg. Ein Prozentwert wie 97 % passt nicht, weil bei leichten Übungen ein einziger Schritt schon 10 % sein kann.

**Passiver Schaden:**
- Jedes **aktive** Gym macht Schaden pro Stunde am Koloss, je höher die Stufe, desto mehr.
- Aktiv heißt: Die Übung wurde in den letzten 10 Tagen trainiert.
- Das ist die Idle-Seite des Spiels: Die Stadt kämpft von allein, solange man trainiert.

**Verfall:**
- Nach 21 Tagen ohne die Übung wird das Gym staubig: weniger Gold, kein passiver Schaden.
- Ein Satz „gehalten“ bringt es zurück.

**Bilder:**
- Jedes Gym hat ein eigenes, zur Übung passendes Bild (ein Latzug-Gym sieht anders aus als ein Schrägbank-Gym).
- **Alle 3 Stufen gibt es ein neues Bild**, mit dem alten als Vorlage, damit sichtbar dasselbe Haus wächst. Dazwischen zeigen Stufenschild, Fahnen und Glut in den Fenstern den Fortschritt.
- Kosten grob: 10 Gyms × 20 Stufen im ersten Jahr ergeben etwa 67 Bilder, also rund 2,30 $ pro Person und Jahr, danach weniger.

## 5. Der Koloss (allein)

- **Erscheinen:** Jeden Montag erscheint das **Wesen der Woche** aus einer echten Mythologie (Fenrir, Jörmungandr, Hydra, Minotauros, Kappa, Ammit …). Es ist groß, hochkant und halb durchsichtig hinter der Stadt; die Skyline schneidet es ab, und es blickt hinunter. Ein LLM wählt jede Woche ein neues, das es noch nicht gab, und schreibt den Steckbrief fürs **Bestiarium** (Abschnitt 10, Phase 4a).
- **Ziel:** Er **kündigt sein Ziel an**, zum Beispiel „Fenrir greift das Rücken-Viertel an“.
- **Lebenspunkte:** etwa **85 % deines eigenen Schadens der letzten vier Wochen**. Bleibst du so gut wie sonst, fällt er; wirst du stärker, wachsen die Gegner langsam mit. In den ersten vier Wochen gilt ein fester Startwert.
- **Schaden** kommt passiv und aktiv:

| Quelle | Art |
|---|---|
| Aktive Gyms | passiv, pro Stunde nach Stufe |
| Arbeitssätze einer Einheit | Treffer beim Beenden des Trainings |
| Bestwert | Volltreffer |
| Tag im Kalorienband (±10 %) | Treffer am Abend |
| Protein erreicht | Treffer |
| Wiegen | kleiner Treffer |
| Gewichtstrend im Korridor | Treffer zum Wochenende (Abschnitt 7) |

- **Gewonnen** (es fällt bis Sonntag 24:00): Gold, Beute und ein goldener Eintrag im Bestiarium.
- **Verloren:** Das angekündigte **Viertel wird zerstört**.
  - Seine Gyms liegen in Trümmern, sie bringen kein Gold und keinen passiven Schaden. Die Stufen bleiben.
  - Jedes Gym wird einzeln mit einem **Maximalversuch** wieder aufgebaut: Ein Satz muss den bisherigen Bestwert der Übung (e1RM) erreichen oder schlagen. Ob mit 1 oder 10 Wiederholungen, entscheidet man selbst. Das hat echte Fallhöhe, gerade in einer Diät.
  - Weil die Lebenspunkte dem eigenen Mittel folgen, wird der nächste Gegner nach einer schwachen Phase auch schwächer. Es gibt keine Abwärtsspirale.
- **Darstellung:**
  - Der Lebensbalken über der Stadt.
  - Funken fliegen bei jeder Handlung zum Koloss (wie heute beim Feuerbanner).
  - Er zuckt bei Treffern, Schadenszahlen springen auf, ein Volltreffer erschüttert den Bildschirm.
  - Am Ende fällt er, oder er reißt sein Viertel nieder.
  - Bei reduzierter Bewegung bleibt alles still.

## 6. Raids zu zweit

- **Freiwillig:** Montags kann einer einen Raid hosten, der andere tritt bei. Man macht das, wenn beide wissen, dass sie die Woche durchziehen.
- **Schwierigkeit und Beute:**

| Stufe | Lebenspunkte | Beute | Einsatz |
|---|---|---|---|
| Normal | Summe der beiden eigenen Werte | ×1 | klein |
| Hart | ×1,3 | ×1,6 | mittel |
| Episch | ×1,6 | ×2,5 | groß |
| Legendär | ×2 | ×4 und eine Raid-Trophäe | sehr groß |

- **Der Raid ersetzt in dieser Woche den eigenen Koloss** beider Spieler.
- **Verloren** heißt nur, dass der Gold-Einsatz weg ist. Es wird nichts zerstört.
- **Wertung:** „Wer hat mehr Schaden gemacht“ zum Spaß, mit dem Volltreffer der Woche und dem Tag mit dem meisten Schaden.

## 7. Gewicht und Ernährung

- **Plankurve:**
  - Neu ist eine **Plankurve**, linear von Startgewicht und -datum bis Zielgewicht und -datum. Heute gibt es keine; das Diagramm zeigt nur Start- und Ziellinie.
  - Darum liegt ein **Korridor von ±1 % des Körpergewichts**.
- **Bewertet wird der geglättete Trend**, nie die einzelne Waage. Der Kalman-Trend läuft heute nur im Frontend, das Backend braucht dieselbe Rechnung.
- Belohnt wird montags das **Tempo** des Trends gegenüber dem Soll-Tempo (Glocke, Sicherheit des Trends, Abschnitt 11.3); der Korridor ist die Anzeige dazu. **Schneller als geplant bringt nie einen Bonus**, ebenso wenig ein größeres Defizit oder ein größerer Überschuss.
- „Tag im Ziel“ (±10 % Kalorien, Protein ≥ 90 %) gibt es heute nur im Frontend. Das Backend braucht dieselbe Definition.

## 8. Rang und Währung

- **XP** gibt es für alle Handlungen (Regeln in Abschnitt 11.3). Der Rang ist die Schmiede-Stufe: Knecht · Bonde · Drengr · Hersir · Jarl · König · Einherjer · Ase, je I–III.
- **Gold** kommt aus Gyms (wöchentlich nach Stufe), vom Koloss und aus Raids. Es fließt in:
  - Deko für Stadt und Gyms
  - den Einsatz für Raids
  - Kosmetik für den Schmied

## 9. Was es schon gibt und was fehlt

**Wiederverwenden:**
- **Feuerprobe-Kern:** das Zunftbuch als Spielprotokoll (append-only mit Regel, Eingaben und Rechnung), das Muster Snapshot → Expected → Reconcile beim Öffnen, Serien und Ränge.
- **Bestwerte:** `session_story._e1rm`/`_best`, `forge_plan_overview._exercise_bests`.
- **Effekte:** `SparkBurst`, `RecordStrike`, die `fp-*`-Keyframes, der `StoryPlayer`, der Funkenflug des Feuerbanners.
- **Vorschau:** eine neue Seite `/preview/game` nach dem Muster von `/preview/home`.

**Vorher gerade ziehen:**
- Bestwerte haben heute zwei Schlüssel: nach Name und Maschinenname (Story, Home, Recaps) und nach ID (Feuerprobe, Progression). Gyms brauchen einen: Übungs-ID mit Maschinen-ID.
- Die Schrittweite pro Übung und Maschine muss einmal sauber feststehen, weil „gehalten“ und der Wiederaufbau davon abhängen.

**Neu:**
- Spieltabellen: Stadt, Gyms, Koloss-Kämpfe, Raids, Schaden.
- Plankurve und „Tag im Ziel“ im Backend.
- Bildpipeline aus Crave übernehmen (OpenRouter-Bildmodell, Freistellen mit rembg, etwa 0,034 $ pro Bild).

**Bilder und Stil** (Test vom 12.12.2026, Bilder lokal in `design-vorschau/spiel/`, nicht im Repo):
- Getestet wurden drei Stile: **A** Ton (wie Crave), **B** bemalte Bronze-Miniatur, **C** handgemaltes Strategiespiel (wie Clash of Clans). Jeweils ein Schrägbank-Gym auf mehreren Stufen, Jörmungandr und Fenrir.
- **Das Wachsen funktioniert:** Jede Stufe nimmt die vorige als Vorlage und bleibt erkennbar derselbe Ort. Am konsequentesten ist C über vier Stufen (Hinterhof → Halle → Hofanlage → goldener Tempel mit Bronzestatue, Amboss und Feuerkorb vom Anfang stehen immer noch davor). B ist am edelsten, verliert aber bei der dritten Stufe die Perspektive.
- **Gegner** sind in B und C stark. A wirkt eher niedlich.
- Entschieden: **Stil C für alles.** Die Wesen entstehen einzeln pro Woche (ein Bild je Wesen, etwa 3–4 Cent), es wird nichts vorab für alle generiert.
- Kosten des Tests: 0,96 $ (darin 0,41 $ durch einen Skriptfehler, der die ersten 12 Bilder ein zweites Mal erzeugt hat).

## 10. Phasen

Jede Phase wird vor dem Bau einzeln komplett durchgesprochen, wie bei der Reise in Crave. Die Unterphasen sind ein erster Schnitt und können sich dabei noch verschieben.

**Phase 0 – Feuerprobe bereinigen.** Frontend (Seite, Banner, Zunftbuch, Einladung, Gericht, Pakt, Schnellmenü-Einträge, „+N Funken“ am Home-Symbol), Backend (Services, Route, Nachtlauf, Tests, `FEUERPROBE_MODEL`), die 4 MCP-Tools, die Coach-Tools im App-Chat, die 10 `feuerprobe_*`-Tabellen und das Feuerprobe-Konzept. Es bleiben: 4 Tabs ohne Progress-Tab, die Fotokarte auf Home, die Home-Schalter in den Einstellungen.

**Phase 1 – Fundament** (im Detail besprochen am 12.12.2026, siehe Abschnitt 11)
- **1a Der Ragnarök-Tab und die Stadt:** ein Tab in der Mitte, die Stadt als verschiebbare, zoombare Karte, Schmiede, Viertel, Grundsteine, Vorschau-Seite. Während der Entwicklung sieht nur Roberts Konto Inhalte, alle anderen „Ragnarök – im Bau“.
- **1b Spielprotokoll und XP:** XP-Regeln, Abgleich beim Öffnen, die neuen XP fliegen beim Öffnen in die Leiste.
- **1c Bestwerte vereinheitlichen:** ein Schlüssel, jeder Satz zählt, Schrittweite, Übungen ohne Gewicht über Wiederholungen.
- **1d Schmiede-Stufen und Prüfungen:** 24 Stufen in 8 Titeln, eine Aufgabe pro Aufstieg, Aufstiegs-Moment.
- **1e Bilder und Heid:** 24 Schmiede-Bilder und Kulisse (fest, für alle gleich), die Völva Heid in mehreren Posen.

**Phase 2 – Gyms** (Umbau vom 13.12.2026, siehe Abschnitt 13)
- **2a Viertel:** Die Viertel werden Stadtviertel mit Bewohnern statt Muskelgruppen; die Muskel-Platten und Grundsteine verschwinden von der Karte.
- **2b Gym gründen:** Platz nach Titel, Viertel wählen; leer ein Rohbau, mit dem dritten Herzstück Eröffnung mit eigenem Bild passend zum Profil (Bildpipeline: OpenRouter, rembg, R2, einheitliche Rautenplatte).
- **2c Herzstücke:** Lieblingsübungen als Geräte ins Gym stellen, in Bereichen nach Muskelgruppen; jede Einheit mit Bestwert seit Spielstart ist eine Stufe.
- **2d Pflege:** aktiv, staubig und gehalten.

**Phase 3 – Besucher und Gold:** Gäste mit Wünschen (Thema, Bereiche, Herzstücke), Ruf und Gold, Ausbau des Hauses (jeder größere Ausbau ein neues Bild), gekaufte Ausstattung (wächst nie mit).

**Phase 4 – Theke:** Die Karte des Gyms aus dem, was man selbst oft trackt (Shakes, Isolate, Snacks mit echten Nährwerten); wird eigens durchgesprochen.

**Phase 5 – Bosse** (gebaut am 13.12.2026, vereinfacht, siehe Abschnitt 15)
- **5a Bestiarium und Wesen der Woche:** Ein Scheduler lässt jeden Montag das LLM ein neues Wesen aus einer echten Mythologie wählen, mit Steckbrief und Bild (Stil C, hochkant, freigestellt), etwa 3–4 Cent pro Woche.
- **5b Der Angriff:** Das Wesen steht groß und halb durchsichtig hinter der Stadt; Lebenspunkte aus dem eigenen Vier-Wochen-Mittel.
- **5c Schaden:** passiv vor allem aus den aktuellen Sätzen an den Herzstücken, die Stufe gibt nur einen abflachenden Bonus (Wurzelkurve), dazu aktiv aus Training, Bestwerten, Essen, Wiegen und Trend.
- **5d Ausgang:** Sieg mit Beute und Eintrag im Bestiarium; Niederlage mit Trümmern und Wiederaufbau per Maximalversuch.

**Phase 6 – Multiplayer:** Raids zu zweit mit gemeinsamem Lebensbalken, Schwierigkeitsstufen.

**Phase 7 – Langzeit** (Teil a, b und Heid gebaut am 13.12.2026, siehe Abschnitt 16): Ragnarök auf Home, Recaps mit Stadt und Kämpfen, Saisons, Heid als Erklärerin (Tutorials wie Muskat).

**Phase 8 – Pause:** Die eigene Stadt jederzeit pausieren (Krankheit, Urlaub). Das friert Wesen, Verfall, Trümmer und Prüfungen ein; ein laufender Raid zu zweit läuft weiter.

## 11. Phase 1 im Detail

Besprochen am 12.12.2026. Diese Spezifikation wird gebaut.

### 11.1 Zugang während der Entwicklung
- Ragnarök ist ab Phase 1 ein Tab in der Mitte: Home · Plan · **Ragnarök** · Coach · Ernährung. Er ist ein leicht erhabenes, glühendes Emblem (Stadtsilhouette mit Glut). Ragnarök ist der einzige Bereich in **Nachtblau**, als Kontrast: Hier ist das Spiel.
- Inhalte sieht nur ein Konto auf der Freigabeliste (Robert). Alle anderen sehen „Ragnarök – im Bau“, und das Backend gibt ihnen keine Spieldaten.
- Jede Phase wird erst lokal getestet und dann mit OK gepusht. Freigabe für alle ganz am Ende.

### 11.2 Die Stadt (1a)
- **Karte:** Eine isometrische Karte, die man verschieben und zoomen kann, wie bei Clash of Clans. Bei Nacht: Sterne, im Hintergrund Berge (dort steigen ab Phase 4 die Wesen auf).
- **Mitte:** die Schmiede, mit dem Bild ihrer Stufe.
- **Sechs Viertel** nach dem Muskel-Katalog: Brust · Rücken · Schultern · Arme (Bizeps, Trizeps) · Beine (Quadrizeps, Beinbeuger, Gesäß & Hüfte, Waden) · Rumpf (Bauch).
- **Grundsteine:** Jede Übung mit mindestens 3 Einheiten liegt als Grundstein in ihrem Viertel. Das ist der Vorgeschmack auf die Gyms in Phase 2.
- **Kopf:** Schmiede-Stufe mit Titel und XP-Leiste. Neben der Schmiede steht der **Runenstein** mit der laufenden Prüfung.
- **Chronik:** die letzten XP-Buchungen, also was wofür gezählt hat.
- **Vorschau:** `/preview/ragnarok` mit erfundenen Daten in mehreren Zuständen.

### 11.3 XP (1b)
- **Protokoll und Start:** Jede Buchung wird nach dem Zunftbuch-Muster festgehalten: Regel, Version, Eingaben, Rechnung, Begründung. Beim Öffnen gleicht sich das Protokoll mit den Daten ab; bearbeitete Einheiten und gelöschtes Essen korrigieren sich selbst. XP zählen ab dem Start, alle beginnen bei 0.
- **Geht nicht ein:** Trainingsplan und Ruhetage. Die Faktoren D und P der Feuerprobe fallen weg; sie waren nur für die Fairness zwischen zwei Spielern da.

| Regel | Was | XP |
|---|---|---|
| Sätze | pro Muskelgruppe und Woche `60 × (1 − e^(−Sätze/8))`, jeder Satz bringt den Zuwachs der Kurve; Hauptmuskel 1, Hilfsmuskeln ½ | bis 60 je Gruppe und Woche |
| Bestwert | `20 × M`, M linear bis +5 %, Glocke ab +8 % (nie unter ½); die ersten 3 Einheiten einer Übung und der Wiedereinstieg nach über 28 Tagen setzen nur die Basis | bis 40 |
| Tracken | Tag vollständig (ab 1000 kcal) | 5 |
| Kalorien | Band nach Phase des Gewichtsziels (Diät −10/+5 %, Aufbau −5/+10 %, Halten ±7 %): im Band voll, außerhalb fällt es sanft ab, darunter doppelt so schnell; unter 80 % des Ziels 0 | bis 30 |
| Protein | erreicht 30, verfehlt `20 × e^(−(x/12 %)²)`; das Ziel zählt zwischen 1,6 und 2,2 g/kg | bis 30 |
| Wiegen | `5 × (1 + 0,5 × ln(1 + Serie/7))`, ein Joker pro Woche | 5 bis 14 |
| Wochentrend | montags: Glocke um das Soll-Tempo des Gewichtsziels (zu schnell fällt steiler), falsche Richtung 0, mal Sicherheit des Trends (wer selten wiegt, bekommt weniger); Soll gedeckelt auf 1 %/Woche ab, 0,5 % zu | bis 60 |
| Meilensteine | 25 / 50 / 75 % des Weges und das Ziel, vom Trendgewicht beim Start aus | 60 / 80 / 100 / 200 |

- **Erwartung:** etwa 500–600 XP pro Woche mit euren echten Wochen, gut 1000, wer alles macht.
- **Anzeige:** Beim Öffnen des Tabs fliegen die neuen XP seit dem letzten Besuch in die Leiste.

### 11.4 Bestwerte (1c)
- **Ein Schlüssel** überall (Story, Home, Recaps, Spiel): Übungs-ID mit Maschinen-ID. Heute schlüsselt ein Teil nach Namen.
- **Jeder Satz zählt** (Epley), auch bei 20 Wiederholungen. Jede Übung wird nur mit sich selbst verglichen; Sprünge durch einen Wechsel des Wiederholungsbereichs fängt die Glocke ab.
- **Übungen ohne Gewicht** (Klimmzüge, Dips): Bestwert und später Gym-Stufen über die Wiederholungen.
- **Schrittweite** pro Übung und Maschine aus Maschinenprofil und Verlauf (Kurzhanteln meist 2 kg, Kabel und Maschinen 2,5 kg).

### 11.5 Schmiede-Stufen und Prüfungen (1d)
- **24 Stufen in 8 Titeln** mit je drei Rängen: Knecht · Bonde · Drengr · Hersir · Jarl · König · Einherjer · Ase (I–III).
- **Schwellen:** `XP(Stufe s) = 189 × (s − 1)^2,2`. Das ergibt etwa Bonde I nach ~3,5 Wochen, Hersir I nach ~9 Monaten und Ase III nach ~6 Jahren (bei ~600 XP pro Woche).
- **Jeder Aufstieg braucht eine Prüfung:** Reichen die XP, wartet die Stufe, und eine **Aufgabe** erscheint auf dem Runenstein.
  - Innerhalb eines Titels ist es eine Aufgabe mit 7 Tagen Zeit. An jeder Titelgrenze ist es eine **schwerere Aufgabe**, zum Beispiel „7 Tage in Folge das Proteinziel“.
  - Nur Taten, keine Theorie.
- **Aufgaben** kommen aus einem Katalog von Vorlagen über alle Bereiche: Training (nur Sätze und Bestwerte), Ernährung, Waage, ab Phase 2 Gyms, ab Phase 4 Wesen.
  - Python wählt die Vorlage dynamisch nach deinem Stand (Schwachstellen bevorzugt, deine Phase, keine Wiederholung) und rechnet die Zahlen aus deinen eigenen Werten.
  - Ziel: Mit aktivem Einsatz schafft man sie meist im ersten Anlauf (etwa 2 von 3). Nebenbei geschieht es nicht.
- **Nicht geschafft:** Es geht nichts verloren. Nach 3 Tagen kommt eine Nachprüfung, gebaut um das, was gefehlt hat.
- **Aufstieg** im Vollbild: Stempel auf dem Runenstein, die Schmiede wächst ins neue Bild, Funken und Haptik.

### 11.6 Bilder und Heid (1e)
- **Fest, für alle gleich, einmal erzeugt und committet:**
  - 24 Schmiede-Bilder, jedes mit dem vorigen als Vorlage, damit es dieselbe Schmiede bleibt.
  - Nachthimmel, Berge, Boden der Viertel, Grundstein.
  - Zusammen etwa 1 $.
- **Heid** (Heiðr, die Seherin der Völuspá): eine nordische Völva im Stil C, als wiederkehrende Figur.
  - Sie kündigt jede Prüfung mit ein paar Sätzen an; die Texte schreibt das LLM, die Zahlen nie.
  - Später erklärt sie in Tutorials alles (Phase 6d), wie Muskat in Crave.
  - Etwa 10 Posen (grüßt, zeigt, prophezeit, jubelt, mahnt …), freigestellt, etwa 0,40 $.

### 11.7 Stand der Umsetzung (12.12.2026, lokal getestet)

**Gebaut** wie in 11.1 bis 11.6 beschrieben.

**Bestwerte (1c).** Gemeinsames Modul `backend/app/services/records.py`.
- Story, Home, Verlauf, Plan, Wochen- und Monats-Recap rechnen jetzt alle damit.
- Schlüssel ist Übungs-ID mit Maschinen-ID. Eine umbenannte Maschine behält ihre Bestwerte.
- Der Recap zählt alle Wiederholungen statt nur 1–12.
- Bestwerte ohne Gewicht (über die Wiederholungen) zählen vorerst nur im Spiel. Story und Recaps zeigen weiter nur Bestwerte mit Gewicht.

**Spielprotokoll und Prüfungen (1b, 1d).** Paket `backend/app/services/ragnarok/` mit den Tabellen `ragnarok_profiles`, `ragnarok_bookings` und `ragnarok_trials`.
- Abgleich bei jedem Öffnen von `GET /api/ragnarok`.
- Essen zählt erst, wenn der Tag um 4 Uhr früh abgeschlossen ist. Sätze, Bestwerte und Wiegen zählen sofort.
- Eine Prüfung läuft den Rest des ersten Tages und sieben weitere.
- Die Zahlen kommen aus den eigenen letzten 8 Wochen. Was man ohnehin in mehr als 40 % der Fenster schafft, wird angehoben oder fällt weg.

**Vorlagen der Prüfungen:**

| Art | Vorlagen |
|---|---|
| Normal | Trainingstage, Sätze einer schwachen Muskelgruppe, Bestwert in einer Übung, Zielsatz, Tage mit Proteinziel, Tage im Kalorienband, vollständig getrackte Tage, Tage gewogen |
| Titelprüfung (schwerer) | 7 Tage in Folge Protein, 7 Tage in Folge im Band, 7 Tage in Folge wiegen, jede Muskelgruppe mit Mindestsätzen, Bestwerte in mehreren Übungen, viele Trainingstage |

**Zugang.** Umgebungsvariable `RAGNAROK_USERS` mit kommagetrennten Benutzernamen; `*` gibt Ragnarök für alle frei.

**Bilder (1e).**
- Erzeugt mit `google/gemini-3.1-flash-lite-image`, freigestellt mit rembg (isnet), abgelegt in `frontend/public/ragnarok/`.
- 38 Bilder, zusammen 1,44 $.

**Frontend.**
- Seite `/ragnarok` mit der Stadtkarte zum Ziehen und Zoomen.
- Kopfzeile mit Stufe, XP-Leiste und Wochen-XP.
- Runenstein mit Tagesrunen, Heid als Dialog, Chronik, Grundstein-Karte, Aufstieg im Vollbild, „Im Bau“ für alle anderen.
- Vorschau: `/preview/ragnarok`.

## 12. Entschieden und offen

**Entschieden** (Gespräche vom 12.12.2026):
- Das Spiel heißt **Ragnarök**, die Stadt Schmiedestadt.
- Stil **C** (handgemaltes Strategiespiel) für alles. Hintergründe werden nach der Generierung im Backend freigestellt.
- Ein **Ragnarök-Tab in der Mitte** der Navigation; Home bleibt vorerst unberührt.
- Aufbauspiel mit der Schmiede in der Mitte und Vierteln nach Muskelgruppen.
- Endlose Gym-Stufen, ein neues Bild alle 3 Stufen.
- Gym-Plätze: Start mit einem, dann langsam immer mehr, fast bodenlos.
- Passiver Schaden der Gyms.
- Keine geplanten Einheiten als Maßstab.
- **Wesen der Woche** per Scheduler, vom LLM aus echten Mythologien gewählt, mit Steckbrief im **Bestiarium**. Keine vorab festgelegten Gegner.
- Das Wesen erscheint montags allein hinter der Stadt. Bei einer Niederlage wird ein Viertel zerstört und Gym für Gym mit einem **Maximalversuch** (Bestwert erreichen oder schlagen) wieder aufgebaut.
- Raids zu zweit mit Schwierigkeitsstufen.
- Die Stadt lässt sich pausieren (Phase 7).
- „Gehalten“ heißt ein Gewichtsschritt, nicht 97 %.
- Die Feuerprobe fliegt als Phase 0 komplett raus, auch aus der Datenbank.
- **Günther** ist geparkt, bis es eine gut durchdachte Idee für ihn gibt.
- Phase 1 (12.12.2026): 24 Schmiede-Stufen in 8 Titeln, jeder Aufstieg mit einer Aufgabe, XP nach den Feuerprobe-Kurven ohne D und P, jeder Satz zählt, alle starten bei 0, die Völva Heid als Figur, Ragnarök in Nachtblau, Zugang während der Entwicklung nur für Robert, das Pausieren als letzte Phase.

**Offen:** werden in den einzelnen Phasen besprochen.

## 13. Umbau: Gyms als Studios (13.12.2026)

Ersetzt die Gym-Teile der Abschnitte 3 und 4. Wie in Crave, wo aus Gerichten Karten in Restaurants wurden, wird hier aus der Übung ein Gerät im Gym.

- **Ein Gym ist ein Studio:** mit Thema, in einem Stadtviertel, mit Geräten und später Gästen, Gold und Theke. Es hat **keine eigene Stufe**; es wächst durch Ausbau (Phase 3).
- **Gym-Plätze nach Titel:** Knecht 1, Bonde 2, Drengr 3, Jarl 4 und so weiter; im ersten Jahr höchstens 3.
- **Herzstücke:** Lieblingsübungen mit Grundstein (3 Einheiten) stellt man selbst als Geräte ins Gym.
  - **Stufe = Einheiten mit neuem Bestwert seit Spielstart** (Gründung der Stadt), höchstens +1 pro Einheit, nie weniger. Alle beginnen bei 0.
  - Bestwert wie überall in Forge: geschätztes Maximum über allen früheren Einheiten derselben Übung an derselben Maschine, ohne Gewicht über Wiederholungen.
  - Es ist Single Player: Wer schummelt, belügt sich selbst.
- **Die Stufe ist vor allem Ansehen.** Später zählt sie für Gäste; beim Schaden nur als abflachender Bonus, damit eine leichte Übung mit vielen Bestwerten nichts dominiert.
- **Muskelgruppen** werden Bereiche im Gym; die Balance bleibt Spielziel über die Wünsche der Gäste.
- **Verworfen:** Prozent-Stufen pro Gym, eine Leiter aus Gewichtsschritten, ein Kraftrang zwischen Personen (Maschinen verschiedener Hersteller sind nicht vergleichbar; bei freien Gewichten ginge es später als Extra), eine Rangliste durch das LLM.
- **Das Thema ergibt sich aus den Herzstücken** (Python, kein LLM): freie Gewichte, Maschinen oder Körpergewicht, Grundübung oder Isolation (aus den Hilfsmuskeln), Bereiche. Profile: Eisenkeller (schwere Grundübungen), Halle der Formen (Isolation), Zirkelhaus (Maschinen), Freiluft-Hof (Körpergewicht), Allround-Halle (gemischt). Gegen Gleichförmigkeit: jede Übung nur in einem Gym, gleiche Profile machen sich ab Phase 3 die Gäste streitig, Bewertungen der Gäste beziehen sich auf das Profil.
- **Geräteplätze:** 3 beim Gründen, mehr durch Ausbau (Phase 3). Herzstücke lassen sich umstellen.
- **Bilder:** Rohbau, solange das Gym leer ist; mit dem dritten Herzstück eröffnet es mit eigenem Bild; kippt das Profil, kommt beim nächsten Ausbau ein neues. Jedes Herzstück bekommt einmal ein eigenes Gerätebild (Stil C, etwa 3,5 Cent).
- **Kein Werkhof:** Bereite Übungen (Grundstein, 3 Einheiten) erscheinen nur in der Liste „Gerät aufstellen“ im Gym; die Balance zeigen die Bereiche im Gym.
- **Viertel:** sechs Stadtviertel, je eine eigene Platte mit Wohnhäusern (ein Bild pro Viertel, einmal erzeugt, zusammen etwa 0,25 $) und 2 Bauplätzen. Zu Beginn sind 2 offen, mit jedem Titel kommt eines dazu. Hafen (Arbeiter), Altstadt (Ältere), Gelehrtenviertel (Studenten), Markt (Händler), Kriegerviertel (Krieger), Bauernland (Arbeiter und Ältere). Ab Phase 3 passt die Nachfrage der Bewohner zu Profilen (Hafen mag Eisenkeller, Altstadt Zirkelhaus, Gelehrte Halle der Formen und Freiluft-Hof, Markt Allround-Halle).
- **Bewohner auf der Karte schon in Phase 2:** 5 Typen (Arbeiter, Ältere, Studenten, Händler, Krieger), je ein freigestelltes Bild im Stil C, gespiegelt für die Laufrichtung (etwa 0,18 $). Pro offenem Viertel laufen 6–8 Figuren, gemischt nach seinen Bewohnern. Ab Phase 3 werden einige zu Gästen.
- **Das Viertel prägt das Haus** schon in Phase 2: im Hafen eine umgebaute Lagerhalle, in der Altstadt ein Steinhaus, im Bauernland eine große Scheune und so weiter. Die Viertel kommen in Phase 2, damit die Karte nur einmal umgebaut wird; ihre Wirkung auf Gäste ab Phase 3, als Ziel der Wesen ab Phase 5.

### 13.1 Stand der Umsetzung Phase 2 (13.12.2026, lokal getestet)

- **Backend:** `ragnarok/city.py` (Viertel, Plätze, Profil, Stufe, Pflege), `ragnarok/gyms.py` (gründen, aufstellen, abbauen, Ansicht), `ragnarok/images.py` (Bildpipeline), Tabellen `ragnarok_gyms` und `ragnarok_hearts`, Endpunkte `POST /api/ragnarok/gyms`, `POST /api/ragnarok/gyms/{id}/hearts`, `DELETE /api/ragnarok/hearts/{id}`, `GET /api/ragnarok/media/{token}`.
- **Bildpipeline:** Ein Textmodell beschreibt zuerst auf Englisch das Gerät zur Übung (sonst malt das Bildmodell zu „Bankdrücken“ eine Hantelsäule); dann erzeugt `RAGNAROK_IMAGE_MODEL` das Bild (Gym mit dem Bauplatz als Vorlage), rembg 2.0.67 (passt zu Pillow 11) stellt frei, eins nach dem anderen, das Modell liegt in `/data/rembg`. Speicher in R2 unter `ragnarok/…`, ausgeliefert über signierte Links (eine Woche gültig, ohne Login-Header für `<img>`). Fehlgeschlagene oder verlorene Läufe wiederholt der nächste Besuch, höchstens dreimal.
- **Profilregel:** schwere freie Grundübungen → Eisenkeller, Körpergewicht → Freiluft-Hof, Isolation → Halle der Formen, Maschinen mit Grundübungen → Zirkelhaus, sonst Allround-Halle (zwei von drei entscheiden).
- **Pflege:** aktiv bis 10 Tage, ruhend bis 21 Tage, danach staubig, bis ein Satz höchstens einen Gewichtsschritt unter dem Bestwert (ohne Gewicht: höchstens eine Wiederholung weniger) wieder gelingt.
- **Karte:** Viertel öffnen in der Reihenfolge Markt, Hafen (vorn), Gelehrtenviertel, Altstadt, Kriegerviertel, Bauernland; geschlossene Viertel liegen dunkel mit „öffnet mit …“. Je Viertel 7 laufende Bewohner (15 Figuren in zwei Posen).
- **Bilder:** 6 Viertel, Bauplatz, Rohbau, 30 Bewohner-Bilder (1,31 $) und ein echter Test der Pipeline (etwa 0,27 $). Die Testbilder liegen als Beispiele für `/preview/ragnarok` in `frontend/public/ragnarok/beispiel/`.

## 14. Phase 3 und 4: Gold, Eisen, Ausstattung, Ausbau, Bewertungen, Theke (13.12.2026, lokal getestet)

**Warum zwei Währungen:** Abkürzungen gibt es beim Training nicht, Gold kann keine Wiederholung ersetzen. Die Währungen bringen Entscheidungen (was die eigene Stadt wird), einen Grund zum täglichen Reinschauen (einsammeln, bevor der Speicher voll ist) und machen Taten sichtbar. Jede kommt aus anderen Taten:

| Währung | kommt von | belohnt |
|---|---|---|
| **Gold** | Gästen in eröffneten Gyms; sammelt sich am Gym (Speicher: 2 Tage), wird per Tipp eingesammelt | dranbleiben und Pflege |
| **Eisen** | 1 für jeden Trainingstag mit neuem Bestwert seit Spielstart, 2 für jede bestandene Prüfung | Fortschritt |

**Gäste und Gold** (`ragnarok/economy.py`):
- Gäste pro Tag = 20 × Anziehung × Qualität × Pflege × Ruf × Platz (× 0,7, wenn ein Gym gleichen Profils im selben Viertel steht) × (1 + 0,2 × Thekenwert).
- Anziehung: wie sehr jeder Bewohnertyp das Profil mag (Tabelle) plus Ausstattung, gewichtet mit der Mischung des Viertels, gedeckelt.
- Qualität 1 + 0,08 × Summe der Herzstück-Stufen (bis 2,5).
- Pflege: aktiv 1, ruhend 0,7, staubig 0.
- Ruf 0,85–1,15 aus den Sternen der letzten 8 Bewertungen.
- Platz: +25 % je Ausbaustufe.
- Gold pro Tag = Gäste × (2 + 1,5 × Thekenwert).
- Ein frisches, passendes Gym bringt etwa 18 Gäste und 35 Gold am Tag, mit ein paar Stufen und Ausstattung 80–130.

**Ausstattung** (nur Gold, wächst nie mit, öffnet für andere Gäste): Kreidestation 150, Dehnecke 150, Spiegelwand 200, Laufbänder 250, Boxsack 250, Reckgerüst 300, Kaminecke 300, Massagebank 350, Zirkelring 400, Heberplattform 450, Trophäenwand 500, Sauna 600. Plätze: 2, plus 1 je Ausbau.

**Ausbau** (Gold und Eisen): II 300 + 3, III 800 + 6, IV 2.000 + 12, V 5.000 + 20. Jede Stufe: +1 Geräteplatz, +1 Ausstattungsplatz, +1 Thekenplatz, mehr Gäste und ein neues Bild vom selben Haus (das alte als Vorlage, Bildname pro Stufe, weil Links eine Woche gecacht werden). Ohne Bestwerte wächst kein Haus.

**Bewertungen** (`ragnarok/reviews.py`):
- Höchstens eine neue pro Gym alle 10 Stunden.
- Python wählt den Gast aus den Bewohnern des Viertels, gewichtet nach Anziehung, dazu den Namen.
- Python vergibt die Sterne: aus der Anziehung für diesen Typ und der Pflege, staubige Geräte kosten deutlich.
- Python liefert die Fakten: Geräte mit Stufe und Pflege, Ausstattung, was dem Gast fehlt, die Theke.
- Das LLM schreibt einen witzigen Satz aus der Sicht des Gastes. Ohne LLM steht eine eigene Zeile.
- Auf der Karte erscheint ein Sprechblasen-Symbol mit der Zahl neuer Bewertungen.

**Theke** (`ragnarok/bar.py`):
- **Was ein Produkt ist:** Auf die Theke kommt nur, was man selbst isst. Ein Produkt ist ein Lebensmittel, das im letzten Jahr an mindestens 3 Tagen getrackt wurde. Es hat echte Werte: Die Portion ist der Median der getrackten Mengen, die Nährwerte ergeben sich aus dem Getrackten.
- **Wechselndes Essen:** Das ist realistisch so gelöst: Was eine Weile nicht gegessen wurde, bleibt ein Jahr im Rezeptbuch. Neues kommt dazu, sobald es am dritten Tag getrackt ist. Was in den letzten 7 Tagen gegessen wurde, ist frisch und kommt etwas besser an.
- **Was die Gäste wollen:**
  - Krieger: Proteindichte.
  - Arbeiter: satt machen.
  - Ältere: Ballaststoffe, wenig Zucker.
  - Studenten: Süßes und Schnelles.
  - Händler: Abwechslung (verschiedene Kategorien).
- **Bilder:** Jedes Produkt bekommt ein eigenes Bild, sobald es zum ersten Mal auf eine Theke kommt: Ein Textmodell beschreibt auf Englisch, wie eine Portion aussieht (ohne Marke und Schrift), dann zeichnet die Bildpipeline es auf einem Holzbrett im Stil der Theke (etwa 3,5 Cent). Das Bild bleibt für immer und gilt für alle Gyms (Tabelle `ragnarok_product_images`). Bis dahin und im Rezeptbuch steht eines der 12 Kategoriebilder (Shake, Quark, Riegel, Hafer, Obst, Brot, Ei, Fleisch, Nüsse, Käse, Getränk, Teller), per Wortregel; die Regeln vergleichen kleingeschrieben mit „ss“ statt „ß“.
- **Plätze:** 2, plus 1 je Ausbau.

**Karte:**
- Über jedem Gym eine Gold-Blase mit dem Speicherstand; sie leuchtet, wenn er voll ist, und beim Antippen steigt „+Gold“ auf.
- In der Kopfzeile stehen Gold und Eisen.
- Bewohner gehen sichtbar in Gyms mit Gästen hinein und kommen wieder heraus.
- Herzstücke stehen vor dem Haus, mit ihrer Stufe in Gold.

**Bilder:** 12 Ausstattungsstücke und 12 Theken-Kategorien, 0,96 $.

**Noch offen** (spätere Phasen): Bewertungen mit Bezug auf die Karte der Theke ausbauen, Hinweis „neu im Rezeptbuch“, Heid weist auf einen möglichen Ausbau hin, Deko für die Stadt.

## 15. Phase 5: Das Wesen der Woche (13.12.2026, entschieden und gebaut)

Gegenüber Abschnitt 5 vereinfacht, nach der Frage, ob das Spiel das Training stört: keine Challenges, kein Maximalversuch.

- **Ein Wesen pro Woche für alle** (`ragnarok_beasts`), beim ersten Öffnen der Woche angelegt, ohne Scheduler. Das LLM wählt eins aus einer echten Mythologie, das es noch nicht gab (Name, Mythologie, Beiname, Steckbrief, englische Beschreibung); ohne Antwort eins aus einer festen Liste. Die Bildpipeline zeichnet es (etwa 4 Cent pro Woche).
- **Jeder kämpft allein** (`ragnarok_fights`): bis Sonntag 24 Uhr; erscheint es später als Freitag, bis zum Sonntag danach.
- **Leben:** 85 % der eigenen XP pro Woche aus den 28 Tagen vor dem Kampf, aus den echten Daten gerechnet (auch vor dem Spielstart), ohne Meilensteine, mindestens 150 pro Woche; auf die Kampftage umgerechnet.
- **Schaden = die XP der Kampftage** aus dem Spielprotokoll, dazu pro Satz an einem Herzstück 3 × (1 + 0,5 × √Stufe). Kein passiver Schaden.
- **Ziel:** ein zufälliges Viertel mit eröffnetem Gym.
- **Sieg:** sobald das Leben null ist; 30 % des Lebens als Gold (mindestens 150), 2 Eisen, goldener Eintrag im Bestiarium.
- **Niederlage:** Die Gyms des Viertels liegen in Trümmern (keine Gäste, kein Gold, nicht eingesammeltes Gold ist weg, keine Bewertungen). Wiederaufbau mit einem ganz normalen Training, in dem ein Herzstück des Gyms vorkommt.
- **Karte:** Lebensleiste unter der Kopfzeile, beim Öffnen laufen die Treffer seit dem letzten Besuch ab (Bestwerte erschüttern den Bildschirm), das Wesen ragt halb durchsichtig hinter dem angegriffenen Viertel auf und zuckt bei Treffern. Steckbrief mit allen Treffern und dem Bestiarium. Trümmer zeigen den Rohbau grau.

## 16. Phase 7: Ragnarök außerhalb des Spiels (13.12.2026, gebaut; Phase 6 übersprungen, Saisons weggelassen)

- **Schalter „Ragnarök spielen“** in den Einstellungen (`ragnarok_enabled` in `/api/preferences`, Standard an). Aus: kein Ragnarök-Tab, keine Karte auf Home, keine Seite in der Trainings-Story. Die Stadt bleibt erhalten.
- **Seite in der Story nach dem Training** (`GET /api/ragnarok/strike/{session_id}`): was dieses Training dem Wesen angetan hat (Sätze, Bestwerte, Herzstück-Bonus), die Lebensleiste vorher und nachher, ein Fall des Wesens mit Beute, aufgestiegene Herzstücke. Keine Seite, wenn das Training keinen Treffer hatte. Der Aufruf gleicht das Spielprotokoll ab, wie ein Besuch der Stadt.
- **Karte auf Home** (`GET /api/ragnarok/summary`): das Wesen mit Leiste und Ziel, darunter eine Zeile nur, wenn etwas wartet (Trümmer, Prüfung, mindestens 20 Gold, neue Bewertungen). Tipp öffnet Ragnarök.
- **Heid erklärt alles**: feste Texte zu Trümmern, Gyms, Wesen, Herzstücken und Pflege, Gold und Ruf, Ausstattung und Theke, Ausbau und Eisen, Schmiede und Prüfungen. Jedes Thema einmal von selbst, sobald es zählt (eins pro Besuch, gespeichert in `ragnarok_profiles.tutorials`), und jederzeit über „Frag Heid“ (Tipp auf Heid).
- **Offen:** Rückblicke mit Stadt und Kämpfen (7c), Saisons.

## 17. Das Jahr 2027: eine Währung, Walhall, Ragnarök (13.12.2026, entschieden und gebaut)

Ragnarök ist ein Event für ein Jahr: Dezember 2026 ist der Prolog, am 31.12.2027 wird die Stadt archiviert, danach kommt ein neues Spiel. Matti spielt dasselbe Event in seiner eigenen Stadt.

- **Nur noch Gold.** Eisen ist weg (das vorhandene wurde einmal zu je 100 Gold). Gold kommt von Gästen, für jeden Tag mit neuem Bestwert (60), jede bestandene Prüfung (400) und jedes besiegte Wesen (so viel wie seine Kraft, mindestens 300).
- **Investition:** Gyms gründen (das erste gratis, dann 1.000 / 4.000 / 9.000 / 16.000 …), Ausbau II bis V (1.200 / 3.500 / 8.000 / 16.000, jede Stufe +55 % Gäste), Ausstattung 500 bis 2.000. Herzstück-Stufen zählen das ganze Jahr (Qualität 1 + 0,22 · √Summe der Stufen, ohne Deckel).
- **Walhall** hinter der Schmiede, das Ziel des Jahres: 8 Abschnitte für zusammen 340.000 Gold (13.000 bis 72.000), jeder mit eigenem Bild.
- **Wehrkraft** multipliziert jeden Treffer: +4 % je Ausbaustufe, +5 % je weiterem eröffneten Gym, +6 % je Walhall-Abschnitt; Gyms in Trümmern zählen nicht.
- **Die Wesen wachsen** bis Ragnarök um 80 %. Eine Niederlage legt das Viertel in Trümmer und kostet jedes Gym dort sein teuerstes Stück Ausstattung.
- **Ragnarök** vor Weihnachten: Fenrir (15.–21.11.), Jörmungandr (22.–28.11.), Surtr (29.11.–5.12.), Leben das 1,6- / 1,9- / 2,3-fache einer normalen Woche des Spielers. Danach Julfrieden ohne Wesen bis Silvester.
- **Im Blick:** Kopfzeile „Walhall 3/8 · ×1,42 · noch 41 Wochen“; das Walhall-Blatt zeigt, welche Welle mit einer normalen Woche schon fällt.
- **Durchgerechnet** (Simulation, 3 Spielertypen × 20 Läufe): regulär (3 Einheiten pro Woche) vollendet Walhall Mitte November, stark im September, schwach schafft etwa 6 von 8. Niederlagen im Jahr: etwa 6 / 2 / 13.
- **Noch offen:** Epilog mit Schlussgemälde je nach geschafften Wellen und das Archiv am 31.12.2027 (vor November 2027 bauen).

## 18. Phase 8: Pause (13.12.2026, gebaut)

Wer krank oder im Urlaub ist, pausiert seine Stadt: über „Frag Heid“ oder den Steckbrief des Wesens. Die Pause beginnt sofort und endet mit „Weiter spielen“; eine Pause, die am selben Tag endet, hinterlässt nichts.

- **Wesen:** Es wartet. Solange die Pause läuft, gibt es keine Niederlage und kein neues Wesen. Danach läuft der Kampf ab dem Tag des Weiterspielens mit genau den Tagen weiter, die beim Pausieren noch übrig waren. Eine Pause rettet also keinen Kampf, der verloren gegangen wäre.
- **Ragnarök wartet nicht:** Ein Kampf darf nicht über seine Welle hinaus (und ein normales Wesen nicht in Ragnarök hinein) laufen. Fehlende Tage nehmen ihm stattdessen anteilig Leben. Endet er mitten in der Pause, ist er „verschont“: keine Trümmer, aber auch kein Sieg.
- **Pflege:** Pausierte Tage zählen nicht als Tage ohne Training; Herzstücke setzen keinen Staub an.
- **Prüfung:** Sie ruht (keine Wertung, keine neue Prüfung) und beginnt nach der Pause mit allen acht Tagen von vorn.
- **Sonst:** XP, Gold und Bestwerte laufen weiter. Die Story-Seite nach dem Training und die Karte auf Home bleiben aus.
- **Technik:** Tabelle `ragnarok_pauses` (Beginn, letzter Tag), `Snapshot.paused` mit allen pausierten Tagen, `POST /api/ragnarok/pause {on}`; Tests in `tests/test_ragnarok_pause.py`.

## 19. Preis nach Nutzen (13.12.2026, gebaut)

Jede Ausbaustufe und jedes Stück Ausstattung soll sich immer lohnen. Deshalb gibt es keine festen Preise mehr: Alles kostet genau so viel Gold, wie es diesem Gym in sechs Wochen einbringt. Ab November wird das Fenster kürzer (die Hälfte der Tage bis Silvester, mindestens eine Woche), damit sich auch späte Käufe bis Jahresende noch auszahlen.

- **Grundlage des Preises:** das Gym bei voller Pflege, mit neutralem Ruf und ohne Theke. Die Theke kostet nichts und lässt alles nur schneller zurückfließen; verstaubte Geräte oder Trümmer machen nichts billiger.
- **Ausbau:** Jede Stufe fasst 40 % mehr Gäste als die vorige (Stufe V: ×3,84). Dazu je ein Platz mehr für Gerät, Ausstattung und Theke und +4 % Wehrkraft, die im Preis nicht eingerechnet sind.
- **Ausstattung:** Was den Bewohnern des Viertels nichts bringt, wird nicht angeboten („Hier wohnt kaum jemand, der das mag“). Der Laden sortiert nach dem, was es bringt. Eine Niederlage nimmt das Stück, das die Leute im Viertel am meisten anzieht.
- **Folge:** Ausbauen und Ausstatten ist immer richtig; wer alles ausgebaut hat, steckt sein Gold in Walhall. In der Simulation (drei Spielertypen, je 20 Läufe) sind die Gyms eines regulären Spielers etwa im April voll ausgebaut.
- **Walhall neu:** 20.000 / 30.000 / 42.000 / 55.000 / 70.000 / 90.000 / 160.000 / 280.000 Gold (zusammen 747.000), die letzten beiden Abschnitte sind das große Finale. Ergebnis: regulär fertig Mitte November (Woche 46), stark Anfang September (Woche 38), schwach knapp 6 von 8 Abschnitten. Niederlagen im Jahr: etwa 4,5 / 1,2 / 12,5.
