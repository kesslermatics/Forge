"""Gyms and Herzstücke (Phase 2): founding, setting up, taking down, and what the app shows of them."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models import RagnarokGym, RagnarokHeart, RagnarokProfile
from app.services.ragnarok import city, images
from app.services.ragnarok.engine import Snapshot, session_flags, valid_sessions


class GymError(ValueError):
    """A rule of the game was broken (shown as the message)."""


Job = tuple[str, int]


def gyms_of(db: Session, user_id) -> list[RagnarokGym]:
    return db.query(RagnarokGym).filter(RagnarokGym.user_id == user_id).order_by(RagnarokGym.id).all()


def hearts_of(db: Session, user_id) -> list[RagnarokHeart]:
    return db.query(RagnarokHeart).filter(RagnarokHeart.user_id == user_id).order_by(RagnarokHeart.id).all()


def found(db: Session, profile: RagnarokProfile, district: str, plot: int) -> RagnarokGym:
    if district not in city.DISTRICTS:
        raise GymError("Dieses Viertel gibt es nicht.")
    if district not in city.open_districts(profile.stage):
        raise GymError(f"Das Viertel öffnet erst mit dem Titel {city.opens_with(district)}.")
    if plot not in range(city.PLOTS_PER_DISTRICT):
        raise GymError("Diesen Bauplatz gibt es nicht.")
    existing = gyms_of(db, profile.user_id)
    if any(g.district == district and g.plot == plot for g in existing):
        raise GymError("Auf diesem Platz steht schon ein Gym.")
    if len(existing) >= city.gym_places(profile.stage):
        upcoming = city.next_place_title(profile.stage)
        raise GymError(f"Kein freier Gym-Platz. Der nächste kommt mit dem Titel {upcoming}." if upcoming else "Alle Gym-Plätze sind vergeben.")
    gym = RagnarokGym(user_id=profile.user_id, district=district, plot=plot, image_status="none", image_attempts=0)
    db.add(gym)
    db.flush()
    return gym


def place(db: Session, user_id, gym_id: int, exercise_key: str, snapshot: Snapshot, now: datetime | None = None) -> list[Job]:
    """Set an exercise up as a Herzstück (or move it here from another gym). Returns the pictures to make."""
    now = now or datetime.now(timezone.utc)
    gym = db.get(RagnarokGym, gym_id)
    if gym is None or gym.user_id != user_id:
        raise GymError("Gym nicht gefunden.")
    infos = city.exercises(valid_sessions(snapshot, session_flags(snapshot.sessions)))
    info = infos.get(exercise_key)
    if info is None or len(info.days) < city.GRUNDSTEIN_SESSIONS:
        raise GymError("Diese Übung hat noch keinen Grundstein: Sie braucht 3 Trainingstage.")
    hearts = [h for h in hearts_of(db, user_id) if h.gym_id == gym.id]
    heart = db.query(RagnarokHeart).filter(RagnarokHeart.user_id == user_id, RagnarokHeart.exercise_key == exercise_key).first()
    if heart is not None and heart.gym_id == gym.id:
        return []
    if len(hearts) >= city.HEARTS_PER_GYM:
        raise GymError("Alle Geräteplätze dieses Gyms sind belegt.")
    jobs: list[Job] = []
    if heart is None:
        heart = RagnarokHeart(user_id=user_id, gym_id=gym.id, exercise_key=exercise_key, name=info.name, image_status="none", image_attempts=0)
        db.add(heart)
        images.request(heart, now)
        db.flush()
        jobs.append(("heart", heart.id))
    else:
        heart.gym_id = gym.id
        db.flush()
    hearts.append(heart)
    if gym.opened_at is None and len(hearts) >= city.HEARTS_PER_GYM:
        gym.opened_at = now
        gym.profile = city.profile([infos[h.exercise_key] for h in hearts if h.exercise_key in infos]) or "allround"
        images.request(gym, now)
        jobs.append(("gym", gym.id))
    db.flush()
    return jobs


def take_down(db: Session, user_id, heart_id: int) -> None:
    heart = db.get(RagnarokHeart, heart_id)
    if heart is None or heart.user_id != user_id:
        raise GymError("Herzstück nicht gefunden.")
    db.delete(heart)
    db.flush()


def stale_jobs(db: Session, user_id, now: datetime | None = None) -> list[Job]:
    now = now or datetime.now(timezone.utc)
    rows = [*gyms_of(db, user_id), *hearts_of(db, user_id)]
    return [(images.kind_of(row), row.id) for row in images.stale(rows, now)]


# ── what the app shows ───────────────────────────────────────────────────────────

def _picture(row: RagnarokGym | RagnarokHeart) -> str | None:
    return images.link(row.image_key) if row.image_status == "ready" else None


def view(db: Session, profile: RagnarokProfile, snapshot: Snapshot) -> dict:
    sessions = valid_sessions(snapshot, session_flags(snapshot.sessions))
    flags = session_flags(snapshot.sessions)
    infos = city.exercises(sessions)
    records = city.record_days(snapshot, flags)
    gyms = gyms_of(db, profile.user_id)
    hearts = hearts_of(db, profile.user_id)
    by_gym: dict[int, list[RagnarokHeart]] = {}
    for heart in hearts:
        by_gym.setdefault(heart.gym_id, []).append(heart)

    def heart_view(heart: RagnarokHeart) -> dict:
        info = infos.get(heart.exercise_key)
        days = records.get(heart.exercise_key, [])
        main = info.main_machine() if info else None
        best = info.best.get(main) if info and main else None
        area = info.area if info else ("sonstige", "Sonstiges")
        return {
            "id": heart.id, "key": heart.exercise_key, "name": info.name if info else heart.name,
            "area": area[0], "area_label": area[1], "level": len(days), "last_record": days[-1].isoformat() if days else None,
            "care": city.care(heart.exercise_key, sessions, snapshot.today, snapshot.profile_weights),
            "best": best[2] if best else None, "machine": info.machine_names.get(main) if info and main else None,
            "image": _picture(heart), "image_status": heart.image_status,
        }

    def gym_view(gym: RagnarokGym) -> dict:
        own = by_gym.get(gym.id, [])
        live = city.profile([infos[h.exercise_key] for h in own if h.exercise_key in infos])
        shown = gym.profile if gym.opened_at else live
        return {
            "id": gym.id, "district": gym.district, "district_name": city.DISTRICTS[gym.district]["name"], "plot": gym.plot,
            "name": city.gym_name(shown, gym.district) if gym.opened_at else city.gym_name(None, gym.district),
            "profile": live, "profile_label": city.PROFILES.get(live or "", None),
            "opened": gym.opened_at is not None, "image": _picture(gym), "image_status": gym.image_status,
            "capacity": city.HEARTS_PER_GYM, "hearts": [heart_view(h) for h in own],
            "level": sum(len(records.get(h.exercise_key, [])) for h in own),
        }

    placed = {h.exercise_key: h.gym_id for h in hearts}
    open_now = city.open_districts(profile.stage)
    gym_views = {g.id: gym_view(g) for g in gyms}
    districts = []
    for key in city.OPEN_ORDER:
        meta = city.DISTRICTS[key]
        plots = []
        for plot in range(city.PLOTS_PER_DISTRICT):
            gym = next((g for g in gyms if g.district == key and g.plot == plot), None)
            plots.append({"plot": plot, "gym": gym_views[gym.id] if gym else None})
        districts.append({"key": key, "name": meta["name"], "open": key in open_now, "opens_with": city.opens_with(key),
                          "residents": meta["residents"], "plots": plots})
    ready = []
    for info in city.ready(infos):
        main = info.main_machine()
        best = info.best.get(main)
        ready.append({
            "key": info.key, "name": info.name, "sessions": len(info.days), "area": info.area[0], "area_label": info.area[1],
            "load": info.load, "compound": info.compound, "machine": info.machine_names.get(main), "machines": len(info.machines),
            "best": best[2] if best else None, "placed_in": placed.get(info.key), "level": len(records.get(info.key, [])),
        })
    return {
        "districts": districts,
        "gyms": list(gym_views.values()),
        "places": {"total": city.gym_places(profile.stage), "used": len(gyms), "next_title": city.next_place_title(profile.stage)},
        "hearts_per_gym": city.HEARTS_PER_GYM,
        "ready": ready,
    }
