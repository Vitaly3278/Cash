"""Выбор развлекательного гороскопа по реальной солнечной долготе на дату рождения.

Предположение: известна только дата, не время и место. Берём полдень UTC
гражданского дня. Если Солнце меняет знак в пределах 2 суток, не угадываем
знак: плитка показывает общую подсказку. Это классификация дня, не прогноз.

Таблица TRANSITIONS_MS сформирована JPL DE421 через Skyfield (MIT) в истинной
эклиптике/равноденствии даты. Нет ни фиксированных дат месяцев, ни проекции
вектора на условную плоскость. Для профиля: поле zodiac считается этим
классификатором, браузерная таблица — его зеркало.
"""
from bisect import bisect_right
from datetime import date
from .leisure import draw_prediction
from .zodiac_boundaries import TRANSITIONS_MS

SIGNS = ("Овен", "Телец", "Близнецы", "Рак", "Лев", "Дева", "Весы", "Скорпион", "Стрелец", "Козерог", "Водолей", "Рыбы")
MOMENTS = tuple(float(moment) for moment, _ in TRANSITIONS_MS)
SECTORS = tuple(sector for _, sector in TRANSITIONS_MS)
NS = 2 * 86_400_000


def calendar_sign(born, sign=None):
    """Знак для полудня UTC даты рождения; None у ближайшей смены знака,
    на неподтверждённом краю и вне таблицы. Лучше общая подсказка, чем догадка."""
    if born is None:
        return None
    moment = (date(born.year, born.month, born.day).toordinal() - date(1970, 1, 1).toordinal()) * 86_400_000 + 43_200_000
    if moment < MOMENTS[1] - NS:
        return None  # январь 1900: начальный фрагмент не подтверждён
    index = bisect_right(MOMENTS, moment) - 1
    if index < 0 or index + 1 >= len(MOMENTS):
        return None
    if moment >= MOMENTS[index + 1] - NS or moment < MOMENTS[index] + NS:
        return None
    return SIGNS[SECTORS[index]]


def horoscope(day, born, sign=None):
    resolved = calendar_sign(born, sign)
    card = draw_prediction(day, resolved)
    if resolved is None:
        card["zodiac_rule"] = ("Если дата рождения рядом со сменой знака, нужны точные дата и время рождения; показываем общую подсказку."
                               if born else "Дата рождения не указана: общая развлекательная подсказка, без знака.")
    else:
        card["zodiac_rule"] = "Знак по дате рождения (полдень UTC, тропическая эклиптика)."
    return card
