"""Генерирует зеркало серверной таблицы для профиля в браузере. Не требует сети."""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.zodiac import MOMENTS, SECTORS, SIGNS

root = Path(__file__).resolve().parents[1]
destination = root / 'frontend/src/zodiac-boundaries.ts'
rows = ['/** Сгенерировано scripts/build_zodiac_client.py из backend/zodiac_boundaries.py. */', f'export const MS = {len(MOMENTS)};', 'export const SIGNS = ' + repr(SIGNS).replace("'", '"') + ' as const;',
        'export const MOMENTS = new Float64Array([' + ','.join(f'{x:.3f}' for x in MOMENTS) + ']);',
        'export const SECTORS = new Uint8Array([' + ','.join(str(x) for x in SECTORS) + ']);', '']
destination.write_text('\n'.join(rows))
print(destination, 'rows', len(MOMENTS))
