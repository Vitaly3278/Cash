import { useEffect, useRef, useState } from 'react';
import { del, post, put } from '../api';
import { dayLabel, shortDay, weekdayLabel } from '../calendar';
import type { ApiFailure, Habit, Habits } from '../types';
import { Check, Plus } from './Icons';
import { Notice, Skeleton } from './Notice';

type Props = {
  selected: string; habits: Habits | null; loading: boolean; error: ApiFailure | null;
  onReload: () => void; notify: (value: string) => void;
  onUpdate: (value: Habits) => void; onHistory: (habitId: number, dates: string[]) => void;
};
export function HabitsTile({ selected, habits, loading, error, onReload, notify, onUpdate, onHistory }: Props) {
  const [name, setName] = useState('');
  const [formError, setFormError] = useState('');
  const [creating, setCreating] = useState(false);
  const [pending, setPending] = useState<number[]>([]);
  const [persisted, setPersisted] = useState<Habits | null>(null);
  const [rowError, setRowError] = useState<{ id: number; text: string } | null>(null);
  const [openHistory, setOpenHistory] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const saved = persisted?.selected_date === selected ? persisted : habits?.selected_date === selected ? habits : null;
  const lastSelected = useRef(selected);
  useEffect(() => {
    if (lastSelected.current !== selected) {
      lastSelected.current = selected;
      setPersisted(null);
      setOpenHistory(null);
    }
  }, [selected]);
  const items = saved?.items ?? [];

  useEffect(() => {
    if (habits?.selected_date === selected) setPersisted(habits);
  }, [habits, selected]);

  const toggle = async (item: Habit) => {
    if (pending.length || !saved) return;
    setPending(ids => [...ids, item.id]);
    setRowError(null);
    try {
      const result = item.done
        ? await del<{ history: string[] }>(`/api/habits/${item.id}/mark`, { selected_date: selected })
        : await put<{ history: string[] }>(`/api/habits/${item.id}/mark`, { selected_date: selected });
      onUpdate({ selected_date: selected, items: saved.items.map(it => it.id === item.id ? { ...it, done: !item.done } : it) });
      onHistory(item.id, result.history);
      if (openHistory === item.id) setOpenHistory(null);
      notify(item.done ? `«${item.name}»: отметка на ${shortDay(selected)} снята.` : `«${item.name}»: выполнено ${shortDay(selected)}. История сохранена.`);
    } catch (failure) {
      const detail = failure instanceof Error ? failure.message : 'Не удалось изменить отметку';
      setRowError({ id: item.id, text: `${detail} Повторите действие.` });
    } finally { setPending(ids => ids.filter(id => id !== item.id)); }
  };

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = name.trim().replace(/\s+/g, ' ');
    if (!clean) { setFormError('Введите, что хотите делать регулярно.'); inputRef.current?.focus(); return; }
    if (clean.length > 80) { setFormError('Название должно быть короче 81 символа.'); return; }
    if (saved?.items.some(x => x.name.toLocaleLowerCase() === clean.toLocaleLowerCase())) { setFormError('Такая привычка уже есть. Отметьте её в списке.'); return; }
    setCreating(true);
    setFormError('');
    try {
      const result = await post<Habits>('/api/habits', { name: clean, selected_date: selected });
      onUpdate(result);
      setName('');
      notify(`Привычка «${clean}» сохранена. Отметьте её, когда выполните.`);
    } catch (failure) { setFormError(`${failure instanceof Error ? failure.message : 'Не удалось создать привычку'} Повторите действие.`); }
    finally { setCreating(false); }
  };

  return <article className="card habits-card" aria-labelledby="habits-title">
    <header className="card-heading"><div><span className="eyebrow">02 · Ритм дня</span><h2 id="habits-title">Привычки <small>{saved ? `${saved.items.filter(x => x.done).length} / ${saved.items.length}` : ''}</small></h2></div><div className="stamp-icon" aria-hidden="true">✓</div></header>
    <p className="lead">{weekdayLabel(selected)}, {dayLabel(selected)} <span aria-hidden="true">—</span> маленькие шаги, которые остаются с вами.</p>
    {loading && !saved ? <Skeleton lines={3} /> : error && !saved ? <div className="inline-error"><Notice action={<button className="text-button" type="button" onClick={onReload}>Повторить</button>}>Не удалось загрузить привычки: {error.message}</Notice></div> : saved && !items.length ? <div className="empty-habits"><span className="empty-art" aria-hidden="true">✳</span><strong>С чего начнём?</strong><p>Добавьте первое дело — например, прогулку или чтение.<br />Отметьте его для выбранного дня.</p></div> : <>
      <ul className="habit-list">{items.map(item => <li key={item.id} className={item.done ? 'done' : ''}>
        <div className="habit-row"><button className="habit-check" type="button" aria-label={`${item.name}: ${item.done ? 'снять отметку' : 'отметить выполнение'} на ${dayLabel(selected)}`} aria-pressed={item.done} aria-busy={pending.includes(item.id)} disabled={loading || pending.includes(item.id) || Boolean(error)} onClick={() => toggle(item)}><span>{pending.includes(item.id) ? '···' : <Check />}</span></button><span className="habit-name">{item.name}</span><button type="button" className="history-button" aria-expanded={openHistory === item.id} onClick={() => { setOpenHistory(openHistory === item.id ? null : item.id); onHistory(item.id, []); }}>История</button></div>
        {openHistory === item.id && <p className="history-line">{(item as Habit & {history?: string[]}).history?.length ? (item as Habit & {history?: string[]}).history!.map(shortDay).join(' · ') : 'Пока нет отметок'}</p>}
        {rowError?.id === item.id && <p className="inline-error" role="alert">{rowError.text}</p>}
      </li>)}</ul>
    </>}
    <form className="habit-form" onSubmit={add} noValidate><label htmlFor="habit-name">Новая привычка</label><div className="habits-input-row"><input id="habit-name" ref={inputRef} type="text" maxLength={80} placeholder="Например, 10 минут чтения" value={name} onChange={e => { setName(e.target.value); setFormError(''); }} disabled={creating} aria-invalid={Boolean(formError)} aria-describedby={formError ? 'habit-form-error' : undefined} /><button type="submit" className="dark-button" disabled={creating} aria-label="Добавить привычку"><Plus /></button></div>{formError && <p id="habit-form-error" className="form-error" role="alert">{formError}</p>}</form>
  </article>;
}
