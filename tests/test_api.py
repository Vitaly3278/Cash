from datetime import date, datetime, timezone
import pytest
from fastapi.testclient import TestClient

from backend import app as api_module
from backend.app import build_app
from backend.news.fetch_feed import FeedClient
from backend.profile import age_on, parse_date

TODAY = date(2026, 12, 16)


@pytest.fixture
def ctx(tmp_path, monkeypatch):
    monkeypatch.setattr(api_module, "now_utc", lambda: datetime(2026, 12, 16, 19, tzinfo=timezone.utc))
    application = build_app(str(tmp_path / "state.sqlite3"), FeedClient(timeout=0.1), TODAY)
    with TestClient(application) as client:
        yield client, application.state.store, application.state.client

def test_age_on_birthday_and_before_after(ctx):
    for born, today, age in [("2000-02-29", "2026-02-28", 25), ("2000-02-29", "2026-03-01", 26),
                              ("2008-12-16", "2026-12-16", 18), ("2008-12-17", "2026-12-16", 17),
                              ("2026-12-16", "2026-12-16", 0), ("1999-01-01", "2000-01-01", 1)]:
        assert age_on(date.fromisoformat(born), date.fromisoformat(today)) == age
    assert age_on(date(2000, 1, 1), date(1999, 12, 31)) is None

def test_date_parser_never_leaks_date_value_in_errors():
    with pytest.raises(ValueError) as failed:
        parse_date("2000-02-30", TODAY)
    assert "2000" not in str(failed.value) and "Такой" in str(failed.value)


def test_profile_rejects_bad_dates_and_keeps_old_value(ctx):
    client, _, _ = ctx
    for value in ("1999-02-30", "2027-01-01", "1990-13-10", "не дата", "02025-01-01"):
        answer = client.put("/api/profile", json={"birth_date": value, "interests": []})
        assert answer.status_code == 422
        assert value not in answer.text, "Пользовательская дата не возвращается в сообщении API"
    answer = client.put("/api/profile?date=2026-12-15", json={"birth_date": "2000-02-29", "interests": ["culture"]})
    assert answer.json()["age"] == 26 and answer.json()["age_note"] is None
    assert client.get("/api/profile?date=2026-02-28").json()["age"] == 25
    assert client.get("/api/profile?date=2000-02-28").json()["age"] is None
    assert client.get("/api/profile?date=2000-02-28").json()["age_note"]
    assert client.put("/api/profile", json={"birth_date": None, "interests": ["science"], "hack": 1}).status_code == 422
    assert client.get("/api/profile").json()["interests"] == ["culture"]

def test_interest_endpoint_is_idempotent_and_validated(ctx):
    client, _, _ = ctx
    added = client.post("/api/interests", json={"name": "science"})
    assert added.status_code == 200 and added.json()["interests"] == ["science"]
    again = client.post("/api/interests", json={"name": "science"})
    assert again.json()["interests"] == ["science"]
    assert client.post("/api/interests", json={"name": "unknown"}).status_code == 422
    assert client.delete("/api/interests/unknown").status_code == 422
    assert client.delete("/api/interests/unknown").status_code == 422
    removed = client.delete("/api/interests/science")
    assert removed.status_code == 200 and not removed.json()["interests"]

def test_marks_are_independent_between_days_and_survive_restart(tmp_path, ctx):
    client, store, _ = ctx
    response = client.post("/api/habits", json={"name": "  Прогулка  на   воздухе ", "selected_date": "2026-12-16"})
    assert response.status_code == 201
    habit = response.json()["items"][0]
    assert habit["name"] == "Прогулка на воздухе" and not habit["done"]
    for day, done in [("2026-12-15", True), ("2026-12-14", True), ("2026-12-14", False), ("2026-12-14", False)]:
        mark_url = f"/api/habits/{habit['id']}/mark"
        answer = client.put(mark_url, json={"selected_date": day}) if done else client.request("DELETE", mark_url, json={"selected_date": day})
        assert answer.status_code == 200 and answer.json()["done"] == done
    assert client.get("/api/habits?date=2026-12-15").json()["items"][0]["done"]
    assert not client.get("/api/habits?date=2026-12-16").json()["items"][0]["done"]
    assert client.get("/api/habits?date=2026-12-15").json()["items"][0]["history"] == ["2026-12-15"]
    assert client.post("/api/habits", json={"name": "   ", "selected_date": "2026-12-16"}).status_code == 422
    assert client.put("/api/habits/999/mark", json={"selected_date": "2026-12-16"}).status_code == 404
    restarted = build_app(str(tmp_path / "state.sqlite3"), FeedClient(timeout=0.1), TODAY)
    with TestClient(restarted) as other:
        assert other.get("/api/habits?date=2026-12-15").json()["items"][0]["done"]


def test_rating_reset_and_news_order_preserved(ctx, monkeypatch):
    now = api_module.now_utc()
    client, store, feeds = ctx
    def fixture_fetch(feed):
        raise api_module.FeedError("Тестовый транспорт отключён")
    monkeypatch.setattr(feeds, 'fetch', fixture_fetch)
    a = {"url": "https://www.kommersant.ru/doc/1", "title": "Кино", "description": "", "source_id": "kommersant", "source_name": "Коммерсантъ",
         "source_feed_url": "https://www.kommersant.ru/RSS/section-culture.xml", "source_category": "Культура",
         "source_feed_title": "Культура", "category": "Культура", "topic": "culture", "feed_url": "https://www.kommersant.ru/RSS/section-culture.xml",
         "image_url": None, "published_at": now.isoformat(), "fetched_at": now.isoformat()}
    store.save_articles([a, {**a, "url": "https://www.kommersant.ru/doc/2", "title": "Спорт", "category": "Спорт", "topic": "sport"}])
    client.post("/api/habits", json={"name": "Тест", "selected_date": "2026-12-16"})
    client.put("/api/profile", json={"birth_date": "1990-05-06", "interests": []})
    first = client.post(f"/api/news/{a['url']}/rating", json={"rating": "interesting"}).json()
    assert first["params"]["revision"] == 1 and first["news"]["items"][0]["url"] == a["url"]
    assert first["news"]["items"][0]["ranking"]["personal"] > 0
    histories = first["params"]["history"]
    assert histories[0]["signals"]["rating"] == "interesting"
    assert client.post(f"/api/news/{a['url']}/rating", json={"rating": "interesting"}).json()["params"]["revision"] == 1
    # Сетевой сбой всех источников: локальный снимок и оценка пользователя сохраняются.
    def unavailable(feed):
        raise api_module.FeedError("Временная ошибка")
    monkeypatch.setattr(feeds, "fetch", unavailable)
    feeds.refresh(store)
    cached = client.get("/api/adaptation").json()["news"]
    assert cached["feeds"]["available"] == 0 and not cached["feeds"]["checking"]
    assert cached["items"][0]["rating"] == "interesting"
    assert cached["items"][0]["published_at"] == a["published_at"]
    # Следующий источник отвечает, другой недоступен: частичный отчет различает
    # свежие и сохранённые данные. Здесь публикуем тот же материал без новой версии.
    def mixed(feed):
        if feed.id == "kommersant-culture":
            return (
                f'<rss version="2.0"><channel><title>Культура</title><item><title>{a["title"]}</title>'
                f'<link>{a["url"]}</link><description>{a["description"]}</description><category>Культура</category>'
                f'<pubDate>Wed, 16 Dec 2026 18:00:00 GMT</pubDate></item></channel></rss>'.encode(),
                now,
            )
        raise api_module.FeedError("Другой источник не ответил")
    feeds.refresh(store)
    cached = client.get("/api/adaptation").json()["news"]
    # Для воспроизводимого теста частичного ответа проверяем только требующуюся ленту;
    # остальные источники не получают реальный сетевой запрос.
    feeds.feeds = tuple(feed for feed in feeds.feeds if feed.id == "kommersant-culture")
    def mixed_only(feed):
        return mixed(feed)
    monkeypatch.setattr(feeds, 'fetch', mixed_only)
    feeds.refresh(store)
    cached = client.get("/api/adaptation").json()["news"]
    assert cached["feeds"]["available"] == 1
    assert next(feed for feed in cached["feeds"]["feeds"] if feed['id'] == 'kommersant-culture')['state'] == 'fresh'
    assert cached["items"][0]["rating"] == "interesting"
    assert cached["items"][0]["fetched_at"] == now.isoformat()

    # Издатель исправляет дату. Это предложение: подтверждённый текст и оценка не меняются.
    def corrected(feed):
        if feed.id == "kommersant-culture":
            raw, _ = mixed(feed)
            return raw.replace(b"18:00:00 GMT", b"18:10:00 GMT"), now
        raise api_module.FeedError("Источник не получил новую информацию")
    monkeypatch.setattr(feeds, "fetch", corrected)
    feeds.refresh(store)
    proposal = client.get("/api/news").json()["items"][0]
    assert proposal["proposed_revision"]["published_at"] != proposal["published_at"]
    assert proposal["rating"] == "interesting"
    final = client.post(f"/api/news/{a['url']}/accept-revision").json()["news"]["items"][0]
    assert not final["proposed_revision"] and final["published_at"] == proposal["proposed_revision"]["published_at"]
    assert final["rating"] == "interesting"
    reverted = client.post(f"/api/news/{a['url']}/rating", json={"rating": "boring"}).json()
    assert reverted["params"]["weights"]["topics"]["culture"] == -0.5
    after_reset = client.post("/api/adaptation/reset").json()
    assert after_reset["params"]["weights"] == after_reset["params"]["default_weights"]
    assert after_reset["params"]["history"] and {e["action"] for e in after_reset["params"]["history"]} == {"rating"}
    assert after_reset["params"]["updated_at"] is None
    assert after_reset["news"]["items"][0]["rating"] is None
    assert store.habits(now.date())[0]["name"] == "Тест"
    assert store.profile()["birth_date"] == "1990-05-06"
    assert after_reset["news"]["items"][0]["ranking"]["personal"] == 0
    # Ошибочный адрес не становится оценкой.
    before = store.adaptation()
    assert client.post("/api/news/does-not-exist/rating", json={"rating": "interesting"}).status_code == 404
    assert store.adaptation() == before
