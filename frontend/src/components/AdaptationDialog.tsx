import { useEffect, useRef } from 'react';
import { dayLabel, timeLabel } from '../calendar';
import type { NewsView, Rating } from '../types';
import { Close } from './Icons';

type Props = { view: NewsView | null; selected: string; error: string | null; busy: boolean; onClose: () => void; onReset: () => void };
const ratingNames: Record<Rating, string> = { interesting: 'Интересно', boring: 'Не интересно' };
const keyNames: Record<string, string> = { welcome: 'Главное', society: 'Общество', world: 'Мир', economics: 'Экономика', culture: 'Культура', science: 'Наука и техника', sport: 'Спорт', travel: 'Путешествия' };
export function AdaptationDialog({ view, selected, error, busy, onClose, onReset }: Props) {
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const closeRef = useRef(onClose);
  const busyRef = useRef(busy);
  closeRef.current = onClose;
  busyRef.current = busy;
  useEffect(() => {
    const restore = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    close.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busyRef.current) closeRef.current();
      if (event.key === 'Tab' && dialog.current) {
        const nodes = [...dialog.current.querySelectorAll<HTMLElement>('button:not(:disabled),a[href]')];
        const first = nodes[0], last = nodes.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); restore?.focus(); };
  }, []);
  const params = view?.params;
  const weights = params?.weights;
  const events = (params?.history ?? []).filter(event => event.action === 'rating');
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div className="profile-dialog adaptation-dialog" ref={dialog} role="dialog" aria-modal="true" aria-labelledby="adaptation-title">
      <div className="dialog-top"><span className="eyebrow">Как устроена ваша подборка</span><button ref={close} type="button" className="icon-button" onClick={onClose} aria-label="Закрыть настройки подборки" disabled={busy}><Close /></button></div>
      <h2 id="adaptation-title">Чем точнее отклик — <em>тем ближе темы.</em></h2>
      {!params && <p className="dialog-lead">Подгружаем сохранённые параметры…</p>}
      {params && weights && <>
        <p className="dialog-lead">Ваши интересы и каждая оценка влияют на следующий расчёт. Факты публикаций не меняются. На дату {dayLabel(selected)} показана подборка из сохранённой ленты.</p>
        <div className="adaptation-status" role="status">{params.updated_at ? `Параметры обновлены в ${timeLabel(params.updated_at)} · изменений: ${params.revision}` : eventCount(events) > 0 ? 'Параметры сброшены, история оценок сохранена' : 'Исходные параметры подбора'}</div>
        {error && <div className="profile-error" role="alert" onClick={(e) => { e.stopPropagation(); }}>{error}</div>}
        <div className="weights-grid"><div><h3>Темы</h3>{Object.entries(keyNames).filter(([key]) => key !== 'welcome').map(([key, name]) => <div className="weight-row" key={key}><span>{name}</span><code>{signed(weights.topics[key as keyof typeof weights.topics] ?? 0)}</code></div>)}</div><div><h3>Рубрики</h3>{sortedCategories(weights.categories).map(([key, value]) => <div className="weight-row" key={key}><span>{key}</span><code>{signed(value)}</code></div>)}</div></div>
        <details className="formula-box"><summary>Как считается место в подборке</summary><p>Сначала свежесть — от 0 до 1,00 балла; вклад вдвое меньше через 12 часов. Оценка меняет вес на ±0,5, предел темы — ±4, а рубрики — ±2, сумма модулей весов — до 5 по каждой шкале. Вклад темы — от 1,5 × w/(10 + |w|) до 10: теме с явным интересом добавляется база 4, а рубрика оценивается отдельно. Итоговый персональный вклад — до ±15. В новой оценке меняются только тема и рубрика материала; явный интерес остаётся приоритетом.</p></details>
        <div className="dialog-section"><h3>Что изменило подбор</h3>{!events.length ? <p className="micro">Оценок пока нет. Отметьте публикацию «Интересно» или «Не интересно» — здесь появится вклад этой оценки.</p> : <div className="history-list">{events.slice(0, 10).map(event => <div key={event.id}><span className="history-time">{timeLabel(event.created_at)}</span><p><strong>{isRating(event.signals.rating) ? ratingNames[event.signals.rating] : 'Оценка'}{event.signals.previous ? ` · заменила «${ratingNames[event.signals.previous as Rating]}»` : ''}</strong><br />{event.signals.title || 'Новость'}</p></div>)}</div>}</div>
        <div className="dialog-actions"><span className="micro">Сброс не удаляет привычки, профиль и оценки в истории.</span><button type="button" className="outline-button" disabled={busy || !events.length && params.revision === 0 && !params.updated_at} onClick={onReset}>{busy ? 'Сбрасываем…' : 'Сбросить адаптацию'}</button></div>
      </>}
    </div>
  </div>;
}

function isRating(value: unknown): value is Rating { return value === 'interesting' || value === 'boring'; }
function eventCount(events: { id: number }[]): number { return events.length; }
function signed(value: number): string { return `${value > 0 ? '+' : ''}${value.toFixed(1).replace('.', ',')}`; }
function sortedCategories(categories: Record<string, number>): [string, number][] {
  return Object.entries(categories).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]) || a[0].localeCompare(b[0], 'ru'));
}
