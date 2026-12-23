# Testsatz für „Text oder Foto“

Misst, wie nah die erkannte Mahlzeit an der Wahrheit liegt.

| Datei | Inhalt |
|---|---|
| `text_cases.json` | 50 Eingaben als Text, eingefroren |
| `photo_cases.json` | 50 Fotos (40 gewogene Teller, 10 Verpackungen), eingefroren |
| `*_dev.json` | getrennte Fälle zum Entwickeln |
| `photos/` | Bilder zu beiden Fotodateien |
| `run.py` | schickt die Fälle durch die echte Pipeline |
| `score.py` | vergleicht mit der Wahrheit |
| `results/` | gespeicherte Läufe, zum Vergleichen ohne neue Kosten |

**Falsch** ist ein Fall, wenn die Kalorien der Mahlzeit um mehr als 25 % *und* mehr als 25 kcal danebenliegen. Was nicht in der Liste landet, zählt 0 kcal.

## Regeln

- Prompts und Schwellen nur an den `_dev`-Fällen einstellen.
- Den eingefrorenen Satz erst laufen lassen, wenn die Änderung fertig ist.
- Wer danach an diesem Satz nachbessert, braucht für die nächste Messung neue Fälle.

## Starten

Nötig sind `OPENROUTER_API_KEY` und `FOOD_CATALOG_DATABASE_URL` (importierter Katalog mit Embeddings).

```bash
cd backend/evals/smart_track
python run.py text  --out text.json
python run.py photo --out photo.json
python run.py photo --out gewogen.json --weighed      # Teller mit Gesamtgewicht
python run.py text  --out alt.json --backend /pfad/zu/anderem/backend
python score.py alt.json text.json --list
```

Jeder Fall wird sofort gespeichert. Ein abgebrochener Lauf geht mit demselben `--out` weiter; für einen neuen Lauf eine neue Datei angeben.

## Herkunft der Wahrheit

- Teller: Nutrition5k (Google Research, CC BY 4.0), jede Zutat einzeln gewogen.
- Grundzutaten und Gerichte: BLS 4.0, fehlende Gerichte aus USDA FNDDS.
- Markenprodukte und Verpackungen: Nährwertangaben aus Open Food Facts (ODbL), Packungsfotos ebenfalls von dort (CC BY-SA 3.0, `pack_<Barcode>.jpg`).

Die BLS-Werte nutzt auch die App. Bei Grundzutaten misst der Test also das Erkennen und Zuordnen, nicht die Tabelle selbst.

## Stand 23.12.2026 (zwei Läufe)

| | alt | neu |
|---|---|---|
| Texte falsch von 50 | 10 / 10 | 2 / 1 |
| Fotos falsch von 50 | 23 / 25 | 15 / 15 |
| Sekunden Text / Foto | 2,7 / 7 | 5,4 / 7 |
| Cent je Text / Foto | 0,02 / 0,29 | 0,19 / 0,35 |
