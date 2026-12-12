# Ragnarök – Spielkonzept für Forge (Entwurf)

Stand: 12.12.2026, Entwurf v4. v1 bis v3 hat Robert durchgesprochen; seine Entscheidungen sind eingearbeitet und in Abschnitt 11 aufgelistet. Das Spiel heißt **Ragnarök**. Ersetzt die Feuerprobe (ihr Konzept und Code liegen in der Git-Geschichte, Commit 280daef und Folgende). Alle Zahlen stammen aus den echten Daten bis 12.12.2026.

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

- **Die Schmiede** steht in der Mitte, wie das Rathaus in Clash of Clans. Ihre Stufe ist dein Rang aus XP.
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
- Es zählen nur Arbeitssätze mit höchstens 12 Wiederholungen, weil Epley darüber überschätzt.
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
  - Jedes Gym wird einzeln mit einem **Maximalversuch** wieder aufgebaut: Ein Satz muss den bisherigen Bestwert der Übung (e1RM) erreichen oder schlagen. Ob mit 1 oder 10 Wiederholungen, entscheidet man selbst; es zählen Sätze bis 12 Wiederholungen. Das hat echte Fallhöhe, gerade in einer Diät.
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
- Im Korridor gibt es den vollen Treffer zum Wochenende, auf dem Weg dorthin die Hälfte. **Schneller als geplant bringt nie einen Bonus**, ebenso wenig ein größeres Defizit oder ein größerer Überschuss.
- „Tag im Ziel“ (±10 % Kalorien, Protein ≥ 90 %) gibt es heute nur im Frontend. Das Backend braucht dieselbe Definition.

## 8. Rang und Währung

- **XP** gibt es für alle Handlungen. Der Rang ist die Schmiede-Stufe (die Ränge Lehrling bis Altmeister der Feuerprobe lassen sich übernehmen).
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

**Phase 1 – Fundament**
- **1a Der Ragnarök-Tab:** ein Tab in der Mitte der Navigation (5 Tabs). Darin die leere Stadt bei Nacht, die Schmiede in der Mitte und das Raster der Viertel. Dazu eine Vorschau-Seite mit erfundenen Daten. Home bleibt vorerst unberührt.
- **1b Spielprotokoll, XP und Schmiede-Stufe:** das Protokoll nach dem Zunftbuch-Muster, XP aus Training, Essen und Wiegen, die Schmiede-Stufe mit einem Aufstiegs-Moment.
- **1c Bestwerte vereinheitlichen:** ein Schlüssel (Übungs-ID mit Maschinen-ID), Sätze bis 12 Wiederholungen, die Schrittweite pro Übung und Maschine.
- **1d Bildpipeline:** Generierung über OpenRouter, Freistellen mit rembg im Backend, Speicher in R2, Stil-Vorbild C und eine einheitliche Rautenplatte für Gebäude.

**Phase 2 – Gebäude**
- **2a Das erste Gym:** Grundstein nach 3 Einheiten, Fundament, Gym gründen (die Übung wählt man selbst), Stufen mit +2,5 %, Gym-Seite.
- **2b Wachsen sehen:** ein neues Bild alle 3 Stufen mit dem alten als Vorlage, Gerüst und Bau-Animation, dazwischen Stufenschild, Fahnen und Glut.
- **2c Mehr Plätze, die Viertel:** die Freischaltkurve, Gyms nach Muskelgruppen in ihren Vierteln, Platzierung im Raster.
- **2d Pflege:** aktiv, staubig und gehalten, die Pause der Stadt.

**Phase 3 – Währung**
- **3a Gold:** Einkommen der Gyms und die Anzeige.
- **3b Ausgaben:** Deko für Stadt und Gyms, Kosmetik für den Schmied.
- **3c Essen und Gewicht im Spiel:** „Tag im Ziel“ im Backend, die Plankurve mit Korridor, Belohnung dafür.

**Phase 4 – Bosse**
- **4a Bestiarium und Wesen der Woche:** Ein Scheduler lässt jeden Montag das LLM ein neues Wesen aus einer echten Mythologie wählen, das es noch nicht gab. Es schreibt einen Steckbrief mit Herkunft, Beschreibung, Sage, ein paar Fakten und einem Spruch. Danach entsteht das Bild (Stil C, hochkant, Blick nach unten, freigestellt), etwa 3–4 Cent pro Woche. Ein Wesen der Woche für alle, die Bestiarium-Seite.
- **4b Der Angriff:**
  - Das Wesen steht groß und halb durchsichtig hinter der Stadt; die Skyline schneidet es ab, und es blickt hinunter auf sein Ziel-Viertel.
  - Lebenspunkte aus dem eigenen Vier-Wochen-Mittel.
  - Ein Bild pro Wesen; Treffer, Vorbeugen, Versinken und Hieb sind Animation.
- **4c Schaden:** passiv aus aktiven Gyms pro Stunde, aktiv aus Training, Bestwert-Volltreffern, Essen, Wiegen und Trend, dazu Funkenflug und Treffer-Animationen.
- **4d Ausgang:** Sieg mit Beute und Eintrag im Bestiarium; Niederlage mit dem Viertel in Trümmern und dem Wiederaufbau per Maximalversuch.

**Phase 5 – Multiplayer**
- **5a Raids:** hosten und beitreten, ein gemeinsamer Lebensbalken; der Raid ersetzt den eigenen Koloss.
- **5b Schwierigkeitsstufen:** Einsatz und Beute, die Wertung zum Spaß.

**Phase 6 – Langzeit**
- **6a Ragnarök auf Home**, sobald klar ist, wie es sich einfügt.
- **6b Wochen- und Monats-Recap** zeigen die Stadt und die Kämpfe.
- **6c Saisons und Ereignisse**, Günther, falls es bis dahin eine gute Idee gibt.

## 11. Entschieden und offen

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
- Die Stadt lässt sich pausieren.
- „Gehalten“ heißt ein Gewichtsschritt, nicht 97 %.
- Die Feuerprobe fliegt als Phase 0 komplett raus, auch aus der Datenbank.
- **Günther** ist geparkt, bis es eine gut durchdachte Idee für ihn gibt.

**Offen:** werden in den einzelnen Phasen besprochen.
