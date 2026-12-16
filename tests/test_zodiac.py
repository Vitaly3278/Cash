from datetime import date
from backend.zodiac import calendar_sign


def test_sign_groups_are_printed_only_inside_groups():
    assert calendar_sign(date(1990, 8, 25)) == "Дева"
    assert calendar_sign(date(1990, 12, 25)) == "Козерог"
    assert calendar_sign(date(1990, 1, 10)) == "Козерог"
    assert calendar_sign(date(1990, 2, 10)) == "Водолей"
    assert calendar_sign(date(1990, 3, 10)) == "Рыбы"


def test_sign_boundaries_never_guess_between_models():
    for month, day in [(1,20),(2,19),(3,21),(4,20),(5,21),(6,22),(7,23),(8,23),(9,23),(10,23),(11,22),(12,22)]:
        assert calendar_sign(date(1990, month, day)) is None
    assert calendar_sign(date(2000, 2, 29)) is None
    assert calendar_sign(None) is None
