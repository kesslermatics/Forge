"""One-off: assign every existing exercise its muscle part and secondary muscles (muscle catalogue, Dec 2026).

The catalogue (app/services/muscles.py) replaced the old flat muscle list with groups and parts. This
script writes the reviewed assignment for the exercises that existed then. By default it only prints
what it would change. With --apply it updates the library; with --sessions-since YYYY-MM-DD it
also corrects the muscle snapshot of sessions from that day on (e.g. the running Feuerprobe week), so
the duel counts them the same way. Older session snapshots stay as they were.

    DATABASE_URL=... python tools/reclassify_exercise_muscles.py [--apply] [--sessions-since 2026-12-09]
"""
from __future__ import annotations

import argparse
import os
import sys
from datetime import date

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.database import SessionLocal  # noqa: E402
from app.models import ForgeExercise, ForgeSessionExercise, ForgeWorkoutSession  # noqa: E402
from app.services import muscles  # noqa: E402

# exercise id -> (primary, [secondaries]), reviewed by both duel players
MAP = {
 # Matti
 "b5425c1d-0530-4e38-b1f8-988d6dfdc285": ("Hamstrings Knee", []),                       # Beinbeugen
 "f02b9fbb-c030-4094-beec-b2c3c567c249": ("Rectus Femoris", ["Vasti"]),                  # Beinstrecken
 "5ac716e1-6700-4f90-8f55-482cc399219b": ("Biceps", []),                                 # Bizepscurl
 "5cb135dd-2cd9-45ae-90aa-9aefb0145714": ("Rectus Abdominis", []),                       # Crunch
 "19eb39f5-ffe0-4e8d-9bee-06751b55f868": ("Mid Chest", ["Front Delts"]),                 # Flys
 "4442b771-c06f-4b42-b36c-feb71f8cfa34": ("Vasti", ["Gluteus Maximus", "Adductors"]),    # Hackenschmidt Squat
 "feaf5091-19e8-41ab-a87d-35245ad3aff3": ("Gluteus Maximus", ["Hamstrings Hip"]),        # Hip Thrust
 "e4809e63-1e46-4136-bc98-c016f3818f96": ("Biceps Long Head", []),                       # Incline Curl
 "bffba91d-43da-4259-964c-1a2de3699127": ("Upper Back", ["Lats", "Rear Delts", "Biceps Short Head"]),  # Isolaterales Rudern
 "2d61e651-210d-4c81-94ad-f7b658db5908": ("Lats", ["Upper Back", "Biceps Short Head"]),  # Latzug
 "1903ae1c-7979-4416-939b-15cd9e95f182": ("Biceps Short Head", []),                      # Preacher Curl
 "40841154-fc49-45b9-ae54-22a9d45293ca": ("Biceps Short Head", []),                      # Preacher Curl am Kabelturm
 "c0d0893c-b446-4099-b1a8-351158536695": ("Rear Delts", ["Upper Back"]),                 # Reverse Flys
 "ca58890e-2cd5-40aa-a03b-eaaa974230d0": ("Upper Chest", ["Front Delts", "Triceps Lateral Head"]),  # Schrägbankdrücken
 "bae3cb3f-0048-4e20-a80d-17bdd5b2ebdc": ("Upper Chest", ["Front Delts", "Triceps Lateral Head"]),  # Schrägbank LH
 "7310a9ea-219b-4323-a093-f6415467871b": ("Side Delts", []),                             # Seitheben
 "0c03db3d-d229-4cee-a917-be659335171d": ("Upper Back", ["Lats", "Rear Delts", "Biceps Short Head"]),  # Sitzendes Rudern
 "a53304c7-2dd2-4787-90eb-0b71917e3eae": ("Triceps Long Head", []),                      # Trizepsdrücken überkopf
 "b22714dc-1897-4b4f-8098-58d564a5102c": ("Triceps Lateral Head", []),                   # Trizeps Pushdown
 "f76269ed-ec9a-446e-998e-a3be279dfacd": ("Gastrocnemius", ["Soleus"]),                  # Wadenheben
 # Robert
 "36164e7e-e1ec-4d3d-a6e4-1a494c81d840": ("Hamstrings Hip", ["Gluteus Maximus", "Lower Back"]),  # RDL
 "b3eccfa6-5ff7-4344-a468-dfae16a0d13b": ("Upper Back", ["Lats", "Rear Delts", "Biceps Short Head"]),  # Barbell Row
 "941f9187-0176-4483-b9f2-30a1cd047aa7": ("Traps", []),                                  # Shrugs
 "1480d7b8-f12c-487e-a4f2-fd30b14a650d": ("Biceps Long Head", []),                       # Bayesian Curl
 "544e62be-7936-4771-bf81-4f80c01674b9": ("Rectus Abdominis", []),                       # Cable Crunch
 "92296e77-bfae-4681-a0b2-5bd31788bb07": ("Mid Chest", ["Front Delts"]),                 # Cable Flys
 "461d07c5-bf83-4349-a726-cd4782fc6ad0": ("Brachialis", []),                             # Cable Hammer Curls
 "40700a2c-8ba5-4e4d-98a0-57a58b4c5cb3": ("Side Delts", []),                             # Cable Lateral Raise
 "9be8a3bc-f0f8-4278-aba2-8aa82dd4b797": ("Triceps Lateral Head", []),                   # Cable Tricep Pushdown
 "a1a5994c-0336-4fcd-b7e7-959c7673661f": ("Mid Chest", ["Front Delts", "Triceps Lateral Head"]),  # Chest Press Machine
 "7c45ae9e-a4e4-45e1-8d3d-0a90ddb78126": ("Upper Back", ["Lats", "Rear Delts", "Biceps Short Head"]),  # Close-Grip Cable Row
 "176288ae-e65c-4362-ad7c-7f10d5044f0a": ("Biceps", []),                                 # DB Biceps Curl
 "9d47879a-cdc3-404d-b542-4b38b58bb146": ("Brachialis", []),                             # DB Hammer Curls
 "e46268c6-6807-4c99-82f2-e9eb52d25895": ("Biceps", []),                                 # EZ-Bar Curl
 "23a99142-5bc0-40e7-8229-5253d9553e57": ("Vasti", ["Gluteus Maximus", "Adductors"]),    # Hack Squat
 "e2a28636-7bf9-4738-b3ee-e58b214fb02c": ("Upper Chest", ["Front Delts", "Triceps Lateral Head"]),  # Incline BB Bench
 "7d0de362-699f-4b78-b467-133301223678": ("Upper Chest", ["Front Delts", "Triceps Lateral Head"]),  # Incline Chest Press Machine
 "cb03960b-06ee-403d-b498-73700217ad7d": ("Biceps Long Head", []),                       # Incline DB Curl
 "232041ab-063c-471f-aef7-d2202b6192e8": ("Lats", ["Upper Back", "Biceps Short Head"]),  # Lat Pulldown
 "cf3edfb8-0642-44b4-be9e-db82d1c63ea1": ("Vasti", ["Gluteus Maximus", "Adductors"]),    # Leg Press
 "63028840-3633-42ed-89fb-0430eb2bbb23": ("Upper Chest", ["Front Delts"]),               # Low-to-High Cable Fly
 "5184ac38-aa6e-4b82-8a3c-6c1f7c1e9932": ("Hamstrings Knee", []),                        # Lying Leg Curl
 "6493e83b-30a5-4780-ab51-71eb66a547e0": ("Rectus Abdominis", []),                       # Machine Crunch
 "2709edc8-ef05-4863-816d-41e7fe2aa4e1": ("Lats", ["Upper Back", "Biceps Short Head"]),  # Machine Lat Pulldown
 "e7b28087-f89c-46dc-9af2-73e8abcb1a77": ("Hamstrings Knee", []),                        # Machine Leg Curl
 "13c45467-0feb-4d57-a9f8-9d2e852a8733": ("Triceps Long Head", []),                      # Overhead Cable Triceps Ext
 "efe5732b-0b35-43a0-8f23-6f3cb948594d": ("Rear Delts", ["Upper Back"]),                 # Reverse Cable Fly
 "775bd146-2afc-41fe-8912-c84bf0e6a2cd": ("Biceps Short Head", []),                      # Seated DB Preacher Curl
 "39a9fd97-959a-4fba-9e68-db048265729c": ("Rectus Femoris", ["Vasti"]),                  # Seated Leg Extension
 "e8edd1f3-845e-449c-a2de-abc94dd75dbc": ("Biceps Short Head", []),                      # Seated Machine Preacher Curl
 "7ccc1693-f88c-4a09-90fb-fdd47ff7272a": ("Lats", ["Triceps Long Head"]),                # Straight-Arm Cable Pushdown
 "437cb015-bfad-457a-ae5a-f8abb4144c80": ("Upper Back", ["Lats", "Rear Delts", "Biceps Short Head"]),  # T-Bar Row
 # test accounts
 "248a6a67-3052-4807-994d-c5fdcda12dfc": ("Mid Chest", ["Front Delts", "Triceps Lateral Head"]),  # Bankdrücken
 "67a68885-6b4a-4c63-9585-d44a62d1cbda": ("Vasti", ["Gluteus Maximus", "Adductors"]),    # Bodyweight Squat (was Chest)
 "fe1ba8b3-2fbf-403c-ba09-42bde065a16f": ("Rectus Abdominis", ["Obliques"]),             # Plank (was Chest)
 "dcd31802-2f80-4770-8360-3b4e671681b3": ("Mid Chest", ["Front Delts", "Triceps Lateral Head"]),  # Push-Up
 "746ca3d3-3a37-4857-8cdf-1dc6b8ee3fd1": ("Mid Chest", ["Front Delts", "Triceps Lateral Head"]),  # Push Up ('Brust')
}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--sessions-since", type=date.fromisoformat)
    args = parser.parse_args()
    for primary, secondaries in MAP.values():
        assert all(muscles.canonical(token, "") == token for token in (primary, *secondaries)), (primary, secondaries)
    db = SessionLocal()
    changed = 0
    for exercise in db.query(ForgeExercise).filter(ForgeExercise.id.in_(list(MAP))).all():
        primary, secondaries = MAP[str(exercise.id)]
        if exercise.primary_muscle_group != primary or list(exercise.secondary_muscle_groups or []) != secondaries:
            print(f"{exercise.name}: {exercise.primary_muscle_group} {exercise.secondary_muscle_groups} -> {primary} {secondaries}")
            exercise.primary_muscle_group, exercise.secondary_muscle_groups = primary, secondaries
            changed += 1
    snapshots = 0
    if args.sessions_since:
        rows = (db.query(ForgeSessionExercise).join(ForgeWorkoutSession, ForgeSessionExercise.session_id == ForgeWorkoutSession.id)
                .filter(ForgeSessionExercise.source_exercise_id.in_(list(MAP)), ForgeWorkoutSession.started_at >= args.sessions_since).all())
        for row in rows:
            primary, secondaries = MAP[str(row.source_exercise_id)]
            if row.primary_muscle_group != primary or list(row.secondary_muscle_groups or []) != secondaries:
                row.primary_muscle_group, row.secondary_muscle_groups = primary, secondaries
                snapshots += 1
    print(f"{changed} exercises, {snapshots} session snapshots to change")
    if args.apply:
        db.commit()
        print("applied")
    else:
        db.rollback()
        print("dry run, nothing written (use --apply)")


if __name__ == "__main__":
    main()
