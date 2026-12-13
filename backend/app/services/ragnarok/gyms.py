"""Gyms and Herzstücke (Phase 2), their economy (Phase 3) and their bar (Phase 4): the player's actions and what
the app shows of them. The rules themselves live in city.py and economy.py."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models import (
    RagnarokBarItem, RagnarokBeast, RagnarokEquipment, RagnarokFight, RagnarokGym, RagnarokHeart, RagnarokProductImage,
    RagnarokProfile, RagnarokReview,
    RagnarokTrial,
)
from app.services.ragnarok import city, economy, images, reviews
from app.services.ragnarok.economy import Staple
from app.services.ragnarok.engine import Snapshot, session_flags, valid_sessions


class GymError(ValueError):
    """A rule of the game was broken (shown as the message)."""


Job = tuple[str, int]


def _aware(moment: datetime | None) -> datetime | None:
    return moment if moment is None or moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def gyms_of(db: Session, user_id) -> list[RagnarokGym]:
    return db.query(RagnarokGym).filter(RagnarokGym.user_id == user_id).order_by(RagnarokGym.id).all()


def hearts_of(db: Session, user_id) -> list[RagnarokHeart]:
    return db.query(RagnarokHeart).filter(RagnarokHeart.user_id == user_id).order_by(RagnarokHeart.id).all()


def _own_gym(db: Session, user_id, gym_id: int) -> RagnarokGym:
    gym = db.get(RagnarokGym, gym_id)
    if gym is None or gym.user_id != user_id:
        raise GymError("Gym nicht gefunden.")
    return gym


# ── Phase 2: founding and Herzstücke ─────────────────────────────────────────────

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
    cost = economy.found_cost(len(existing))
    if (profile.gold or 0) < cost:
        raise GymError(f"Für ein weiteres Gym fehlen noch {cost - (profile.gold or 0)} Gold.")
    profile.gold = (profile.gold or 0) - cost
    gym = RagnarokGym(user_id=profile.user_id, district=district, plot=plot, image_status="none", image_attempts=0, extension=1)
    db.add(gym)
    db.flush()
    return gym


def place(db: Session, user_id, gym_id: int, exercise_key: str, snapshot: Snapshot, now: datetime | None = None) -> list[Job]:
    """Set an exercise up as a Herzstück (or move it here from another gym). Returns the pictures to make."""
    now = now or datetime.now(timezone.utc)
    gym = _own_gym(db, user_id, gym_id)
    infos = city.exercises(valid_sessions(snapshot, session_flags(snapshot.sessions)))
    info = infos.get(exercise_key)
    if info is None or len(info.days) < city.GRUNDSTEIN_SESSIONS:
        raise GymError("Diese Übung hat noch keinen Grundstein: Sie braucht 3 Trainingstage.")
    hearts = [h for h in hearts_of(db, user_id) if h.gym_id == gym.id]
    heart = db.query(RagnarokHeart).filter(RagnarokHeart.user_id == user_id, RagnarokHeart.exercise_key == exercise_key).first()
    if heart is not None and heart.gym_id == gym.id:
        return []
    if len(hearts) >= economy.hearts_capacity(gym.extension or 1):
        raise GymError("Alle Geräteplätze dieses Gyms sind belegt. Ein Ausbau bringt einen weiteren.")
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
        gym.gold_collected_at = now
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
    products = db.query(RagnarokProductImage).filter(RagnarokProductImage.user_id == user_id).all()
    fought = db.query(RagnarokBeast).join(RagnarokFight, RagnarokFight.beast_id == RagnarokBeast.id).filter(RagnarokFight.user_id == user_id).all()
    rows = [*gyms_of(db, user_id), *hearts_of(db, user_id), *products, *fought]
    return [(images.kind_of(row), row.id) for row in images.stale(rows, now)]


# ── Phase 3: gold, Eisen, equipment, extension ───────────────────────────────────

def collect(db: Session, profile: RagnarokProfile, gym_id: int, view: dict, now: datetime) -> int:
    gym = _own_gym(db, profile.user_id, gym_id)
    shown = next((g for g in view["gyms"] if g["id"] == gym.id), None)
    if shown is None or not gym.opened_at:
        raise GymError("Dieses Gym hat noch nicht eröffnet.")
    amount = shown["economy"]["stored"]
    profile.gold = (profile.gold or 0) + amount
    gym.gold_collected_at = now
    db.flush()
    return amount


def _shown(view: dict, gym_id: int) -> dict:
    return next((g for g in view["gyms"] if g["id"] == gym_id), {})


def upgrade(db: Session, profile: RagnarokProfile, gym_id: int, view: dict, now: datetime) -> list[Job]:
    gym = _own_gym(db, profile.user_id, gym_id)
    if not gym.opened_at:
        raise GymError("Ausbauen kann man erst ein eröffnetes Gym.")
    step = _shown(view, gym_id).get("next_extension")             # the price the player saw: what it brings in six weeks
    if step is None:
        raise GymError("Dieses Gym ist voll ausgebaut.")
    if (profile.gold or 0) < step["gold"]:
        raise GymError(f"Für den Ausbau fehlen noch {step['gold'] - (profile.gold or 0)} Gold.")
    profile.gold -= step["gold"]
    gym.extension = step["stage"]
    gym.image_attempts = 0
    images.request(gym, now)
    db.flush()
    return [("gym", gym.id)]


def buy(db: Session, profile: RagnarokProfile, gym_id: int, item_key: str, view: dict) -> None:
    gym = _own_gym(db, profile.user_id, gym_id)
    item = economy.CATALOGUE.get(item_key)
    if item is None:
        raise GymError("Diese Ausstattung gibt es nicht.")
    offer = (_shown(view, gym_id).get("offers") or {}).get(item_key)
    if not gym.opened_at:
        raise GymError("Ausstattung gibt es erst für ein eröffnetes Gym.")
    owned = db.query(RagnarokEquipment).filter(RagnarokEquipment.gym_id == gym.id).all()
    if any(e.item == item_key for e in owned):
        raise GymError("Das steht hier schon.")
    if len(owned) >= economy.equipment_capacity(gym.extension or 1):
        raise GymError("Alle Ausstattungsplätze sind belegt. Ein Ausbau bringt einen weiteren.")
    if offer is None:
        raise GymError("Das bringt diesem Gym nichts: Hier wohnt kaum jemand, der es mag.")
    if (profile.gold or 0) < offer["price"]:
        raise GymError(f"Dafür fehlen noch {offer['price'] - (profile.gold or 0)} Gold.")
    profile.gold -= offer["price"]
    db.add(RagnarokEquipment(user_id=profile.user_id, gym_id=gym.id, item=item_key))
    db.flush()


def remove_item(db: Session, user_id, gym_id: int, item_key: str) -> None:
    gym = _own_gym(db, user_id, gym_id)
    row = db.query(RagnarokEquipment).filter(RagnarokEquipment.gym_id == gym.id, RagnarokEquipment.item == item_key).first()
    if row is None:
        raise GymError("Das steht hier nicht.")
    db.delete(row)
    db.flush()


# ── Phase 4: the bar ─────────────────────────────────────────────────────────────

def bar_place(db: Session, user_id, gym_id: int, staple_key: str, staples: list[Staple], now: datetime | None = None) -> list[Job]:
    """Put a product on the bar. Its picture is drawn the first time it goes on any bar and kept for good."""
    gym = _own_gym(db, user_id, gym_id)
    staple = next((s for s in staples if s.key == staple_key), None)
    if staple is None:
        raise GymError("Das hast du noch nicht oft genug gegessen: Ein Produkt braucht 3 Tage im Tracking.")
    if not gym.opened_at:
        raise GymError("Die Theke öffnet mit dem Gym.")
    items = db.query(RagnarokBarItem).filter(RagnarokBarItem.gym_id == gym.id).all()
    if any(i.staple_key == staple_key for i in items):
        return []
    if len(items) >= economy.bar_capacity(gym.extension or 1):
        raise GymError("Die Theke ist voll. Ein Ausbau bringt einen weiteren Platz.")
    db.add(RagnarokBarItem(user_id=user_id, gym_id=gym.id, staple_key=staple_key, name=staple.name))
    picture = (db.query(RagnarokProductImage)
               .filter(RagnarokProductImage.user_id == user_id, RagnarokProductImage.staple_key == staple_key).first())
    if picture is None:
        picture = RagnarokProductImage(user_id=user_id, staple_key=staple_key, name=staple.name, brand=staple.brand)
        images.request(picture, now or datetime.now(timezone.utc))
        db.add(picture)
        db.flush()
        return [("product", picture.id)]
    db.flush()
    return []


def bar_remove(db: Session, user_id, gym_id: int, staple_key: str) -> None:
    gym = _own_gym(db, user_id, gym_id)
    row = db.query(RagnarokBarItem).filter(RagnarokBarItem.gym_id == gym.id, RagnarokBarItem.staple_key == staple_key).first()
    if row is None:
        raise GymError("Das steht nicht auf der Theke.")
    db.delete(row)
    db.flush()


def mark_reviews_seen(db: Session, user_id, gym_id: int, now: datetime) -> None:
    gym = _own_gym(db, user_id, gym_id)
    gym.reviews_seen_at = now
    db.flush()


# ── what the app shows ───────────────────────────────────────────────────────────

def _picture(row: RagnarokGym | RagnarokHeart) -> str | None:
    return images.link(row.image_key) if row.image_key else None


def _product_picture(row: RagnarokProductImage | None) -> dict:
    if row is None:
        return {"image": None, "image_pending": False}
    ready = row.image_status == "ready"
    return {"image": images.link(row.image_key) if ready else None,
            "image_pending": not ready and row.image_attempts < images.MAX_ATTEMPTS}


def _staple_view(staple: Staple, today_iso: str, on_bars: list[int], picture: RagnarokProductImage | None = None) -> dict:
    fits = {kind: round(economy.product_fit(kind, staple), 2) for kind in economy.RESIDENT_LABEL}
    return {**_product_picture(picture),
        "key": staple.key, "name": staple.name, "brand": staple.brand, "days": staple.days, "last": staple.last,
        "category": staple.category, "portion": round(staple.portion), "kcal": round(staple.kcal), "protein": round(staple.protein, 1),
        "sugar": round(staple.sugar, 1), "fiber": round(staple.fiber, 1), "line": economy.portion_line(staple),
        "fresh": economy._fresh(staple, today_iso), "fits": fits, "on_bars": on_bars,
    }


def view(db: Session, profile: RagnarokProfile, snapshot: Snapshot, staples: list[Staple] | None = None,
         now: datetime | None = None) -> dict:
    now = now or (snapshot.now or datetime.now(timezone.utc))
    staples = staples or []
    today_iso = snapshot.today.isoformat()
    flags = session_flags(snapshot.sessions)
    sessions = valid_sessions(snapshot, flags)
    infos = city.exercises(sessions)
    records = city.record_days(snapshot, flags)
    gyms = gyms_of(db, profile.user_id)
    hearts = hearts_of(db, profile.user_id)
    equipment: dict[int, list[str]] = {}
    for row in db.query(RagnarokEquipment).filter(RagnarokEquipment.user_id == profile.user_id).order_by(RagnarokEquipment.id).all():
        equipment.setdefault(row.gym_id, []).append(row.item)
    bar_rows: dict[int, list[RagnarokBarItem]] = {}
    for row in db.query(RagnarokBarItem).filter(RagnarokBarItem.user_id == profile.user_id).order_by(RagnarokBarItem.id).all():
        bar_rows.setdefault(row.gym_id, []).append(row)
    gym_reviews: dict[int, list[RagnarokReview]] = {}
    for row in (db.query(RagnarokReview).filter(RagnarokReview.user_id == profile.user_id)
                .order_by(RagnarokReview.created_at.desc(), RagnarokReview.id.desc()).all()):
        gym_reviews.setdefault(row.gym_id, []).append(row)
    staples_by_key = {s.key: s for s in staples}
    pictures = {row.staple_key: row for row in
                db.query(RagnarokProductImage).filter(RagnarokProductImage.user_id == profile.user_id).all()}
    by_gym: dict[int, list[RagnarokHeart]] = {}
    for heart in hearts:
        by_gym.setdefault(heart.gym_id, []).append(heart)

    # Eisen: one per training day with a new best since the founding, two per passed trial.
    record_dates = {day for days in records.values() for day in days}
    passed = db.query(RagnarokTrial).filter(RagnarokTrial.user_id == profile.user_id, RagnarokTrial.status == "bestanden").count()
    wallet = {"gold": profile.gold or 0, "record_days": len(record_dates), "passed_trials": passed}
    year = year_view(db, profile, gyms, snapshot.today)

    def heart_view(heart: RagnarokHeart) -> dict:
        info = infos.get(heart.exercise_key)
        days = records.get(heart.exercise_key, [])
        main = info.main_machine() if info else None
        best = info.best.get(main) if info and main else None
        area = info.area if info else ("sonstige", "Sonstiges")
        return {
            "id": heart.id, "key": heart.exercise_key, "name": info.name if info else heart.name,
            "area": area[0], "area_label": area[1], "level": len(days), "last_record": days[-1].isoformat() if days else None,
            "care": city.care(heart.exercise_key, sessions, snapshot.today, snapshot.profile_weights, snapshot.paused),
            "best": best[2] if best else None, "machine": info.machine_names.get(main) if info and main else None,
            "image": _picture(heart), "image_status": heart.image_status,
        }

    live_profiles = {g.id: city.profile([infos[h.exercise_key] for h in by_gym.get(g.id, []) if h.exercise_key in infos]) for g in gyms}

    def gym_view(gym: RagnarokGym) -> dict:
        own = [heart_view(h) for h in by_gym.get(gym.id, [])]
        live = live_profiles[gym.id]
        extension = gym.extension or 1
        items = equipment.get(gym.id, [])
        mix = city.DISTRICTS[gym.district]["residents"]
        bar_staples = [staples_by_key[r.staple_key] for r in bar_rows.get(gym.id, []) if r.staple_key in staples_by_key]
        fit = economy.bar_fit(mix, bar_staples, today_iso)
        stars = reviews.reputation(gym_reviews.get(gym.id, []))
        shared = any(o.id != gym.id and o.district == gym.district and o.opened_at and live_profiles[o.id] == live for o in gyms)
        guests = economy.guests_per_day(mix=mix, profile=live if gym.opened_at else None, items=items, levels=[h["level"] for h in own],
                                        states=[h["care"]["state"] for h in own], stars=stars, extension=extension, shared=shared, bar_fit=fit)
        per_day = economy.gold_per_day(guests, fit)
        offer = economy.offers(mix=mix, profile=live if gym.opened_at else None, items=items, levels=[h["level"] for h in own],
                               extension=extension, shared=shared, today=snapshot.today)
        if gym.ruined_at:                                   # in ruins: no guests, no gold until a Herzstück is trained
            guests = per_day = 0.0
        since = _aware(gym.gold_collected_at) or now
        hours = max(0.0, (now - since).total_seconds() / 3600)
        seen = _aware(gym.reviews_seen_at)
        latest = gym_reviews.get(gym.id, [])
        return {
            "id": gym.id, "district": gym.district, "district_name": city.DISTRICTS[gym.district]["name"], "plot": gym.plot,
            "name": city.gym_name(gym.profile if gym.opened_at else None, gym.district),
            "profile": live, "profile_label": city.PROFILES.get(live or "", None),
            "opened": gym.opened_at is not None, "image": _picture(gym) if gym.opened_at else None, "image_status": gym.image_status,
            "ruined": gym.ruined_at is not None,
            "building": gym.opened_at is not None and gym.image_status == "pending",
            "capacity": economy.hearts_capacity(extension), "hearts": own, "level": sum(h["level"] for h in own),
            "extension": extension, "next_extension": offer["extension"], "offers": offer["items"],
            "equipment": [{"key": i, "name": economy.CATALOGUE[i].name, "line": economy.CATALOGUE[i].line} for i in items if i in economy.CATALOGUE],
            "equipment_capacity": economy.equipment_capacity(extension),
            "bar": [_staple_view(staples_by_key[r.staple_key], today_iso, [], pictures.get(r.staple_key)) if r.staple_key in staples_by_key else
                    {"key": r.staple_key, "name": r.name, "category": economy.category(r.name), "line": "", "fresh": False, "fits": {},
                     **_product_picture(pictures.get(r.staple_key))}
                    for r in bar_rows.get(gym.id, [])],
            "bar_capacity": economy.bar_capacity(extension), "bar_fit": fit,
            "economy": {
                "guests_per_day": round(guests), "gold_per_day": round(per_day), "stored": economy.stored_gold(per_day, hours),
                "capacity": economy.store_capacity(per_day), "stars": stars, "shared": shared,
                "likes": {kind: round(economy.appeal(kind, live, items), 2) for kind in mix} if gym.opened_at else {},
            },
            "reviews": [{"id": r.id, "guest": r.guest, "kind": r.kind, "kind_label": economy.RESIDENT_LABEL.get(r.kind, r.kind),
                         "stars": r.stars, "text": r.text, "date": (_aware(r.created_at) or now).date().isoformat(),
                         "new": seen is None or (_aware(r.created_at) or now) > seen} for r in latest[:6]],
            "reviews_new": sum(1 for r in latest if seen is None or (_aware(r.created_at) or now) > seen),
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
    on_bars: dict[str, list[int]] = {}
    for gym_id, rows in bar_rows.items():
        for row in rows:
            on_bars.setdefault(row.staple_key, []).append(gym_id)
    return {
        "districts": districts,
        "gyms": list(gym_views.values()),
        "places": {"total": city.gym_places(profile.stage), "used": len(gyms), "next_title": city.next_place_title(profile.stage)},
        "hearts_per_gym": city.HEARTS_PER_GYM,
        "ready": ready,
        "wallet": wallet,
        "year": year,
        "found_cost": economy.found_cost(len(gyms)),
        "catalogue": [{"key": i.key, "name": i.name, "line": i.line,
                       "likes": [economy.RESIDENT_LABEL[k] for k, v in sorted(i.likes.items(), key=lambda kv: -kv[1]) if v >= 0.15]}
                      for i in economy.CATALOGUE.values()],
        "recipes": [_staple_view(s, today_iso, on_bars.get(s.key, []), pictures.get(s.key)) for s in staples],
        "resident_labels": economy.RESIDENT_LABEL,
    }


def due_reviews(db: Session, profile: RagnarokProfile, shown: dict, now: datetime) -> list[dict]:
    """The reviews to write now: one per opened gym when its last one is older than ten hours."""
    out = []
    for gym in gyms_of(db, profile.user_id):
        latest = (db.query(RagnarokReview).filter(RagnarokReview.gym_id == gym.id)
                  .order_by(RagnarokReview.created_at.desc()).first())
        if gym.ruined_at or not reviews.due(gym, latest, now):
            continue
        gym_view = next(g for g in shown["gyms"] if g["id"] == gym.id)
        if not gym_view["hearts"]:
            continue
        items = [e["key"] for e in gym_view["equipment"]]
        out.append(reviews.plan(db, gym, gym_view, city.DISTRICTS[gym.district]["residents"], items,
                                [b["name"] for b in gym_view["bar"]], now))
    return out


# ── the year 2027: gold for deeds, Wehrkraft, Walhall ────────────────────────────

def power_of(gyms: list[RagnarokGym], walhall: int) -> float:
    """Wehrkraft: opened gyms that stand (ruins do not fight), their extensions and Walhall."""
    return economy.wehrkraft([g.extension or 1 for g in gyms if g.opened_at and not g.ruined_at], walhall or 0)


def credit_deeds(db: Session, profile: RagnarokProfile, record_days: int) -> int:
    """Gold for every record day and passed trial, paid once. The first time, the old Eisen is changed into gold."""
    passed = db.query(RagnarokTrial).filter(RagnarokTrial.user_id == profile.user_id, RagnarokTrial.status == "bestanden").count()
    if not profile.deeds_synced:
        won = db.query(RagnarokFight).filter(RagnarokFight.user_id == profile.user_id, RagnarokFight.outcome == "gewonnen").count()
        old_iron = max(0, record_days + 2 * passed + 2 * won - (profile.iron_spent or 0))
        paid = economy.GOLD_PER_OLD_IRON * old_iron
        profile.records_paid, profile.trials_paid, profile.deeds_synced = record_days, passed, True
    else:
        paid = (economy.GOLD_PER_RECORD_DAY * max(0, record_days - (profile.records_paid or 0))
                + economy.GOLD_PER_TRIAL * max(0, passed - (profile.trials_paid or 0)))
        profile.records_paid = max(profile.records_paid or 0, record_days)
        profile.trials_paid = max(profile.trials_paid or 0, passed)
    profile.gold = (profile.gold or 0) + paid
    db.flush()
    return paid


def build_walhall(db: Session, profile: RagnarokProfile) -> int:
    cost = economy.walhall_next(profile.walhall or 0)
    if cost is None:
        raise GymError("Walhall ist vollendet.")
    if (profile.gold or 0) < cost:
        raise GymError(f"Für den nächsten Abschnitt fehlen noch {cost - (profile.gold or 0)} Gold.")
    profile.gold -= cost
    profile.walhall = (profile.walhall or 0) + 1
    db.flush()
    return profile.walhall


def year_view(db: Session, profile: RagnarokProfile, gyms: list[RagnarokGym], today) -> dict:
    power = power_of(gyms, profile.walhall or 0)
    fights = (db.query(RagnarokFight, RagnarokBeast).join(RagnarokBeast, RagnarokFight.beast_id == RagnarokBeast.id)
              .filter(RagnarokFight.user_id == profile.user_id, RagnarokBeast.week_start >= economy.RAGNAROK_START).all())
    waves = []
    for wave in economy.RAGNAROK:
        fought = next((f for f, b in fights if b.week_start == wave["start"]), None)
        waves.append({"name": wave["name"], "start": wave["start"].isoformat(), "end": wave["end"].isoformat(), "factor": wave["factor"],
                      "outcome": fought.outcome if fought else None, "beats": power >= wave["factor"]})
    return {
        "season": economy.season(today), "walhall": profile.walhall or 0, "walhall_stages": economy.WALHALL_STAGES,
        "walhall_next": economy.walhall_next(profile.walhall or 0), "wehrkraft": power, "forecast": economy.forecast(power),
        "ragnarok_start": economy.RAGNAROK_START.isoformat(), "year_end": economy.YEAR_END.isoformat(),
        "weeks_left": max(0, -(-(economy.RAGNAROK_START - today).days // 7)), "waves": waves,
        "won_waves": sum(1 for w in waves if w["outcome"] == "gewonnen"),
    }
