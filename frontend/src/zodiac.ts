/** Тропический знак по дате рождения. Классификация секторов эклиптики для интерфейса,
 * не научно подтверждённое свойство личности. Для 1900–2100 используется Astronomy Engine:
 * SunPosition даёт направление на Солнце, угол проектируется на плоскость эклиптики.
 * Границы считаем по году: от 1 января продолжаем долготу от известной точки и
 * разбираем каждый переход через кратное 30° бисекцией части отрезка. */
import * as Astronomy from 'astronomy-engine';

const SIGNS = ['Овен', 'Телец', 'Близнецы', 'Рак', 'Лев', 'Дева', 'Весы', 'Скорпион', 'Стрелец', 'Козерог', 'Водолей', 'Рыбы'];
const cache = new Map<number, [number, string][]>();
const radians = Math.PI / 180;

function angle(moment: number): number {
  const sun = Astronomy.SunPosition(new Date(moment));
  return (180 + Math.atan2(sun.vec.y * Math.cos(23.445 * radians), sun.vec.x) / radians + 360) % 360;
}

function boundaries(year: number): [number, string][] {
  const existing = cache.get(year);
  if (existing) return existing;
  const result: [number, string][] = [];
  const start = Date.UTC(year, 0, 1);
  const yearStep = 365 * 86_400_000;
  let estimate = (280.3 + (start - Date.UTC(2000, 0, 1, 12)) / 86_400_000 * 0.98564736) % 360;
  for (const sector of [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330]) {
    // Цель — абсолютная долгота этой точки на эклиптике года.
    const target = sector + 360 * Math.floor((estimate - sector + 180) / 360);
    // Ограничиваем поиск средней датой прохождения этого сектора, затем минимизируем.
    let guess = start + Math.max(0, Math.min(yearStep, (target - estimate + 360) % 360 / 0.98565 * 86_400_000));
    let lo = guess - 15 * 86_400_000, hi = guess + 15 * 86_400_000;
    const residual = (ms: number) => {
      let a = angle(ms) - sector;
      a -= Math.round(a / 360) * 360;
      return a;
    };
    // Проверяем бисекцию именно вблизи выбранного прохождения: слева меньше цели, справа больше.
    if (!(residual(lo) < 0 && residual(hi) > 0)) continue;
    for (let i = 0; i < 36; i++) {
      const mid = (lo + hi) / 2;
      if (residual(mid) < 0) lo = mid;
      else hi = mid;
    }
    if (lo >= start && hi < Date.UTC(year + 1, 0, 1)) result.push([Math.floor(sector / 30) % 12, new Date(hi).toISOString()]);
  }
  result.sort((a, b) => a[1].localeCompare(b[1]));
  cache.set(year, result);
  return result;
}

export function tropicalSunSign(birthDate: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return null;
  const year = Number(birthDate.slice(0, 4));
  if (year < 1900 || year > 2100) return null;
  const stamp = `${birthDate}T12:00:00Z`;
  let result = year === 1900 ? 'Козерог' : 'Рыбы';
  for (const y of [year === 1900 ? 1900 : year - 1, year]) {
    for (const [index, boundary] of boundaries(y)) {
      if (boundary > stamp) break;
      result = SIGNS[index];
    }
  }
  return result;
}
