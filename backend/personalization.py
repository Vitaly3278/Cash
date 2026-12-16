"""Явная адаптация на небольших весах. Одна оценка — один сигнал.

Оценки меняют тематический и рубричный веса. Оба объединяются при подборе.
Явный интерес даёт теме приоритет, но не меняет её сохранённый вес.
Свежесть в веса не входит; правит историю только новая оценка пользователя.
"""
from datetime import datetime
from math import exp

DEFAULT_WEIGHTS = {"topics": {}, "categories": {}}
TOPIC_LIMIT, CATEGORY_LIMIT, TOTAL_LIMIT = 4.0, 2.0, 5.0
UPDATE_STEP = 0.5
PREFERENCE_WEIGHT, RECENCY_WEIGHT = 1.5, 1.0
INTEREST_LIMIT, INTEREST_OFFSET = 10.0, 4.0
HALF_LIFE_DAYS = 0.5


def bonus(value: float) -> float:
    return INTEREST_LIMIT * value / (INTEREST_LIMIT + abs(value))


def update_weights(weights: dict, previous: str | None, topic: str, category: str,
                   rating: str, interests: tuple[str, ...] | list[str] | set[str] = ()) -> dict:
    """Перенастройка снимает актуальный вклад прежней оценки и добавляет новый,
    если ёмкость шкалы позволяет. Накопленный вклад других сигналов не меняется.
    Оценки отдельного материала ограничены общей ёмкостью ≤5 по каждой шкале."""
    if rating not in {"interesting", "boring"} or previous is not None and previous not in {"interesting", "boring"}:
        raise ValueError("Неизвестная оценка")
    result = {"topics": dict(weights.get("topics", {})), "categories": dict(weights.get("categories", {}))}
    if rating == previous:
        return result
    for group, key, limit in (("topics", topic, TOPIC_LIMIT), ("categories", category, CATEGORY_LIMIT)):
        if interests and key not in interests:
            continue
        value = result[group].get(key, 0.0)
        other = sum(abs(v) for k, v in result[group].items() if k != key)
        cap = min(limit, max(0.0, TOTAL_LIMIT - other))
        direction = 1.0 if rating == "interesting" else -1.0
        if previous is None:
            value += direction * min(UPDATE_STEP, max(cap - value * direction, 0.0))
        elif direction * value < 0:
            old_direction = -direction
            signed_cap = value * old_direction
            before = min(UPDATE_STEP, signed_cap)
            after = min(UPDATE_STEP, max(0.0, cap - signed_cap))
            value -= old_direction * (before + after)
        else:
            value = max(-cap, min(cap, value + direction * min(UPDATE_STEP, max(cap - value * direction, 0.0))))
        value = round(value, 4)
        if value:
            result[group][key] = value
        else:
            result[group].pop(key, None)
    return result


def score_article(article: dict, weights: dict, interests: list[str], now: datetime) -> dict:
    topic = weights["topics"].get(article["topic"], 0.0)
    category = weights["categories"].get(article["category"], 0.0)
    known = article["topic"] in interests
    if known:
        raw = bonus(INTEREST_OFFSET + topic) + (bonus(category) if topic >= 0 else -bonus(category))
        priority = "Явный интерес «" + article["topic"] + "»"
    else:
        raw = bonus(topic + category)
        priority = "Ваши оценки по теме" if topic else None
    personal = round(PREFERENCE_WEIGHT * raw, 4)
    age = max(0.0, (now - datetime.fromisoformat(article["published_at"])).total_seconds() / 86400)
    fresh = round(RECENCY_WEIGHT * exp(-age / HALF_LIFE_DAYS), 4)
    reasons = []
    if priority:
        sign = "+" if personal >= 0 else "−"
        reasons.append(f"{priority} · {sign}{abs(personal):.2f}")
    if category:
        sign = "+" if category > 0 else "−"
        reasons.append(f"Рубрика «{article['category']}» · {sign}{abs(category):.2f}")
    return {
        "base": fresh, "personal": personal, "score": round(fresh + personal, 4),
        "topic_weight": topic, "category_weight": category, "reasons": reasons,
        "freshness": "Издание опубликовало недавно" if age < 1 else "Публикация старше суток",
    }


def rank_articles(articles: list[dict], weights: dict, interests: list[str], now: datetime) -> list[dict]:
    scored = [{**article, "ranking": score_article(article, weights, interests, now)} for article in articles]
    return sorted(scored, key=lambda item: (item["ranking"]["score"], item["published_at"]), reverse=True)
