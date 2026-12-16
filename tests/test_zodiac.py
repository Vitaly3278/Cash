from datetime import date, timezone
from pathlib import Path
import ast
import math
import re

import pytest

from backend.zodiac import calendar_sign, horoscope, MOMENTS, SECTORS, SIGNS
from backend.leisure import HOROSCOPE_PARAGRAPHS, PREDICTIONS, draw_prediction

# Порядок из астрономической таблицы: Овен=0, … Скорпион=7, …, Рыбы=11.
SUN_SIGN_INDEX = {"Овен": 0, "Телец": 1, "Близнецы": 2, "Рак": 3, "Лев": 4, "Дева": 5, "Весы": 6, "Скорпион": 7, "Стрелец": 8, "Козерог": 9, "Водолей": 10, "Рыбы": 11}


@pytest.mark.parametrize(("born", "sign"), [
    (date(1978, 11, 12), "Скорпион"),
    (date(1990, 8, 25), "Дева"),
    (date(1990, 12, 25), "Козерог"),
    (date(1990, 1, 10), "Козерог"),
    (date(1990, 2, 10), "Водолей"),
    (date(1990, 3, 10), "Рыбы"),
    (date(2000, 11, 5), "Скорпион"),
    (date(2000, 11, 28), "Стрелец"),
    (date(1990, 4, 15), "Овен"),
    (date(1990, 7, 1), "Рак"),
])
def test_reported_and_ordinary_dates_are_classified_from_verified_sun(born, sign):
    assert calendar_sign(born) == sign


def test_major_solar_ingresses_and_known_edge_days():
    assert calendar_sign(date(2026, 3, 17)) == "Рыбы"
    assert calendar_sign(date(2026, 3, 20)) is None
    assert calendar_sign(date(2026, 3, 25)) == "Овен"
    assert calendar_sign(date(2026, 6, 21)) is None
    assert calendar_sign(date(2026, 7, 2)) == "Рак"
    assert calendar_sign(date(2026, 7, 23)) is None
    assert calendar_sign(date(2026, 7, 30)) == "Лев"
    assert calendar_sign(date(2026, 10, 24)) is None
    assert calendar_sign(date(2026, 10, 28)) == "Скорпион"
    assert calendar_sign(date(2026, 11, 19)) == "Скорпион"
    assert calendar_sign(date(2026, 11, 23)) is None
    assert calendar_sign(date(2026, 11, 27)) == "Стрелец"


def test_dates_to_four_days_from_crossing_do_not_guess_birth_time_or_location():
    t1 = date(1978, 11, 22)
    t2 = date(2000, 11, 22)
    assert calendar_sign(t1) == calendar_sign(t2) is None
    assert calendar_sign(None) is None
    assert calendar_sign(date(1900, 1, 2)) is None
    assert calendar_sign(date(1900, 1, 20)) is None
    assert calendar_sign(date(1900, 1, 2)) is None
    # Граница 20 января пропущена в первом фрагменте: не выводим знак из его края.
    assert calendar_sign(date(1900, 1, 23)) is None
    assert calendar_sign(date(1900, 2, 2)) == "Рыбы"
    assert calendar_sign(date(1900, 4, 3)) == "Овен"
    assert calendar_sign(date(1900, 3, 21)) is None



def test_explicit_sign_argument_does_not_bypass_date_guarding():
    assert calendar_sign(date(1978, 11, 22), "Скорпион") is None


def test_table_has_monotonic_distinct_sector_entries_each_year():
    assert len(MOMENTS) == len(SECTORS) == 1836
    assert SUN_SIGN_INDEX["Козерог"] == 9 and SUN_SIGN_INDEX["Скорпион"] == 7
    assert all(math.isfinite(x) for x in MOMENTS)
    assert all(a < b for a, b in zip(MOMENTS, MOMENTS[1:]))
    assert all((b - a) % 12 == 1 for a, b in zip(SECTORS, SECTORS[1:]))
    # Нет выпавших многомесячных переходов.
    assert max(b-a for a,b in zip(MOMENTS[2:], MOMENTS[3:])) < 33 * 86_400_000
    assert 54 * 86_400_000 < MOMENTS[2] - MOMENTS[1] < 63 * 86_400_000  # только пропущенный край, он отключён
    # Последний солнцеворот завершён; следующие даты не получают выдумки.
    assert calendar_sign(date(2052, 12, 23)) is None
    assert all(calendar_sign(date(year, 1, 14)) == "Козерог" for year in range(1901, 2053))
    assert all(calendar_sign(date(year, 7, 14)) == "Рак" for year in range(1900, 2053))


def test_reported_birth_date_has_scorpio_template_for_days_even_just_after_boundary():
    nov12 = date(2026, 12, 5)
    day1 = horoscope(nov12, date(1978, 11, 12))["zodiac_text"]
    day2 = horoscope(date(2026, 12, 6), date(1978, 11, 12))["zodiac_text"]
    neutral = horoscope(nov12, date(1978, 11, 22))["zodiac_text"]
    # Для Скорпиона выбор дня меняет и текст, и это не текст соседнего знака или общий.
    assert len(HOROSCOPE_PARAGRAPHS["Скорпион"]) == 4
    assert day1 != day2
    assert "Для знака Скорпион" in day1 and "Для знака Скорпион" in day2
    assert "Укажите дату рождения" in neutral and neutral != day1
    missing_day = horoscope(nov12, None)["zodiac_text"]
    assert 'Для знака' not in missing_day


def test_all_signs_have_a_phrase_for_every_day_of_month_and_whole_year():
    # Каждый день выбирает шаблон по порядковому номеру выбранного дня.
    assert set(HOROSCOPE_PARAGRAPHS) == set(SIGNS)
    for sign, paragraphs in HOROSCOPE_PARAGRAPHS.items():
        assert len(paragraphs) == 4, sign
        texts = [draw_prediction(date.fromordinal(date(2024, 1, 1).toordinal()+i), sign)["zodiac_text"] for i in range(366)]
        assert len(set(texts)) == 4, sign
    assert len(PREDICTIONS) == 12


def test_generated_client_table_matches_backend():
    script = (Path(__file__).parent.parent / 'frontend/src/zodiac-boundaries.ts').read_text()
    def values(name):
        return re.search(rf'export const {name} = .*?\[([^\]]+)\]', script, re.S)[1].lower().split(',')
    assert [int(float(x)) for x in values('MOMENTS')] == [int(x) for x in MOMENTS]
    assert [int(x) for x in values('SECTORS')] == list(SECTORS)
    assert re.search(r'export const SIGNS = .*?\[([^\]]+)\]', script, re.S)[1].replace('"', '').replace('\n','').replace(' ','') == ','.join(SIGNS)


def test_public_ephemeris_check_when_installed():
    """Необязательная независимая сверка, если рядом имеется Skyfield и DE421.
    Основной проект от неё не зависит: он использует уже рассчитанные данные."""
    try:
        from skyfield.api import Loader
        from skyfield.framelib import ecliptic_frame
    except ModuleNotFoundError:
        pytest.skip("Для сверки нужны skyfield и jplephem; пакет не обязателен для запуска")
    loader = Loader(str(Path(__file__).resolve().parents[1] / 'data' / 'skyfield'))
    tscale, ephemeris = loader.timescale(), loader('de421.bsp')
    earth, sun = ephemeris['earth'], ephemeris['sun']
    # Проверяем не системные часы, а реальные моменты смены знака из таблицы.
    for index in (0, len(MOMENTS)//2, len(MOMENTS)-2):
        start = MOMENTS[index] + 86_400_000
        end = MOMENTS[index+1] - 86_400_000
        assert all(calendar_sign(date.fromtimestamp(ms/1000, timezone.utc)) == SIGNS[SECTORS[index]] for ms in (start,end))
        for ms, sector in [(MOMENTS[index], SECTORS[index]), (MOMENTS[index+1], SECTORS[index+1])]:
            t = tscale.tdb_jd(ms / 86_400_000 + 2440587.5 + 0.00082)
            longitude = earth.at(t).observe(sun).apparent().frame_latlon(ecliptic_frame)[1].degrees
            assert abs(longitude - sector*30) < 0.003
