"""HTTP-граница личного кабинета. Один локальный пользователь, без внешней аутентификации."""

from contextlib import asynccontextmanager
from datetime import date, timedelta
import os
import threading
from pathlib import Path

from fastapi import FastAPI, HTTPException, Response, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .models import ProfileInput, HabitInput, DayInput, RatingInput, InterestName
from .profile import parse_date, public_profile, VALID_INTERESTS
from .storage import Store, db_time, now_utc
from .news.fetch_feed import FeedClient, public_article
from .news.sources import FEEDS
from .news.normalize import FeedError
from .personalization import DEFAULT_WEIGHTS, rank_articles, update_weights
from .leisure import TAROT, POSITIONS, take_card, draw_seed, roll_face
from .zodiac import horoscope, calendar_sign


def build_app(store_path: str | None = None, feed_client: FeedClient | None = None,
              today: date | None = None, static_path: str | None = None) -> FastAPI:
    store = Store(store_path or os.environ.get("NAVIGATOR_DB", "data/navigator.sqlite3"))
    client = feed_client or FeedClient()
    day_override = today
    local_static = Path(static_path or Path(__file__).resolve().parent.parent / "frontend" / "dist")

    def today_value() -> date:
        return day_override or now_utc().astimezone().date()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        yield
        client.client.close()

    app = FastAPI(title="Навигатор дня", version="0.1.0", lifespan=lifespan)
    app.state.store = store
    app.state.client = client

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, error: RequestValidationError):
        # Не возвращаем введённую дату или другую персональную строку в диагностике.
        fields = [".".join(str(x) for x in entry["loc"][1:]) for entry in error.errors() if entry.get("loc")]
        return JSONResponse(status_code=422, content={"detail": "Проверьте введённые данные.", "fields": fields})

    def day(value: str | None) -> date:
        if not value:
            return today_value()
        try:
            chosen = date.fromisoformat(value)
        except ValueError:
            raise HTTPException(422, "Некорректная дата. Используйте календарный формат ГГГГ-ММ-ДД") from None
        if not 1900 <= chosen.year <= 2100:
            raise HTTPException(422, "Поддерживаем даты с 1900 по 2100 год")
        return chosen

    def feed_payload(ok_optional: bool = False) -> dict:
        statuses = store.feed_statuses()
        items = []
        for feed in client.feeds:
            row = statuses.get(feed.url)
            if row is None:
                row = statuses.get(feed.watch_url)
            items.append({
                "id": feed.id, "name": feed.name, "label": feed.label, "url": row["feed_url"] if row else feed.url, "watch_url": feed.watch_url,
                "state": ("fresh" if row["ok"] else "cached" if row["fetched_at"] else "waiting")
                if row else ("checking" if ok_optional else "waiting"),
                "message": row["message"] if row else None, "checked_at": row["checked_at"] if row else None,
                "fetched_at": row["fetched_at"] if row else None, "count": row["count"] if row else 0,
            })
        return {"feeds": items, "available": sum(x["state"] == "fresh" for x in items),
                "problems": sum(x["state"] == "cached" for x in items),
                "checking": any(x["state"] == "checking" for x in items)}

    @app.get("/api/health")
    def health():
        return {"status": "ok", "today": today_value().isoformat()}

    @app.get("/api/profile")
    def get_profile(date: str = ""):
        return public_profile(store.profile(), day(date), today_value())

    @app.put("/api/profile")
    def put_profile(body: ProfileInput, selected_date: str = ""):
        try:
            parse_date(body.birth_date, today_value())
            store.save_profile(body.birth_date, body.interests)
        except ValueError as error:
            raise HTTPException(422, str(error)) from None
        return public_profile(store.profile(), day(selected_date), today_value())

    @app.post("/api/interests")
    def add_interest(body: InterestName, date: str = ""):
        name = body.name.strip()
        keys = [key for key, _ in VALID_INTERESTS]
        if name not in keys:
            raise HTTPException(422, "Выберите тему из списка")
        profile = store.profile()
        store.save_profile(profile["birth_date"], sorted(set(profile["interests"]) | {name}))
        return public_profile(store.profile(), day(date), today_value())

    @app.delete("/api/interests/{name}")
    def delete_interest(name: str, date: str = ""):
        if name not in {key for key, _ in VALID_INTERESTS}:
            raise HTTPException(422, "Тема не найдена в интересах")
        profile = store.profile()
        interests = [key for key in profile["interests"] if key != name]
        if interests == profile["interests"]:
            raise HTTPException(404, "Этот интерес ещё не выбран")
        store.save_profile(profile["birth_date"], interests)
        return public_profile(store.profile(), day(date), today_value())

    @app.get("/api/habits")
    def habits(date: str = ""):
        selected = day(date)
        return {"selected_date": selected.isoformat(), "items": [dict(item, history=store.habit_history(item["id"]) if item["done"] else None) for item in store.habits(selected)]}

    @app.post("/api/habits", status_code=201)
    def create_habit(body: HabitInput):
        selected = day(body.selected_date)
        habit_id = store.create_habit(body.name, db_time(now_utc()))
        return {"selected_date": selected.isoformat(), "items": store.habits(selected), "id": habit_id}

    @app.put("/api/habits/{habit_id}/mark")
    def set_mark(habit_id: int, body: DayInput):
        selected = day(body.selected_date)
        habit = store.habit(habit_id)
        if habit is None:
            raise HTTPException(404, "Привычка не найдена")
        changed = store.set_mark(habit_id, selected, True)
        return {"habit_id": habit_id, "selected_date": selected.isoformat(), "done": True, "changed": changed,
                "history": store.habit_history(habit_id)}

    @app.delete("/api/habits/{habit_id}/mark")
    def clear_mark(habit_id: int, body: DayInput):
        selected = day(body.selected_date)
        habit = store.habit(habit_id)
        if habit is None:
            raise HTTPException(404, "Привычка не найдена")
        changed = store.set_mark(habit_id, selected, False)
        return {"habit_id": habit_id, "selected_date": selected.isoformat(), "done": False, "changed": changed,
                "history": store.habit_history(habit_id)}

    @app.get("/api/news")
    def get_news(date: str = ""):
        selected = day(date)
        profile = store.profile()
        params = store.adaptation()
        ranked = rank_articles(store.articles(), params["weights"], profile["interests"], now_utc())
        return {
            "selected_date": selected.isoformat(), "items": [public_article(x) for x in ranked[:45]],
            "total": len(ranked), "feeds": feed_payload(), "profile": profile,
            "today": today_value().isoformat(),
        }

    # Статус отражает реальную задачу в текущем процессе. Задача не стартует
    # при статусе и не даёт перекрыть уже выполняющуюся проверку второй.
    refresh_lock = threading.Lock()

    def perform_refresh():
        import logging
        try:
            logging.getLogger("navigator").info("Starting feed refresh")
            client.refresh(store)
            logging.getLogger("navigator").info("Finished feed refresh")
        except Exception:
            logging.getLogger("navigator").exception("Refresh worker failed")
        finally:
            refresh_lock.release()

    def begin_refresh() -> bool:
        if not refresh_lock.acquire(blocking=False):
            return False
        try:
            threading.Thread(target=perform_refresh, name="news-refresh", daemon=True).start()
        except Exception:
            refresh_lock.release()
            raise
        return True

    @app.get("/api/news/status")
    def news_status(date: str = ""):
        return {"selected_date": day(date).isoformat(), **feed_payload(ok_optional=True)}

    @app.post("/api/news/refresh")
    def refresh_news():
        started = begin_refresh()
        return {"state": "checking" if started or refresh_lock.locked() else "idle", "message": "Обновляем ленты изданий; уже запущенная проверка продолжится"}

    def tarot_view(chosen: date, cards: list[dict]) -> dict:
        drawn = []
        # Хронологический порядок сохраняет первые три вытянутые карты на своих местах.
        for i, card in enumerate(cards):
            number, title, theme, direct, reverse = TAROT[card["card_index"]]
            place = card["position"]
            label = POSITIONS.get(place, "Из колоды" if place.startswith("extra:") else "Дополнительная карта")
            drawn.append({"number": number, "title": title, "theme": theme, "text": reverse if card["reversed"] else direct,
                          "reversed": bool(card["reversed"]), "position": place, "position_label": label, "ordinal": i + 1})
        return {"selected_date": chosen.isoformat(), "effect": "tarot", "kind": "развлечение", "remaining": 22 - len(cards),
                "total": 22, "cards": drawn, "next_position": POSITIONS.get(("up", "core", "ahead")[len(cards)]) if len(cards) < 3 else None,
                "completed": len(cards) >= 3, "exhausted": len(cards) >= 22}

    @app.get("/api/leisure/reading")
    def reading(date: str = ""):
        chosen = day(date)
        born = parse_date(store.profile()["birth_date"], today_value())
        sign = calendar_sign(born)
        prediction = horoscope(chosen, born, sign)
        prediction["zodiac"] = sign
        prediction["zodiac_label"] = f"Развлечение · знак по дате рождения: {sign}" if sign else "Развлекательная подсказка · дата у границы знака"
        cards = store.tarot_cards(chosen)
        return {"selected_date": chosen.isoformat(), "prediction": prediction, "tarot": tarot_view(chosen, cards),
                "reset_available": len(cards) > 0,
                "dice": {"last": store.last_die(chosen), "remaining": store.dice_left(chosen), "faces": 6}}

    # Один ключ повторной попытки = одна логическая карта/бросок. Состояние
    # сохраняется до ответа; после сетевой ошибки клиент может безопасно повторить.
    action_lock = threading.Lock()
    actions: dict[tuple[str, str, str], dict] = {}

    def action_key(request: Request, date: str, kind: str) -> tuple[str, str, str]:
        return (kind, date, request.headers.get("x-navigator-request", '')[:80])

    @app.post("/api/leisure/tarot")
    def open_tarot(request: Request, date: str = ""):
        chosen = day(date)
        key = action_key(request, chosen.isoformat(), "tarot")
        with action_lock:
            if key[2] and key in actions:
                return actions[key]
            _, cards = store.draw_tarot(chosen, draw_seed(), take_card, db_time(now_utc()))
            view = tarot_view(chosen, cards)
            view["drawn"] = len(cards) > 0 and view["cards"][-1]["ordinal"] == len(cards)
            if key[2]:
                actions[key] = view
                if len(actions) > 256:
                    actions.pop(next(iter(actions)))
            return view

    @app.post("/api/leisure/tarot/reset")
    def clear_tarot(date: str = ""):
        chosen = day(date)
        store.clear_tarot(chosen)
        return tarot_view(chosen, [])

    @app.post("/api/leisure/dice")
    def roll_die(request: Request, date: str = ""):
        chosen = day(date)
        key = action_key(request, chosen.isoformat(), "dice")
        with action_lock:
            if key[2] and key in actions:
                return actions[key]
            face = roll_face(draw_seed())
            result, left, drawn = store.take_die(chosen, face, db_time(now_utc()))
            answer = {"selected_date": chosen.isoformat(), "effect": "dice", "kind": "развлечение",
                      "value": result if drawn else None, "remaining": left, "faces": 6, "drawn": drawn,
                      "message": None if drawn else "На этот день броски уже исчерпаны. Выберите другой день или начните новый день."}
            if key[2]:
                actions[key] = answer
                if len(actions) > 256:
                    actions.pop(next(iter(actions)))
            return answer

    def get_params_body() -> dict:
        row = store.adaptation()
        return {
            "weights": row["weights"], "default_weights": DEFAULT_WEIGHTS, "updated_at": row["updated_at"],
            "revision": row["revision"], "history": store.adaptation_history(),
        }

    def current_view(date: str = "") -> dict:
        return {"params": get_params_body(), "news": get_news(date)}

    @app.get("/api/adaptation")
    def get_adaptation(date: str = ""):
        return current_view(date)

    @app.post("/api/news/{article_id:path}/rating")
    def rate(article_id: str, body: RatingInput, date: str = ""):
        news = get_news(date)
        item = store.article(article_id)
        if item is None:
            raise HTTPException(404, "Новость не найдена")
        if body.rating == item["rating"]:
            return current_view(date)
        stamp = db_time(now_utc())
        weights = update_weights(store.adaptation()["weights"], item["rating"], item["topic"], item["category"], body.rating, store.profile()["interests"])
        store.save_rating(item["url"], weights, body.rating,
                          {"previous": item["rating"], "rating": body.rating, "title": item["title"]}, stamp)
        return current_view(date)

    @app.post("/api/adaptation/reset")
    def reset_adaptation(date: str = ""):
        store.reset_adaptation(db_time(now_utc()))
        return current_view(date)

    @app.post("/api/news/{article_id:path}/accept-revision")
    def accept_news_revision(article_id: str, date: str = ""):
        if store.article(article_id) is None:
            raise HTTPException(404, "Новость не найдена")
        store.accept_revision(article_id)
        return current_view(date)

    @app.get("/api/sources/{article_id:path}")
    def article_source(article_id: str):
        item = store.article(article_id)
        if item is None:
            raise HTTPException(404, "Источник не найден")
        return {"url": item["url"], "title": item["title"], "source_name": item["source_name"],
                "feed_url": item["feed_url"], "source_category": item["source_category"],
                "category": item["category"], "published_at": item["published_at"],
                "fetched_at": item["fetched_at"], "description": item["description"]}

    @app.get("/api/media")
    def read_media(url: str):
        """Прокси без кэширования исходного файла: не перепубликуем и не подменяем чужой контент."""
        if url not in {x["image_url"] for x in store.articles() if x.get("image_url")}:
            raise HTTPException(404, "Медиафайл не относится к полученным новостям")
        try:
            with client.client.stream("GET", url) as response:
                kind = response.headers.get("content-type", "").split(";", 1)[0].strip().lower()
                if response.status_code != 200 or kind not in {"image/jpeg", "image/png", "image/webp"}:
                    raise HTTPException(502, "Изображение временно недоступно")
                buffer = bytearray()
                for chunk in response.iter_bytes():
                    buffer.extend(chunk)
                    if len(buffer) > 8_000_000:
                        raise HTTPException(502, "Изображение слишком большое")
                return Response(bytes(buffer), media_type=kind, headers={"Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff"})
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(502, "Не удалось получить изображение. Повторите позже") from None

    @app.api_route("/{path:path}", methods=["GET", "HEAD"])
    def frontend(path: str):
        if path.startswith("api/"):
            raise HTTPException(404, "Маршрут не найден")
        index = local_static / "index.html"
        asset = (local_static / path).resolve()
        if not index.exists():
            raise HTTPException(404, "Интерфейс не собран")
        if path and asset.is_relative_to(local_static.resolve()) and asset.is_file():
            return FileResponse(asset)
        return FileResponse(index)

    return app


app = build_app()
