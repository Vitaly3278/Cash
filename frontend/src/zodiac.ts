/** Тропический знак для интерфейса профиля, тот же источник, что у серверной плитки.
 * Даты скопированы из JPL DE421 / Skyfield (backend/zodiac_boundaries.py).
 * Дата рождения без времени: в пределах двух суток от смежного перехода показываем нейтральную подсказку. */
import { MOMENTS, SECTORS, SIGNS } from './zodiac-boundaries';

const DAY_STEP = 86_400_000;
const GUARD = 2 * DAY_STEP;

export function tropicalSunSign(birthDate: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return null;
  const year = Number(birthDate.slice(0, 4));
  const month = Number(birthDate.slice(5, 7));
  const day = Number(birthDate.slice(8, 10));
  const timestamp = Date.UTC(year, month - 1, day) + DAY_STEP / 2;
  const date = new Date(timestamp);
  if (!Number.isFinite(timestamp) || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  let low = 0, high = MOMENTS.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (MOMENTS[mid] <= timestamp) low = mid + 1;
    else high = mid;
  }
  const index = low - 1;
  if (index < 0 || index + 1 >= MOMENTS.length) return null;
  if (timestamp >= MOMENTS[index + 1] - GUARD || timestamp < MOMENTS[index] + GUARD) return null;
  return SIGNS[SECTORS[index]];
}
