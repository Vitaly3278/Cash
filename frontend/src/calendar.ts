/** Календарные даты как строки ГГГГ-ММ-ДД; не переводим через локальную зону браузера. */
export function isoToday(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
export function shiftedDay(iso: string, amount: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + amount);
  return d.toISOString().slice(0, 10);
}
export function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !value.startsWith('20')) return false;
  const d = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}
const formatter = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const weekday = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', timeZone: 'UTC' });
const weekdays = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', timeZone: 'UTC' });
export function dayLabel(iso: string): string {
  return formatter.format(new Date(`${iso}T12:00:00Z`)).replace(/\sг\.?$/, '');
}
export function weekdayLabel(iso: string): string {
  return weekday.format(new Date(`${iso}T12:00:00Z`));
}
export function shortDay(iso: string): string { return dayLabel(iso); }
export function timeLabel(iso: string | null): string {
  return iso ? new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '—';
}
export function dayStrip(selected: string, today: string): { iso: string; day: string; weekday: string; now: boolean }[] {
  return Array.from({ length: 7 }, (_, index) => {
    const iso = shiftedDay(selected, index - 3);
    return { iso, day: iso.slice(8), weekday: weekdays.format(new Date(`${iso}T12:00:00Z`)), now: iso === today };
  });
}
export function shiftDaySafe(iso: string, delta: number, maximum = '2100-12-31'): string {
  const next = shiftedDay(iso, delta);
  return isDate(next) && next <= maximum ? next : iso;
}
/** Календарная сетка месяца. Дата строкой, без локальной полуночи и DST. */
export function monthDays(year: number, month: number): { iso: string; day: number }[] {
  const result = [];
  for (let day = 1; day <= 31; day++) {
    const iso = `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (!isDate(iso)) break;
    result.push({ iso, day });
  }
  return result;
}
