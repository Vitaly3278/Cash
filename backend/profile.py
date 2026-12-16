"""Возраст и тропический знак — календарные правила, не медицинская или астрологическая оценка."""

from datetime import date

VALID_INTERESTS = (
    ("welcome", "Главное"), ("society", "Общество"), ("world", "Мир"),
    ("economics", "Экономика"), ("culture", "Культура"), ("science", "Наука и техника"),
    ("sport", "Спорт"), ("travel", "Путешествия"),
)


def parse_date(value: str | None, today: date) -> date | None:
    if value is None:
        return None
    try:
        parsed = date.fromisoformat(value)
    except ValueError:
        raise ValueError("Такой календарной даты нет") from None
    if not 1900 <= parsed.year <= today.year:
        raise ValueError("Проверьте год рождения: допустимы 1900 год и позже, не будущее")
    if parsed > today:
        raise ValueError("Дата рождения не может быть в будущем")
    return parsed


def age_on(born: date, selected: date) -> int | None:
    if born > selected:
        return None
    return selected.year - born.year - ((selected.month, selected.day) < (born.month, born.day))


def public_profile(profile: dict, selected: date, today: date) -> dict:
    raw = profile.get("birth_date")
    born = parse_date(raw, today)
    return {
        "birth_date": raw,
        "interests": profile["interests"],
        "age": age_on(born, selected) if born and born <= selected else None,
        "age_note": "Возраст рассчитывается на выбранный день" if born and born > selected else None,
        "zodiac": None,
        "selected_date": selected.isoformat(),
        "available_interests": [{"key": key, "name": name} for key, name in VALID_INTERESTS],
    }
