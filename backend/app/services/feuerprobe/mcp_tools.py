"""The Feuerprobe for MCP clients: the rules, the standing with its reasons, the Zunftbuch and the courts.

Read only. Everything goes through the same views as the app, so the rival's private inputs
(calories, protein, body weight unless both chose open cards) and sealed cards stay hidden exactly
as they do there. The numbers in the rules come from the code (``rules``, ``courts``, ...), so the
documentation cannot drift from what is actually computed.
"""
from __future__ import annotations

import uuid
from collections import defaultdict
from datetime import date
from typing import Any

from sqlalchemy.orm import Session

from app.models import FeuerprobeBooking, User
from app.services import muscles as muscle_catalogue
from app.services.feuerprobe import courts, data, engine, months, orders, rules, service
from app.services.feuerprobe.format import de


class FeuerprobeToolError(ValueError):
    """A request the tools cannot answer (unknown topic, line or court)."""


# ── rules ────────────────────────────────────────────────────────────────────────

def _pct(value: float, digits: int = 0) -> str:
    return f"{de(value * 100, digits)} %"


def _topics() -> dict[str, dict[str, Any]]:
    glow = ", ".join(f"ab {de(t)} °C {name}" for t, name in rules.GLOW)
    ranks = ", ".join(f"{name} ab {de(t)} Glut" for t, name in rules.RANKS)
    bands = {phase: f"{_pct(lo)} bis +{_pct(hi)}" for phase, (lo, hi) in rules.KCAL_BANDS.items()}
    milestones = ", ".join(f"{p} % → {de(f)} · D" for p, f in rules.MILESTONES)
    card = lambda c: {"id": c.id, "name": c.name, "stapel": c.stack, "bewertet": c.what, "mal_D": c.with_d}  # noqa: E731
    return {
        "grundlagen": {
            "titel": "Funken, Glut, glimmend und der Abstich",
            "kurz": "Jede Leistung bringt Funken. Sie stehen als Zeile im Zunftbuch und lassen sich nachrechnen.",
            "regeln": [
                "Funken entstehen nur aus Regeln mit ID und Version (z. B. R-KCAL v2). Jede Buchung ist eine Zeile im Zunftbuch.",
                "Glimmende Funken sind vorläufig. Beim Abstich um 04:00 Uhr (Europe/Berlin) für den Vortag werden sie Glut, also fest, oder verfallen.",
                "Das Zunftbuch wird nie überschrieben: Änderungen an den Daten erzeugen Korrektur-, Storno- oder Info-Zeilen.",
                "Status einer Zeile: glimmend (vorläufig), Glut (fest), ausgesetzt (Plausibilität prüft), storniert, nachgetragen (zählt, aber markiert).",
                "Temperatur, Glut, Rang, Glutfront und Führungstage sind nichts anderes als Summen über diese Zeilen.",
            ],
        },
        "temperatur": {
            "titel": "Temperatur",
            "kurz": "Wie heiß dein Feuer gerade brennt: alle Funken, aber ältere zählen immer weniger.",
            "formel": f"Hitze = Σ Funken · ½^(Alter in Tagen : {de(rules.HALF_LIFE_DAYS)}); Temperatur = min({de(rules.TEMP_MAX)}, {de(rules.TEMP_START)} + {de(rules.TEMP_SCALE, 1)} · Hitze) °C",
            "werte": {"halbwertszeit_tage": rules.HALF_LIFE_DAYS, "gluehfarben": glow},
            "warum": "Nichts wird je uneinholbar: Ein Vorsprung schmilzt genauso wie ein Rückstand. Eine Krankheitswoche kostet etwas, entscheidet aber nichts.",
        },
        "glutfront": {
            "titel": "Glutfront",
            "kurz": f"Die Naht zwischen beiden Feuern: dein Anteil an den Funken der letzten {rules.FRONT_WINDOW_DAYS} Tage.",
            "formel": (f"Anteil = Funken_du : (Funken_du + Funken_Gegner), jeweils die Summe der letzten {rules.FRONT_WINDOW_DAYS} Tage "
                       "ohne Halbieren; gezählt werden nur Funken ab dem Duellstart"),
            "warum": ("Sieben Tage enthalten jeden Wochentag genau einmal: Wer gleich viel leistet, steht bei 50 %, egal an welchen Tagen "
                      "und wie oft trainiert wird. Funken vor dem Duell geben keinen Vorsprung. Die Temperatur halbiert weiter, die Front nicht."),
        },
        "fuehrungstage": {
            "titel": "Führungstage",
            "kurz": f"An wie vielen Abstichen du klar vorne lagst: Anteil mindestens {_pct(rules.LEAD_SHARE)}.",
            "formel": f"Beim Abstich: Anteil ≥ {_pct(rules.LEAD_SHARE)} → Führungstag; zwischen {_pct(1 - rules.LEAD_SHARE)} und {_pct(rules.LEAD_SHARE)} bekommt keiner einen",
            "warum": ("52 % heißt: rund 8 % mehr Funken in der Woche als der Gegner. Ein knapper Unterschied ist kein Vorsprung. "
                      "Führungstage gehören dem Paar und bleiben für immer, entscheiden aber nicht über den Einsatz."),
        },
        "rang": {
            "titel": "Rang",
            "kurz": "Die Summe aller Glut, persönlich und über alle Duelle. Der Rang fällt nie.",
            "werte": {"raenge": ranks},
        },
        "einsatz": {
            "titel": "Monatseinsatz und Monatsbilanz",
            "kurz": "Einmal im Monat legt ihr einen Einsatz fest. Wer im Kalendermonat mehr Funken sammelt, gewinnt ihn.",
            "regeln": [
                f"Vorschlagen und annehmen geht in den ersten {months.STAKE_DAYS} Tagen des Monats. Wer ablehnt, kann selbst vorschlagen. „Ohne Einsatz“ blendet die Frage für einen selbst aus.",
                "Ohne Einigung bis zum Ende der Frist läuft der Monat ohne Einsatz.",
                f"Der Einsatz aus dem Fehdehandschuh gilt für den ersten Monat. Hat der Startmonat weniger als {courts.MIN_MONTH_DAYS} Duelltage, ist der erste Monat der nächste.",
                f"Gewinner: mehr Funken vom 1. bis zum Letzten, mit Gerichten und Bahnen. Unter {de(months.TIE, 1)} Funken Abstand ist es ein Gleichstand.",
                f"Die Bilanz wird nach dem Monatsgericht geschrieben. Hängt das Gericht, wartet sie höchstens {months.COURT_WAIT_DAYS} Tage. Ein späteres Urteil oder ein Einspruch rechnet sie neu.",
                "Die Glutfront läuft einfach weiter, nichts wird zurückgesetzt.",
            ],
        },
        "saetze": {
            "titel": "Sätze (R-SATZ)",
            "kurz": "Jeder Arbeitssatz zählt für seine Muskelgruppe in der Woche (Montag bis Sonntag), nicht gegen den Plan.",
            "formel": (f"pro Muskelgruppe und Woche: Funken = {de(rules.SET_MAX)} · (1 − e^(−Sätze : {de(muscle_catalogue.VOLUME_SCALE)})); "
                       f"die Gruppe des Hauptmuskels zählt 1 Satz, jede andere genannte Gruppe {de(rules.SECONDARY_WEIGHT, 1)}, höchstens 1 pro Satz"),
            "werte": {"gruppen": list(muscle_catalogue.GROUPS.values()),
                      "kurve": {str(n): round(rules.set_curve(n), 1) for n in (4, 8, 10, 12, 16, 20)}},
            "regeln": [
                "Die ersten Sätze einer Gruppe bringen am meisten, ab etwa 16 Sätzen pro Woche kaum noch etwas.",
                "Ausgewogen gewinnt: 10 + 10 Sätze auf zwei Gruppen bringen deutlich mehr als 20 auf eine.",
                "Partien (z. B. Trizeps langer Kopf, hintere Schulter) zeigen, was trainiert wurde; gezählt wird pro Gruppe.",
            ],
            "warum": "Studien zeigen mehr Wachstum mit mehr Sätzen, aber mit abnehmendem Zusatznutzen. Häufigkeit ist bei gleicher Satzzahl fast egal.",
        },
        "rekorde": {
            "titel": "Rekorde (R-PR)",
            "kurz": "Ein neuer Bestwert im geschätzten Maximalgewicht (e1RM) einer Übung.",
            "formel": (f"e1RM = Gewicht · (1 + Wdh : 30), nur 1 bis {rules.PR_MAX_REPS} Wdh; Funken = {de(rules.PR_BASE)} · E · M · P; "
                       f"M = min({de(rules.PR_M_CAP)}, Δ : {_pct(rules.PR_STEP, 1)}) · (½ + ½ · e^(−((Δ − {_pct(rules.PR_PEAK)})⁺ : {_pct(rules.PR_FALL)})²)); "
                       "E = 0,5 + 0,5 · min(1, frühere Trainingstage der Übung im Monat : 3); "
                       f"P = D im Defizit, 1 : (1 + {de(rules.PR_A, 1)} · ln(1 + r : {_pct(rules.D_SCALE, 1)})) im Überschuss (ohne Deckel), 1 beim Halten"),
            "regeln": [
                f"M wächst linear bis +5 % (Aufteilen in kleine Rekorde bringt nichts extra). Über +{_pct(rules.PR_PEAK)} fällt M wie eine Glocke, aber nie unter die Hälfte.",
                "P: Im Defizit sind Rekorde schwer und zählen mehr, im Überschuss kommen sie leichter, je mehr gegessen wird.",
                "Ohne Verbrauchsschätzung (die ersten 2 bis 3 Wochen) kommt die Lücke für P aus dem Tempo des Gewichtsziels: kg pro Tag · 7.700 kcal.",
                "Ein e1RM-Sprung über 30 % wird ausgesetzt (R-PLAUS).",
                f"Einbrennen: Die ersten {rules.BURN_IN_SESSIONS} Trainingstage einer Übung setzen nur den Bestwert.",
                f"Wiedereinstieg nach mehr als {rules.REENTRY_DAYS} Tagen Pause setzt nur den Bestwert neu.",
            ],
            "warum": "Eine neue Übung soll nicht bestraft und nicht mit billigen Anfangsrekorden belohnt werden.",
        },
        "schwierigkeit": {
            "titel": "Schwierigkeitsfaktor D",
            "kurz": "Wer ein schwereres Ernährungsziel hat (große Lücke zum Verbrauch), bekommt mehr Funken.",
            "formel": f"D = 1 + a · ln(1 + r : {_pct(rules.D_SCALE, 1)}); r = |Ziel − Verbrauch| : Verbrauch; a = {de(rules.D_A['defizit'], 1)} im Defizit, {de(rules.D_A['ueberschuss'], 1)} im Überschuss",
            "regeln": [
                f"Die Lücke zählt höchstens bis zum gesunden Tempo: Defizit ≤ {de(rules.MAX_DEFICIT_PER_KG)} kcal pro kg (≈ 1 %/Woche), Überschuss ≤ {de(rules.MAX_SURPLUS_PER_KG, 1)} kcal pro kg (≈ 0,5 %/Woche).",
                "Ohne Verbrauchsschätzung (erst nach etwa 2 bis 3 Wochen Tracken und Wiegen) ist D = 1.",
            ],
        },
        "kalorien": {
            "titel": "Kalorien (R-KCAL)",
            "kurz": "Beim Abstich: Wie nah lag der Tag am Kalorienziel?",
            "formel": (f"im Band: 30 · D; außerhalb: 20 · e^(−(x : w)²) · D mit x = Abstand zum Band, w = {_pct(rules.KCAL_WIDTH_OVER)} darüber, "
                       f"{_pct(rules.KCAL_WIDTH_UNDER, 1)} darunter"),
            "werte": {"baender": bands},
            "regeln": [f"0 Funken bei weniger als {de(rules.COMPLETE_DAY_KCAL)} kcal oder weniger als {_pct(rules.KCAL_STARVE_SHARE)} des Ziels (kein Belohnen von Hungertagen)."],
        },
        "protein": {
            "titel": "Protein (R-PROT)",
            "kurz": "Beim Abstich: Proteinziel erreicht?",
            "formel": "erreicht: 30; sonst 20 · e^(−(Fehlanteil : 12 %)²)",
            "regeln": [f"Das gezählte Ziel liegt zwischen {de(rules.PROTEIN_MIN_PER_KG, 1)} und {de(rules.PROTEIN_MAX_PER_KG, 1)} g pro kg Körpergewicht."],
        },
        "tracken": {
            "titel": "Tracken (R-TRACK)",
            "kurz": "Der erste Ernährungseintrag des Tages bringt 5 Funken.",
            "regeln": [f"Glimmt bis zum Abstich; fest, wenn der Tag mindestens {de(rules.COMPLETE_DAY_KCAL)} kcal hat."],
        },
        "wiegen": {
            "titel": "Wiegen und Serie (R-WIEG)",
            "kurz": "Einmal pro Tag wiegen, die Serie macht es wertvoller.",
            "formel": "5 · (1 + 0,5 · ln(1 + Serie : 7)); Serie = Tage in Folge davor",
            "regeln": ["Ein verpasster Tag pro Kalenderwoche wird verziehen (Joker), ein zweiter bricht die Serie."],
        },
        "trend": {
            "titel": "Wochentrend (R-TREND)",
            "kurz": "Montags: Wie gut passt das Gewichtstempo der Woche zum Ziel?",
            "formel": (f"{de(rules.TREND_BASE)} · D · T · c; q = Ist-Tempo : Soll-Tempo; T = e^(−((q − 1) : w)²), w = {de(rules.TREND_WIDTH_SLOW, 1)} zu langsam, "
                       f"{de(rules.TREND_WIDTH_FAST, 1)} zu schnell; c = 1 : (1 + (σ : |Soll|)²)"),
            "regeln": [
                f"Das Soll-Tempo ist auf gesund gedeckelt: Abnehmen ≤ {_pct(rules.HEALTHY_LOSS_SHARE)}, Zunehmen ≤ {_pct(rules.HEALTHY_GAIN_SHARE, 1)} des Körpergewichts pro Woche.",
                f"Der Trend kommt aus einer Regression über {engine.TREND_WINDOW_DAYS} Tage; σ ist ihre Unsicherheit. Zu schnell wird härter bestraft als zu langsam.",
            ],
        },
        "meilensteine": {
            "titel": "Meilensteine (R-MEIL)",
            "kurz": "Anteil des Wegs vom Startgewicht zum Zielgewicht, gemessen am Trend.",
            "werte": {"stufen": milestones},
        },
        "auftraege": {
            "titel": "Aufträge (R-AUFTRAG)",
            "kurz": "Jede Woche drei persönliche Aufgaben: Training, Ernährung, Waage. Aus den eigenen Daten erzeugt, sodass sie etwa jede zweite Woche klappen.",
            "formel": f"Training {de(rules.ORDER_FUNKEN)}, Ernährung und Waage {de(rules.ORDER_FUNKEN)} · D",
            "regeln": [
                "Ausgewertet beim Montags-Abstich, gebucht auf den Sonntag.",
                "Ein Auftrag misst nur, was keine Standardregel misst. Ausnahme: Der Rekord-Auftrag zahlt statt der PR-Funken dieser Übung.",
                f"Vorlagen: Zielsatz oder Plateau-Brecher (Training); Sonntag im Band, Zucker an {orders.SUGAR_DAYS} Tagen unter dem Limit, Ballaststoffe an {orders.FIBER_DAYS} Tagen, "
                f"an {orders.SAME_DAY_DAYS} Tagen am selben Tag eintragen (Ernährung); Montagsgewicht höchstens {de(orders.MONDAY_DENT_KG, 1)} kg über Freitag, "
                f"{orders.WEIGH_TIME_DAYS}-mal zur gewohnten Uhrzeit ±{orders.WEIGH_TIME_WINDOW} min wiegen (Waage).",
                "Vom Gegner sieht man nur offen, erfüllt oder verfehlt; Texte, die Kalorien oder Gewicht verraten würden, bleiben verdeckt.",
            ],
        },
        "bahnen": {
            "titel": "Bahnen und relative Kraft (R-BAHN)",
            "kurz": "Der direkte Vergleich auf gemeinsamen Freihantel-Übungen.",
            "formel": f"relative Kraft = e1RM : Körpergewicht^{de(rules.ALLOMETRIC, 2)}",
            "regeln": [
                "Neue Bahnen entstehen nur beim Monatsschluss: Der Zunftmeister prüft gleiche Bewegung, freie Gewichte (Lang- oder Kurzhantel, nie Kabel oder Maschine) und gleiche Zählweise.",
                "Gezählt wird ein Satz nur mit einer Wägung in den 7 Tagen davor.",
                f"Halter ist, wer am Monatsschluss vorne liegt: +{de(rules.LANE_HOLD)}.",
                f"Live-Eroberung ab dem Monat nach der Einstufung: mehr als {_pct(rules.LANE_MARGIN - 1)} besser als der andere (oder sein Vormonatswert) → +{de(rules.LANE_TAKE)} glimmend, höchstens {rules.LANE_TAKES_PER_MONTH} pro Bahn und Monat.",
            ],
            "warum": f"Körpergewicht^{de(rules.ALLOMETRIC, 2)}: Kraft wächst mit dem Muskelquerschnitt, Gewicht mit dem Volumen. Wer doppelt so schwer ist, ist nicht doppelt so stark.",
        },
        "gerichte": {
            "titel": "Gerichte des Zunftmeisters",
            "kurz": "Ein LLM-Richter bewertet, was Regeln nicht messen können. Er sieht die Daten beider, aber nur als Belege mit IDs.",
            "regeln": [
                f"Zwischengericht alle 14 Tage am Montag: 5 Karten aus der Zunftordnung, eine pro Stapel ({', '.join(courts.STACKS)}). Keine Karte zweimal hintereinander. {de(rules.COURT_POINTS['zwischen'])} Funken pro Stufe.",
                f"Monatsgericht beim Monatsschluss: 5 feste Karten, {de(rules.COURT_POINTS['monat'])} Funken pro Stufe, dazu ein Beiname. Nur für Monate mit mindestens {courts.MIN_MONTH_DAYS} Duelltagen.",
                "Stufe 0 bis 3 pro Karte, höchstens eine 3 pro Gericht. Ohne gültigen Beleg ist die Stufe 0. Karten mit „mal_D“ werden mit dem mittleren D des Zeitraums multipliziert.",
                "Die Karten werden beim Start des Zeitraums gezogen und versiegelt (SHA-256 aus Karten und Nonce). Vor dem Urteil kennt sie niemand, die App prüft das Siegel beim Öffnen.",
                f"Einspruch: einmal pro Monat, bis {courts.APPEAL_DAYS} Tage nach dem Urteil. Ein zweiter, unabhängiger Lauf urteilt neu, besser oder schlechter.",
            ],
            "zunftordnung": [card(c) for c in courts.CARDS],
            "monatskarten": [card(c) for c in courts.MONTH_CARDS],
        },
        "plausibilitaet": {
            "titel": "Plausibilität (R-PLAUS)",
            "kurz": "Feste Regeln statt LLM prüfen jeden Abstich auf Ausreißer.",
            "regeln": [
                "e1RM-Sprung über 30 % bei einer eingebrannten Übung; mehr als 50 Wiederholungen; Gewicht über dem 3-Fachen des Körpergewichts.",
                f"Körpergewicht mehr als {de(engine.PLAUS_WEIGHT_KG)} kg neben Trend oder Tageswert: fliegt nur aus dem Trend, die Wiege-Funken bleiben.",
                f"Tag über {de(engine.PLAUS_DAY_KCAL)} kcal oder doppelte Einträge; dieselben Sätze zweimal innerhalb von {engine.PLAUS_DUPLICATE_MINUTES} Minuten.",
                f"Mehr als {de(engine.PLAUS_SETS_PER_MINUTE)} Sätze pro Minute Einheitsdauer: zählt voll, aber als „nachgetragen“ markiert.",
                "Sonst werden die betroffenen Funken ausgesetzt. Korrigierte Daten werden sofort neu gerechnet, sonst entscheidet der Zunftmeister beim Monatsschluss.",
            ],
        },
        "sichtbarkeit": {
            "titel": "Was der Gegner sieht",
            "regeln": [
                "Sichtbar: Funken und Regel jeder Zeile, Sessions mit Sätzen und Gewichten, Rekorde, Bahnen mit relativer Kraft, ob ein Tag im Ziel war, die Urteile.",
                "Verdeckt: Kalorien, Protein, Lebensmittel, Körpergewicht, Fotos. Das Körpergewicht wird nur frei, wenn beide „Offene Karten“ wählen.",
                "Diese Tools zeigen genau dasselbe wie die App.",
            ],
        },
        "zeitplan": {
            "titel": "Wann was passiert",
            "regeln": [
                "Sofort: Sätze und Rekorde bei „Training beenden“; erster Ernährungseintrag und Wiegen glimmen; Live-Eroberungen glimmen.",
                "Täglich 04:00 Abstich für den Vortag: Glimmendes bestätigen, Kalorien und Protein bewerten, Plausibilität prüfen, Führungstag vergeben.",
                "Montag: Wochentrend, Aufträge auswerten und neue erzeugen; jeden zweiten Montag das Zwischengericht.",
                "Monatsschluss (Nacht nach dem letzten Tag): Monatsgericht, Bahnen einstufen und abrechnen, Monatsbilanz, Beinamen.",
            ],
        },
    }


def regeln(db: Session, user: User, *, thema: str | None = None) -> dict[str, Any]:
    topics = _topics()
    if thema in (None, ""):
        return {"themen": [{"thema": key, "titel": t["titel"], "kurz": t.get("kurz")} for key, t in topics.items()],
                "regelversionen": {rule: f"v{v}" for rule, v in rules.RULES.items()},
                "hinweis": "Mit thema=<thema> kommt ein Kapitel ganz, mit thema='alles' alle."}
    if thema == "alles":
        return {"kapitel": topics, "regelversionen": {rule: f"v{v}" for rule, v in rules.RULES.items()}}
    if thema not in topics:
        raise FeuerprobeToolError(f"Unbekanntes Thema {thema!r}. Möglich: {', '.join(topics)} oder 'alles'.")
    return {"thema": thema, **topics[thema]}


# ── standing ─────────────────────────────────────────────────────────────────────

RULE_LABEL = {
    "R-SATZ": "Sätze", "R-PR": "Rekorde", "R-TRACK": "Tracken", "R-KCAL": "Kalorien", "R-PROT": "Protein", "R-WIEG": "Wiegen",
    "R-TREND": "Wochentrend", "R-MEIL": "Meilensteine", "R-AUFTRAG": "Aufträge", "R-BAHN": "Bahnen",
    "G-ZWISCHEN": "Zwischengericht", "G-MONAT": "Monatsgericht",
}


def _breakdown(db: Session, user_id, since: date | None, today: date) -> list[dict[str, Any]]:
    """Where the heat comes from, per rule: the decayed Funken (what the temperature is made of) and the last 7 days."""
    query = db.query(FeuerprobeBooking.rule, FeuerprobeBooking.day, FeuerprobeBooking.funken).filter(FeuerprobeBooking.user_id == user_id)
    if since is not None:
        query = query.filter(FeuerprobeBooking.day >= since)
    heat: dict[str, float] = defaultdict(float)
    week: dict[str, float] = defaultdict(float)
    for rule, day, funken in query.all():
        if day > today:
            continue
        heat[rule] += funken * rules.decay((today - day).days)
        if (today - day).days < 7:
            week[rule] += funken
    rows = [{"regel": rule, "bereich": RULE_LABEL.get(rule, rule), "hitze": round(value, 1), "funken_7_tage": round(week.get(rule, 0.0), 1)}
            for rule, value in heat.items() if abs(value) >= 0.05 or abs(week.get(rule, 0.0)) >= 0.05]
    return sorted(rows, key=lambda row: -row["hitze"])


def _person(person: dict | None) -> dict[str, Any] | None:
    standing = (person or {}).get("standing")
    if not standing:
        return None
    return {"name": person["name"], "temperatur_c": standing["temperature"], "gluehfarbe": standing["glow"],
            "hitze": standing["heat"], "glut": standing["glut"], "glimmend": standing["glimmend"], "heute": standing["today"],
            "rang": standing["rank"]}


def stand(db: Session, user: User) -> dict[str, Any]:
    state = service.state(db, user, full=True)
    today = date.fromisoformat(state["today"])
    result: dict[str, Any] = {
        "heute": state["today"], "abgerechnet_bis": state["settled_until"],
        "ich": _person(state["me"]), "mitglied": state["member"], "duell": None,
    }
    duel_state = state.get("duel")
    duel = service.open_duel(db, user.id)
    if state["member"]:
        result["warum"] = {"ich": _breakdown(db, user.id, duel.started_on if duel else None, today)}
        result["auftraege"] = state.get("orders")
    if not duel_state or duel is None:
        if state.get("invite"):
            result["fehdehandschuh"] = {"einsatz": state["invite"]["stake"], "gueltig_bis": state["invite"]["expires_at"]}
        result["hinweis"] = "Kein laufendes Duell." if state["member"] else "Noch nicht bei der Feuerprobe dabei."
        return result

    rival = duel_state["rival"]
    share = duel_state["share"]
    me = result["ich"] or {}
    other = _person(rival) or {}
    week = duel_state.get("front_funken") or {}
    week_me, week_rival = week.get("me", 0.0), week.get("rival", 0.0)
    # How many Funken today are missing to a lead day, or how much cushion is left.
    need = rules.LEAD_SHARE / (1 - rules.LEAD_SHARE)
    result["duell"] = {
        "gegner": other, "seit": duel_state["started_on"], "laeuft": duel_state["running"],
        "glutfront": {"mein_anteil": share, "gegner_anteil": round(1 - share, 4),
                      "fuehrt": {"me": "ich", "rival": rival["name"], None: "keiner (zwischen 48 und 52 %)"}[duel_state["leader"]],
                      "verlauf": duel_state.get("history", [])[-14:]},
        "fuehrungstage": {"ich": duel_state["lead_days"]["me"], rival["name"]: duel_state["lead_days"]["rival"]},
        "bis_zur_fuehrung": {
            "funken_7_tage": {"ich": week_me, rival["name"]: week_rival},
            "mir_fehlen_funken_heute": round(max(0.0, need * week_rival - week_me), 1),
            "dem_gegner_fehlen_funken_heute": round(max(0.0, need * week_me - week_rival), 1),
            "hinweis": (f"Führungstag ab {_pct(rules.LEAD_SHARE)} beim Abstich. Die Front vergleicht die Funken der letzten "
                        f"{rules.FRONT_WINDOW_DAYS} Tage; beim Abstich fällt der älteste Tag heraus."),
        },
        "monat": duel_state.get("month"),
        "letzte_bilanz": (duel_state.get("months") or [None])[0],
        "naechstes_gericht": duel_state.get("next_court"),
        "ungelesene_urteile": state.get("courts_unseen", 0),
        "bahnen": duel_state.get("lanes"),
        "gegner_auftraege": duel_state.get("rival_orders"),
        "zunder_erhalten": duel_state["zunder"]["received"],
        "offene_karten": duel_state["open_cards"],
    }
    result["warum"][rival["name"]] = _breakdown(db, service.rival_id(duel, user.id), duel.started_on, today)
    result["warum"]["hinweis"] = "hitze = Funken mit Halbwertszeit 7 Tage seit Duellstart (daraus die Temperatur); funken_7_tage = Summe der letzten 7 Tage (daraus die Front)."
    return result


# ── Zunftbuch ────────────────────────────────────────────────────────────────────

def zunftbuch(db: Session, user: User, *, wer: str = "alle", regel: str | None = None, von: date | None = None,
              bis: date | None = None, nr: int | None = None, limit: int = 60) -> dict[str, Any]:
    service.state(db, user, full=False)          # book what is new first, as opening the app would
    if nr is not None:
        line = service.explain_line(db, user, nr)
        if line is None:
            raise FeuerprobeToolError(f"Zeile #{nr} gibt es nicht oder sie gehört nicht zu deinem Duell.")
        return line
    if regel and regel not in rules.RULES:
        raise FeuerprobeToolError(f"Unbekannte Regel {regel!r}. Möglich: {', '.join(rules.RULES)}.")
    lines = service.ledger_lines(db, user, who=wer, rule=regel, day_from=von, day_to=bis, limit=limit)
    if wer == "ich":
        lines = [line for line in lines if line["own"]]
    totals: dict[str, float] = defaultdict(float)
    for line in lines:
        totals[line["name"]] += line["funken"]
    return {"zeilen": lines, "anzahl": len(lines), "summe": {name: round(value, 1) for name, value in totals.items()},
            "hinweis": ("Neueste zuerst. Ältere Zeilen mit bis=<Datum> holen. Beim Gegner sind Kalorien, Protein und "
                        "Körpergewicht verdeckt.") if len(lines) >= limit else None}


# ── courts ───────────────────────────────────────────────────────────────────────

def gerichte(db: Session, user: User, *, gericht_id: str | None = None) -> dict[str, Any]:
    duel = service.open_duel(db, user.id)
    if duel is None:
        raise FeuerprobeToolError("Kein laufendes Duell, also keine Gerichte.")
    service.state(db, user, full=False)
    rival = db.get(User, service.rival_id(duel, user.id))
    mine_is_a = service.is_a(duel, user.id)
    names = {"a" if mine_is_a else "b": service.display_name(user), "b" if mine_is_a else "a": service.display_name(rival) if rival else "?"}
    items = courts.view(db, duel, user, names, limit=40)
    if gericht_id:
        try:
            wanted = str(uuid.UUID(gericht_id))
        except ValueError as error:
            raise FeuerprobeToolError("gericht_id ist keine gültige ID.") from error
        found = next((item for item in items if item["id"] == wanted), None)
        if found is None:
            raise FeuerprobeToolError("Dieses Gericht gibt es in deinem Duell nicht.")
        if found["status"] != "geurteilt" and found["kind"] == "zwischen":
            found = {**found, "hinweis": "Versiegelt: Die Karten sind gezogen, aber erst mit dem Urteil sichtbar."}
        return found
    summary = []
    for item in items:
        row = {key: item[key] for key in ("id", "kind", "title", "period_start", "period_end", "verdict_on", "status", "can_appeal", "appeal")}
        if item["mine"] or item["theirs"]:
            row["funken"] = {v["name"]: v["total"] for v in (item["mine"], item["theirs"]) if v}
            row["beinamen"] = {v["name"]: v["beiname"] for v in (item["mine"], item["theirs"]) if v and v.get("beiname")} or None
        summary.append(row)
    return {"gerichte": summary, "naechstes": service._next_court(duel, data.now_berlin().date()),
            "hinweis": "Mit gericht_id kommen Karten, Stufen, Begründungen und Belege beider Seiten."}


__all__ = ["FeuerprobeToolError", "regeln", "stand", "zunftbuch", "gerichte"]


# ── the in-app Coach (OpenAI-style tool calls) ───────────────────────────────────

COACH_DECLARATIONS: list[dict[str, Any]] = [
    {"type": "function", "function": {
        "name": "feuerprobe_stand",
        "description": ("Current Feuerprobe duel standing and why: both temperatures, the front share and who leads, lead days, rank, "
                        "Funken today, where the heat comes from per rule for both players (hitze = Funken decayed with a 7-day half-life, "
                        "funken_7_tage = last 7 days), how many Funken are missing to a lead day, this week's orders, the lanes, "
                        "the month's stake, the last monthly balance and the next court. Use for 'wie steht es', 'warum führt er'."),
        "parameters": {"type": "object", "properties": {}, "required": []},
    }},
    {"type": "function", "function": {
        "name": "feuerprobe_regeln",
        "description": ("How the Feuerprobe computes everything, with the exact numbers from the code. Without thema: table of contents. "
                        "Topics: grundlagen, temperatur, glutfront, fuehrungstage, rang, einsatz, saetze, rekorde, schwierigkeit, kalorien, "
                        "protein, tracken, wiegen, trend, meilensteine, auftraege, bahnen, gerichte, plausibilitaet, sichtbarkeit, zeitplan, alles."),
        "parameters": {"type": "object", "properties": {"thema": {"type": "string"}}, "required": []},
    }},
    {"type": "function", "function": {
        "name": "feuerprobe_zunftbuch",
        "description": ("The Feuerprobe ledger: individual bookings with rule, inputs, calculation, reason and status, newest first, "
                        "with the sum per player. Filter by player (alle, ich, gegner), rule id (e.g. R-KCAL, R-SATZ, R-PR, R-BAHN, "
                        "R-AUFTRAG, G-ZWISCHEN, G-MONAT) and date range; nr returns one line with its corrections."),
        "parameters": {"type": "object", "properties": {
            "wer": {"type": "string", "enum": ["alle", "ich", "gegner"]},
            "regel": {"type": "string"},
            "von": {"type": "string", "description": "YYYY-MM-DD"},
            "bis": {"type": "string", "description": "YYYY-MM-DD"},
            "nr": {"type": "integer", "minimum": 1},
            "limit": {"type": "integer", "minimum": 1, "maximum": 100},
        }, "required": []},
    }},
    {"type": "function", "function": {
        "name": "feuerprobe_gerichte",
        "description": ("Verdicts of the Feuerprobe judge (Zwischengericht every two weeks, Monatsgericht at month end). Without id: list "
                        "with totals and nicknames; with gericht_id: cards, levels 0-3, reasons and evidence of both players. "
                        "Courts not yet judged only show their seal."),
        "parameters": {"type": "object", "properties": {"gericht_id": {"type": "string"}}, "required": []},
    }},
]
COACH_STATUS_TEXT = {
    "feuerprobe_stand": "Ich schaue mir den Stand der Feuerprobe an.",
    "feuerprobe_regeln": "Ich lese nach, wie die Feuerprobe rechnet.",
    "feuerprobe_zunftbuch": "Ich lese im Zunftbuch nach.",
    "feuerprobe_gerichte": "Ich lese die Urteile des Zunftmeisters.",
}


def _day_arg(value: object) -> date | None:
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        return date.fromisoformat(value.strip())
    except ValueError as error:
        raise FeuerprobeToolError(f"Datum {value!r} bitte als YYYY-MM-DD angeben.") from error


def run_coach_tool(db: Session, user: User, name: str, args: dict) -> dict[str, Any]:
    """One Feuerprobe tool for the Coach chat; errors come back as data the model can read."""
    try:
        if name == "feuerprobe_stand":
            return stand(db, user)
        if name == "feuerprobe_regeln":
            thema = args.get("thema")
            return regeln(db, user, thema=thema if isinstance(thema, str) else None)
        if name == "feuerprobe_zunftbuch":
            wer = args.get("wer") if args.get("wer") in ("alle", "ich", "gegner") else "alle"
            regel = args.get("regel") if isinstance(args.get("regel"), str) and args.get("regel") else None
            nr = args.get("nr") if isinstance(args.get("nr"), int) and not isinstance(args.get("nr"), bool) else None
            limit = args.get("limit") if isinstance(args.get("limit"), int) and not isinstance(args.get("limit"), bool) else 40
            return zunftbuch(db, user, wer=wer, regel=regel, von=_day_arg(args.get("von")), bis=_day_arg(args.get("bis")),
                             nr=nr, limit=max(1, min(limit, 100)))
        if name == "feuerprobe_gerichte":
            gericht_id = args.get("gericht_id")
            return gerichte(db, user, gericht_id=gericht_id if isinstance(gericht_id, str) and gericht_id else None)
    except FeuerprobeToolError as error:
        db.rollback()
        return {"error": str(error)}
    return {"error": f"Unbekanntes Tool: {name}"}
