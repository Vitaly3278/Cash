from datetime import datetime, timedelta, timezone
from copy import deepcopy

import pytest
from backend.personalization import DEFAULT_WEIGHTS, TOPIC_LIMIT, rank_articles, score_article, update_weights

NOW = datetime(2026, 12, 16, 19, tzinfo=timezone.utc)
def article(topic: str, category: str, age: float = 0) -> dict:
    return {"url": f"https://example.test/{topic}", "topic": topic, "category": category,
            "published_at": (NOW - timedelta(days=age)).isoformat()}

def test_default_rank_uses_time_without_changing_taste():
    weights = deepcopy(DEFAULT_WEIGHTS)
    data = rank_articles([article("culture", "Культура", 2), article("science", "Наука и техника", 0)], weights, [], NOW)
    assert weights == DEFAULT_WEIGHTS
    assert [x["topic"] for x in data] == ["science", "culture"]
    assert all(x["ranking"]["personal"] == 0 for x in data)

def test_positive_and_negative_feedback_in_both_directions():
    before = score_article(article("culture", "Культура"), DEFAULT_WEIGHTS, [], NOW)["score"]
    up = update_weights(DEFAULT_WEIGHTS, None, "culture", "Культура", "interesting")
    down = update_weights(DEFAULT_WEIGHTS, None, "culture", "Культура", "boring")
    assert up["topics"]["culture"] == 0.5 and up["categories"]["Культура"] == 0.5
    assert score_article(article("culture", "Культура"), up, [], NOW)["score"] > before
    assert score_article(article("culture", "Культура"), down, [], NOW)["score"] < before
    assert DEFAULT_WEIGHTS == {"topics": {}, "categories": {}}

def test_replacing_rating_subtracts_old_signal_exactly():
    up = update_weights(DEFAULT_WEIGHTS, None, "culture", "Культура", "interesting")
    changed = update_weights(up, "interesting", "culture", "Культура", "boring")
    down = update_weights(DEFAULT_WEIGHTS, None, "culture", "Культура", "boring")
    assert changed == down
    assert update_weights(down, "boring", "culture", "Культура", "boring") == down

def test_persistent_reversals_never_overshoot_and_cap_has_headroom():
    weights = update_weights(DEFAULT_WEIGHTS, None, "culture", "Культура", "interesting")
    for _ in range(20):
        weights = update_weights(weights, "interesting", "culture", "Культура", "boring")
        assert weights["topics"]["culture"] < 0
        weights = update_weights(weights, "boring", "culture", "Культура", "interesting")
        assert weights["topics"]["culture"] > 0


def test_weights_are_bounded_and_unknown_topics_fall_back_to_category():
    weights = update_weights(DEFAULT_WEIGHTS, None, "culture", "Новый раздел", "interesting")
    for _ in range(100):
        weights = update_weights(weights, None, "culture", "Новый раздел", "interesting")
    assert abs(weights["topics"]["culture"]) <= TOPIC_LIMIT
    assert sum(map(abs, weights["topics"].values())) <= 5
    down = update_weights(DEFAULT_WEIGHTS, None, "unknown", "Погода", "boring")
    assert down["topics"]["unknown"] == -0.5 and down["categories"]["Погода"] == -0.5

def test_seen_preference_does_not_duplicate_bonus_for_many_keywords():
    weights = update_weights(DEFAULT_WEIGHTS, None, "culture", "Культура", "interesting")
    article_data = {**article("culture", "Культура"), "title": "культура культура культура культура"}
    first = score_article(article_data, weights, [], NOW)["personal"]
    another = score_article({**article_data, "title": "совсем другой заголовок"}, weights, [], NOW)["personal"]
    assert first == another and first > 0

def test_explicit_interest_wins_and_negative_weights_are_reported():
    neg = update_weights(DEFAULT_WEIGHTS, None, "science", "Наука и техника", "boring")
    ignored = score_article(article("science", "Наука и техника"), neg, [], NOW)
    chosen = score_article(article("science", "Наука и техника"), neg, ["science"], NOW)
    assert ignored["personal"] < 0 and ignored["reasons"]
    assert ignored["personal"] < 0 < chosen["personal"] and chosen["topic_weight"] < 0
    assert any("интерес" in r for r in chosen["reasons"])
    assert any("Рубрика" in r for r in chosen["reasons"])
