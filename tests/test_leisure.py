from concurrent.futures import ThreadPoolExecutor
from datetime import date

import pytest
from fastapi.testclient import TestClient

from backend import leisure
from backend.app import build_app
from backend.news.fetch_feed import FeedClient
from backend.zodiac import calendar_sign

TODAY = date(2026, 12, 16)


@pytest.fixture
def client(tmp_path):
    app = build_app(str(tmp_path / "test.sqlite3"), FeedClient(timeout=0.05), TODAY)
    with TestClient(app) as test:
        yield test


def test_tarot_deck_complete_no_repeats_and_keeps_exact_order():
    stream = []
    for i in range(22):
        cards = leisure.take_card(stream)
        assert cards["opened"]
        assert cards["drawn"][:-1] == stream
        assert len(set(cards["drawn"])) == i + 1
        assert cards["card"]["text"] in leisure.TAROT[cards["card"]["index"]][3:]
        stream = cards["drawn"]
    assert len(set(stream)) == 22
    assert not leisure.take_card(stream)["opened"]


def test_tarot_reloaded_is_not_redrawn_and_new_day_independent(client):
    day = "/api/leisure/tarot?date=2026-12-16"
    assert "cards" not in client.get(day).json()  # нет GET-действия для вытягивания
    assert client.get("/api/leisure/reading?date=2026-12-16").json()["tarot"]["cards"] == []
    first = client.post(day).json()
    assert first["drawn"] and len(first["cards"]) == 1 and first["remaining"] == 21, first
    assert first["cards"][0]["position"] == "up"
    assert client.get("/api/leisure/reading?date=2026-12-16").json()["tarot"]["cards"] == first["cards"]
    second = client.post(day).json()
    assert second["drawn"] and len(second["cards"]) == 2 and second["completed"] is False
    assert second["cards"][0] == first["cards"][0]
    assert len({card["title"] for card in second["cards"]}) == 2
    third = client.post(day).json()
    assert third["completed"] and len(third["cards"]) == 3
    assert third["next_position"] is None
    assert third["cards"][:2] == second["cards"]
    assert client.get("/api/leisure/reading?date=2026-12-17").json()["tarot"]["cards"] == []
    assert client.post("/api/leisure/tarot/reset?date=2026-12-16").json()["cards"] == []
    assert client.get("/api/leisure/reading?date=2026-12-16").json()["tarot"]["cards"] == []


def test_dice_needs_action_two_throws_and_other_day(client):
    path = "/api/leisure/dice?date=2026-12-16"
    assert client.get("/api/leisure/reading?date=2026-12-16").json()["dice"]["last"] is None
    first = client.post(path).json()
    second = client.post(path).json()
    assert first["drawn"] and second["drawn"]
    assert 1 <= first["value"] <= 6 and 1 <= second["value"] <= 6
    assert first["remaining"] == 1 and second["remaining"] == 0
    denied = client.post(path).json()
    assert not denied["drawn"] and denied["value"] is None and denied["remaining"] == 0 and denied["message"]
    info = client.get("/api/leisure/reading?date=2026-12-16").json()["dice"]
    assert info["last"] == second["value"] and info["remaining"] == 0
    assert client.post("/api/leisure/dice?date=2026-12-17").json()["drawn"]
    assert client.post("/api/leisure/dice?date=2026-12-15").json()["drawn"]


def test_prediction_day_and_sign_print_not_adaptation(client):
    client.put("/api/profile?date=2026-12-16", json={"birth_date": "1988-08-25", "interests": []})
    first = client.get("/api/leisure/reading?date=2026-12-16").json()["prediction"]
    again = client.get("/api/leisure/reading?date=2026-12-16").json()["prediction"]
    other = client.get("/api/leisure/reading?date=2026-12-15").json()["prediction"]
    assert first == again and first["zodiac"] == "Дева"
    assert "развлекательная" in first["zodiac_text"].lower() and first["kind"] == "развлечение"
    assert other["selected_date"] != first["selected_date"] and other["zodiac"] == "Дева"
    assert other["title"] != first["title"] and other["text"] != first["text"] and other["zodiac_text"] != first["zodiac_text"]
    assert client.get("/api/adaptation").json()["params"]["revision"] == 0


def test_missing_birth_and_boundary_dates_use_general_text(client):
    general = client.get("/api/leisure/reading?date=2026-12-15").json()["prediction"]
    assert general["zodiac"] is None
    assert general["zodiac_label"].startswith("Развлекательная подсказка")
    assert "Укажите дату рождения" in general["zodiac_text"]
    assert client.put("/api/profile", json={"birth_date": "2000-02-29", "interests": []}).status_code == 200
    general_leap = client.get("/api/leisure/reading?date=2026-12-15").json()["prediction"]
    assert general_leap["zodiac"] == "Рыбы" and "Для знака Рыбы" in general_leap["zodiac_text"]
    assert calendar_sign(date(1980, 1, 20)) is None
    assert calendar_sign(date(1980, 1, 25)) == "Водолей"
    assert calendar_sign(date(1980, 12, 26)) == "Козерог"
    assert general_leap["zodiac_rule"] != general["zodiac_rule"]


def test_day_reset_does_not_clear_habits_or_feed(client):
    client.post('/api/habits', json={'name': 'Сон', 'selected_date': '2026-12-16'})
    client.post('/api/leisure/tarot?date=2026-12-16')
    client.post('/api/leisure/dice?date=2026-12-16')
    client.post('/api/leisure/tarot/reset?date=2026-12-16')
    assert len(client.get('/api/habits?date=2026-12-16').json()['items']) == 1
    assert client.get('/api/leisure/reading?date=2026-12-16').json()['dice']['remaining'] == 1
    assert client.post('/api/adaptation/reset').json()['params']['weights'] == {'topics': {}, 'categories': {}}


def test_extra_tarot_cards_and_legacy_migration(tmp_path):
    from backend.storage import Store
    s = Store(tmp_path/'legacy.sqlite3')
    # Ручная старая БД: три позиции, только 1-я занята; новая схема должна сохранить карту.
    with s.transaction() as db:
        db.execute("DROP TABLE tarot_draws")
        db.execute("CREATE TABLE tarot_draws(day TEXT, position TEXT, card_index INTEGER, reversed INTEGER, drawn_at TEXT, PRIMARY KEY(day, position), UNIQUE(day, card_index))")
        db.execute("INSERT INTO tarot_draws VALUES ('2026-12-15','up',1,0,'earlier')")
    migrated = Store(tmp_path/'legacy.sqlite3')
    assert migrated.tarot_cards(date(2026,12,15))[0]['card_index'] == 1
    for i in range(24):
        _, cards = migrated.draw_tarot(date(2026,12,16), i+1, leisure.take_card, f't{i}')
        assert len(cards) == min(i+1, 22)
    assert len({c['card_index'] for c in cards}) == 22
    assert [c['position'] for c in cards[:3]] == ['up','core','ahead'] and all(c['position'].startswith('extra:') for c in cards[3:])
    reopened = Store(tmp_path/'legacy.sqlite3')
    assert reopened.tarot_cards(date(2026,12,16)) == cards
    assert len({c['card_index'] for c in reopened.tarot_cards(date(2026,12,16))}) == 22


def test_same_request_key_retried_does_not_consume_second_throw_or_card(client):
    headers = {'X-Navigator-Request': 'safe-retry'}
    first = client.post('/api/leisure/dice?date=2026-12-16', headers=headers).json()
    again = client.post('/api/leisure/dice?date=2026-12-16', headers=headers).json()
    assert first == again and first['drawn'] and first['remaining'] == 1
    finish = client.post('/api/leisure/dice?date=2026-12-16', headers={'X-Navigator-Request': 'next-throw'}).json()
    assert finish['drawn'] and finish['remaining'] == 0
    tarot = client.post('/api/leisure/tarot?date=2026-12-16', headers=headers).json()
    retry = client.post('/api/leisure/tarot?date=2026-12-16', headers=headers).json()
    assert tarot == retry and len(tarot['cards']) == 1
    next_card = client.post('/api/leisure/tarot?date=2026-12-16', headers={'X-Navigator-Request': 'new-click'}).json()
    assert next_card['drawn'] and len(next_card['cards']) == 2


def test_parallel_tarot_and_dice_requests_are_linearized(client):
    def draw(i):
        if i < 3:
            return client.post('/api/leisure/tarot?date=2026-12-13').json()
        return client.post('/api/leisure/dice?date=2026-12-13').json()
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(draw, range(6)))
    dice = [result for result in results if result['effect'] == 'dice']
    assert sum(bool(result['drawn']) for result in dice) == 2
    cards = client.get('/api/leisure/reading?date=2026-12-13').json()['tarot']['cards']
    assert len({c['title'] for c in cards}) == len(cards) == 3
    assert sum(1 for x in results if x.get('drawn') and x['effect'] == 'tarot') <= 3
    assert client.post('/api/leisure/reading').status_code == 405
    assert client.get('/api/leisure/reading?date=не-дата').status_code == 422
