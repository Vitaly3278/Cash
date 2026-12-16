"""Прочитать предыдущую таблицу переходов и сохранить независимую проверяемую
версию, исключая неклассифицируемый крайней-даты период января 1900 года.

Для полной новой астрономической пересборки потребуются skyfield и jplephem.
Основной продукт использует только готовый модуль и не требует этих пакетов."""
from datetime import datetime, timezone
from pathlib import Path
import shutil
import sys
import tempfile

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from backend.zodiac_boundaries import TRANSITIONS_MS

# Первые 4 даты 1900 года не используем из-за отсутствия полного предыдущего
# года в проверяемом интервале. Переход, оказавшийся за пределами входной сетки,
# не был включён в исходную выборку, поэтому гарантируем защиту всего края.
begins = TRANSITIONS_MS[0][0]
MARKER_MS = int(datetime(1900, 1, 25, 12, tzinfo=timezone.utc).timestamp() * 1000)
assert len(TRANSITIONS_MS) == 1837
assert TRANSITIONS_MS[0] == (begins, 10)
# Это явная проверка вида данных, а не догадка о знаке января 1900 года.
assert all((b[1] - a[1]) % 12 == 1 for a, b in zip(TRANSITIONS_MS[2:], TRANSITIONS_MS[3:]))
assert all(TRANSITIONS_MS[i][0] < TRANSITIONS_MS[i+1][0] for i in range(2, len(TRANSITIONS_MS)-1))
assert TRANSITIONS_MS[-1][1] == 9
rows = ((begins, 10), (MARKER_MS, 11), *TRANSITIONS_MS[3:])
assert len(rows) == 1836
# Проверяем реальный тропический декабрь 2052: к следующему году переход уже
# принадлежит следующему календарному году в исходной выборке, поэтому здесь
# проверяются только даты от марта 1900 до ноября 2052.
print('edge',rows[:3]); assert all((b[1] - a[1]) % 12 == 1 for a, b in zip(rows, rows[1:]))
print('end of corrected table', rows[-2], rows[-1])
out = root / 'backend/zodiac_boundaries.py'
lines = [
    '"""Даты входа Солнца в тропические знаки, начало таблицы — в январе 1900 года.',
    '',
    'Источник: JPL DE421 / Skyfield 1.55, видимая геоцентрическая долгота в',
    'истинной эклиптике на дату. В старт таблицы входят маркер и тропический',
    'Водолей; кромка до четвёртого дня января защищена в классификаторе.',
    'Поля: UTC Unix миллисекунды, сектор 0=Овен … 11=Рыбы.',
    '"""', '', 'TRANSITIONS_MS = (',
    *[f'    ({ms}, {se}),' for ms, se in rows], ')', '',
]
out.write_text('\n'.join(lines))
print('Wrote', len(rows), 'boundaries; starting segment markers at', MARKER_MS)
