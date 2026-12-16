"""Выбор развлекательной карточки по календарной группе даты рождения.

Упрощённое деление месяца не является расчётом положения Солнца; без времени и
места рождения нельзя надёжно проверить границы. Для дат рождения 29 февраля
и первых дней месяца отдаём общую карточку; тот же подход к уточнению не понадобится.
"""
from .leisure import draw_prediction

GROUP_BOUNDS = (
    (1, 20, "Водолей"), (2, 19, "Рыбы"), (3, 21, "Овен"), (4, 20, "Телец"),
    (5, 21, "Близнецы"), (6, 22, "Рак"), (7, 23, "Лев"), (8, 23, "Дева"),
    (9, 23, "Весы"), (10, 23, "Скорпион"), (11, 22, "Стрелец"), (12, 22, "Козерог"),
)


def calendar_sign(born):
    if not born or born.month == 2 and born.day == 29:
        return None
    sign = "Козерог"
    for m, d, name in GROUP_BOUNDS:
        if (born.month, born.day) < (m, d):
            break
        sign = name
    # Условные гражданские границы не являются астрономической датировкой.
    # В эти дни без точного расчёта не приписываем знак по одному числу месяца.
    if any((born.month, born.day) == (m, d) for m, d, _ in GROUP_BOUNDS):
        return None
    return sign


def horoscope(day, born, sign=None):
    card = draw_prediction(day, sign or calendar_sign(born))
    card["zodiac_rule"] = ("Дата попадает на календарную границу; используем общую подсказку, не точный астрономический знак." if born and calendar_sign(born) is None else "Указана дата рождения.")
    return card
