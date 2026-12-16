import { useState } from 'react';
import { isDate, dayLabel, dayStrip, shortDay, monthDays, weekdayLabel } from '../calendar';

type Props = {
  selected: string; today: string; busy: boolean;
  onSelect: (value: string) => void;
};
export function CalendarTile({ selected, today, busy, onSelect }: Props) {
  const initial = () => {
    const [year, month, day] = selected.split('-').map(Number);
    return new Date(year, month - 1, 15, 12);
  };
  const [month, setMonth] = useState(initial);
  const mount = month.getFullYear() * 12 + month.getMonth();
  const selectedYear = Number(selected.slice(0, 4));
  const selectedMonthIndex = Number(selected.slice(5, 7)) - 1;
  const selectedDay = Number(selected.slice(8, 10));
  const selectedMonth = selectedYear * 12 + selectedMonthIndex;
  const cells: ({ iso: string; day: number } | null)[] = [];
  if (month.getFullYear() >= 1900 && month.getFullYear() <= 2100) {
    const first = new Date(month.getFullYear(), month.getMonth(), 1, 12);
    for (let i = 0; i < (first.getDay() + 6) % 7; i++) cells.push(null);
    cells.push(...monthDays(month.getFullYear(), month.getMonth()));
  }
  const changeMonth = (amount: number) => {
    const next = mount + amount;
    if (next < 2000 * 12 || next > 2100 * 12) return;
    const year = Math.floor(next / 12);
    const month = next % 12;
    setMonth(new Date(year, month, 15, 12));
    // При переходе к часу дня сохраняем выбранное число и проверяем его существование.
    const prefix = `${year}-${String(month + 1).padStart(2, '0')}`;
    for (let day = selectedDay; day >= 1; day--) {
      const candidate = `${prefix}-${String(day).padStart(2, '0')}`;
      if (candidate <= today) { onSelect(candidate); break; }
    }
  };

  return <article className="card calendar-card" aria-labelledby="calendar-title">
    <header className="card-heading"><div><span className="eyebrow">01 · Календарь</span><h2 id="calendar-title">Выберите день</h2></div><span className="current-pill">{selectedMonth === mount && mount === new Date(`${today}T12:00:00Z`).getUTCFullYear() * 12 + new Date(`${today}T12:00:00Z`).getUTCMonth() ? 'Сегодня' : `Выбрано ${shortDay(selected)}`}</span></header>
    <div className="week-strip" aria-label="Дни вокруг выбранной даты">
      {dayStrip(selected, today).map(day => <button type="button" key={day.iso} disabled={busy || day.iso > today} aria-label={`${weekdayLabel(day.iso)}, ${dayLabel(day.iso)}${day.now ? ', сегодня' : ''}`} aria-pressed={day.iso === selected} className={`day-chip ${day.iso === selected ? 'selected' : ''} ${day.now ? 'today' : ''}`} onClick={() => onSelect(day.iso)}><span className="day-week">{day.now ? 'Сегодня' : day.weekday.replace('.', '')}</span><strong>{day.day}</strong></button>)}
    </div>
    <div className="calendar-divider"><span /> <span className="micro">весь месяц</span> <span /></div>
    <div className="month-toolbar"><button type="button" className="month-arrow" aria-label="Предыдущий месяц" disabled={busy || mount <= 2000 * 12} onClick={() => changeMonth(-1)}>←</button><strong>{month.toLocaleString('ru-RU', { month: 'long', year: 'numeric' })}</strong><button type="button" className="month-arrow" aria-label="Следующий месяц" disabled={busy || mount >= 2100 * 12} onClick={() => changeMonth(1)}>→</button></div>
    <div className="month-grid" aria-label="Календарная сетка месяца">
      {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(label => <span key={label} className="weekday" aria-hidden="true">{label}</span>)}
      {cells.map((cell, index) => cell ? <button type="button" key={cell.iso} disabled={busy || cell.iso > today} aria-label={dayLabel(cell.iso)} aria-pressed={selected === cell.iso} className={`month-day ${selected === cell.iso ? 'selected' : ''} ${cell.iso === today ? 'today' : ''}`} onClick={() => onSelect(cell.iso)}>{cell.day}</button> : <span key={`empty-${index}`} />)}
    </div>
    <label className={`date-input-label ${!isDate(selected) ? 'invalid' : ''}`}><span>Или введите дату</span><input type="text" inputMode="numeric" placeholder="ГГГГ-ММ-ДД" disabled={busy} maxLength={10} defaultValue={isDate(selected) ? selected : ''} key={selected} onFocus={e => { if (isDate(selected)) e.currentTarget.select(); }} onBlur={e => { e.currentTarget.value = selected; }} onChange={e => { const value = e.target.value.trim(); if (value <= today && isDate(value) && value >= '2000-01-01') onSelect(value); }} aria-describedby="date-hint" /></label>
    <p className="micro" id="date-hint">До {shortDay(today)} · отметки хранятся отдельно для каждого дня</p>
  </article>;
}
