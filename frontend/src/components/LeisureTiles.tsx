import { useEffect, useRef, useState } from 'react';
import { api, post, RequestError } from '../api';
import { dayLabel } from '../calendar';
import type { DiceReading, LeisureReading, TarotCard } from '../types';
import { Refresh } from './Icons';
import { Notice, Skeleton } from './Notice';

type Shared = { selected: string; reading: LeisureReading | null; loading: boolean; error: string | null; onReload: () => void; onResult: (result: LeisureReading) => void };
type Action = 'tarot' | 'dice';
type ActionResult = { kind: Action; result: DiceReading | LeisureReading['tarot'] };
const dieFaces: Record<number, string> = { 1: '⚀', 2: '⚁', 3: '⚂', 4: '⚃', 5: '⚄', 6: '⚅' };
const dieFace = (value: number) => dieFaces[value] ?? '';
const latestDie = (reading?: DiceReading) => reading?.last ?? reading?.value ?? null;

export function LeisureTiles({ selected, reading, loading, error, onReload, onResult }: Shared) {
  const [pending, setPending] = useState<'tarot' | 'dice' | 'tarot-reset' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [retry, setRetry] = useState<(() => void) | null>(null);
  const [completed, setCompleted] = useState<ActionResult | null>(null);
  const records = useRef<Record<string, string>>({});
  const mounted = useRef(true);
  const actionLock = useRef(false);
  const ready = reading?.selected_date === selected ? reading : null;
  const current = useRef({ selected, reading, pending, ready });
  current.current = { selected, reading, pending, ready };
  const freshReading = () => current.current.reading ?? ready!;
  useEffect(() => () => { mounted.current = false; }, []);
  useEffect(() => { setCompleted(null); setActionError(null); setRetry(null); }, [selected]);

  const execute = async (kind: Action, isRetry = false) => {
    if (actionLock.current) return;
    actionLock.current = true;
    const date = selected;
    const path = `/api/leisure/${kind}?date=${date}`;
    if (isRetry && !records.current[path]) return;
    records.current[path] ??= crypto.randomUUID();
    const key = path + ':' + records.current[path];
    setPending(kind); setActionError(null); setRetry(null);
    if (!isRetry) setCompleted(null);
    try {
      const result = await post<DiceReading | LeisureReading['tarot']>(path, {}, undefined, { 'X-Navigator-Request': key });
      if (result.selected_date === date) {
        // Ключ остаётся тем же до явного нового действия. Новая логическая попытка
        // генерирует его в самом начале, а идемпотентный ответ никогда не делает
        // лишний шаг и не смешивается с повторной доставкой прежнего запроса.
        setCompleted({ kind, result });
        onResult({ ...freshReading(), [kind]: result });
        delete records.current[path];
        if (result.effect === 'dice' && !result.drawn && result.remaining > 0) { setActionError(result.message ?? 'Бросок не выполнен.'); }
      }
    } catch (problem) {
      if (!(problem instanceof RequestError) || problem.status !== 0 && problem.status < 500) delete records.current[path];
      if (mounted.current && current.current.selected === date) {
        setActionError(`${problem instanceof Error ? problem.message : 'Не удалось выполнить действие.'} Повтор проверит, состоялся ли ход.`);
        setRetry(() => () => { void retryAction(kind, date); });
      }
    } finally { actionLock.current = false; if (mounted.current) setPending(null); }
  };

  const retryAction = async (kind: Action, date: string) => {
    if (actionLock.current) return;
    actionLock.current = true;
    setPending(kind); setRetry(null); setActionError(null);
    try {
      const fresh = await api<LeisureReading>(`/api/leisure/reading?date=${date}`);
      if (!mounted.current || current.current.selected !== date) { actionLock.current = false; return; }
      actionLock.current = false;
      setPending(null); onResult(fresh);
      await execute(kind, true);
    } catch (problem) {
      actionLock.current = false;
      if (mounted.current) {
        setPending(null);
        setActionError(`${problem instanceof Error ? problem.message : 'Связь всё ещё недоступна.'} Ничего не потеряно — можно проверить состояние ещё раз.`);
        setRetry(() => () => { void retryAction(kind, date); });
      }
    }
  };

  const resetTarot = async () => {
    if (actionLock.current) return;
    actionLock.current = true;
    setPending('tarot-reset'); setActionError(null); setRetry(null);
    try {
      const result = await post<LeisureReading['tarot']>(`/api/leisure/tarot/reset?date=${selected}`, {});
      if (result.selected_date === selected) {
        setCompleted(null);
        delete records.current[`/api/leisure/tarot?date=${selected}`];
        onResult({ ...freshReading(), tarot: { ...result, drawn: false } });
      }
    } catch (problem) {
      actionLock.current = false;
      setActionError(`${problem instanceof Error ? problem.message : 'Не удалось начать колоду заново.'} Повторите действие.`);
      setRetry(() => () => { void resetTarot(); });
    } finally { actionLock.current = false; setPending(null); }
  };

  const dice: DiceReading | undefined = ready?.dice ?? (completed?.kind === 'dice' ? (completed.result as DiceReading) : undefined);
  const die = latestDie(dice);
  const tarot = ready?.tarot ?? (completed?.kind === 'tarot' ? (completed.result as LeisureReading['tarot']) : undefined);
  return <>
    <section className="leisure-row" id="ritual" aria-label="Развлечения для выбранного дня">
      <header className="leisure-heading"><div><span className="eyebrow">04 · Для настроения</span><h2>Немного <em>вне расписания.</em></h2></div><p className="micro">Остаток дня. Больше простора для себя.</p></header>
      {error && !ready && <div className="leisure-error"><Notice action={<button type="button" className="text-button" onClick={onReload}>Повторить</button>}>{error}</Notice></div>}
      {actionError && <div className="leisure-error" role="alert"><Notice action={retry ? <button type="button" className="text-button" onClick={retry}><Refresh />Повторить</button> : undefined}>{actionError}</Notice></div>}
      <div className="leisure-grid">
        <article className="card horoscope-card" aria-labelledby="horoscope-title">
          <span className="horoscope-decoration" aria-hidden="true">✳</span><div className="small-card-top"><span className="eyebrow">Установка дня</span><span className="leisure-badge">развлечение</span></div>
          {!ready && loading ? <Skeleton lines={4} /> : ready && <><p className="horoscope-kicker">{ready.prediction.kicker}</p><h3 id="horoscope-title">{ready.prediction.title}</h3><p className="horoscope-copy">{ready.prediction.text}</p><p className="horoscope-note">{ready.prediction.zodiac_text}</p></>}
          <div className="card-caption">Для {dayLabel(selected)} · не совет и не прогноз</div>
        </article>
        <article className="card leisure-card dice-card" aria-labelledby="dice-title">
          <div className="small-card-top"><span className="eyebrow">Кубик</span><span className="leisure-badge">6 граней</span></div>
          <h3 id="dice-title">Какой сегодня номер?</h3>
          <div className="die-stage" aria-live="polite">{pending === 'dice' || pending ? <span className="spinner" aria-label="Сохраняем результат…" /> : die !== null ? <span className="die-value" key={`${selected}-${die}-${dice?.remaining}`} aria-label={`Результат броска: ${die}`}>{dieFace(die)}</span> : ready && !completed ? <span className="die-placeholder" aria-hidden="true">?</span> : loading ? <Skeleton lines={1} /> : '—'}</div>
          <p className="leisure-copy" role="status">{dice ? dice.remaining > 0 ? die !== null ? `Выпало ${die}. Осталось бросков: ${dice.remaining}.` : `Одно небольшое действие — и на грани выпадет 1–6. Доступно бросков: ${dice.remaining}.` : 'Лимит на выбранный день исчерпан. Вернитесь завтра или откройте другой день.' : loading ? 'Загружаем результаты этого дня…' : 'Результат появится после вашего нажатия.'}</p>
          <button type="button" className="outline-button dice-button" disabled={!ready || loading || Boolean(pending) || (dice?.remaining ?? 0) < 1} onClick={() => void execute('dice')}><span className={pending === 'dice' ? 'spin' : ''}><Refresh /></span>{pending === 'dice' ? 'Бросаем…' : dice?.remaining === 0 ? 'На сегодня всё' : die !== null ? 'Бросить ещё раз' : 'Бросить кубик'}</button>
          <p className="leisure-rule">До 2 бросков на календарный день. Новый бросок даёт 1–6; после лимита — другой день.</p>
        </article>
        <article className="card leisure-card tarot-card" aria-labelledby="tarot-title">
          <div className="small-card-top"><span className="eyebrow">Таро</span><span className="leisure-badge">развлечение</span></div>
          <h3 id="tarot-title">Три карты для размышления</h3>
          <p className="leisure-copy">Отправная точка · опора · взгляд вперёд. Карты — повод подумать, не предсказание.</p>
          {tarot && <p className="tarot-counter" role="status">В колоде осталось карт: {tarot.remaining} из 22</p>}
          {tarot && <div className="tarot-deck" aria-busy={pending === 'tarot'}>{tarot.cards.slice(0, 3).map((card: TarotCard) => <div className="tarot-spread" key={card.ordinal}><h4 className="tarot-position">{card.ordinal}. {card.position_label}</h4><div className={`tarot-card-lined ${card.reversed ? 'reversed' : ''}`}><div className="card-label"><span>№ {String(card.number).padStart(2, '0')}{card.number === 0 && ' · нулевой'}</span><span>{card.reversed ? 'перевёрнута' : 'прямо'}</span></div><span className="card-sun" aria-hidden="true">{card.number === 0 ? '✦' : ['☉', '☽', '✸'][card.number % 3]}</span><h4>{card.title}</h4><p className="card-theme">{card.theme}</p><p className="card-meaning">{card.text}</p></div></div>)}{Array.from({ length: Math.max(0, 3 - tarot.cards.length) }, (_, i) => <div className="tarot-spread" key={`next-${i}`}><h4 className="tarot-position">{tarot.cards.length + i + 1}. {['Отправная точка', 'Опора', 'Взгляд вперёд'][tarot.cards.length + i]}</h4><div className="tarot-back"><span>✳</span><small>{i === 0 ? 'Потенциал' : i === 1 ? 'Ресурс' : 'Взгляд вперёд'}</small></div></div>)}</div>}
          {tarot && tarot.cards.slice(3).length > 0 && <p className="leisure-copy earlier-cards">Выпавшие ранее: {tarot.cards.slice(3).map((card: TarotCard) => card.title).join(' · ')}</p>}
          {tarot && <div className="tarot-actions"><button type="button" className="outline-button" disabled={loading || Boolean(pending) || tarot.exhausted} onClick={() => void execute('tarot')}><span className={pending === 'tarot' ? 'spin' : ''}><Refresh /></span>{pending === 'tarot' ? 'Раскладываем…' : tarot.exhausted ? 'Все 22 карты открыты' : tarot.completed ? 'Достать следующую карту' : tarot.cards.length ? 'Достать следующую' : 'Достать карту'}</button>{tarot.cards.length > 0 && <button type="button" className="text-button" disabled={loading || Boolean(pending) || pending === 'tarot-reset'} onClick={() => void resetTarot()}>{pending === 'tarot-reset' ? 'Перемешиваем…' : 'Начать колоду заново'}</button>}</div>}
          <p className="leisure-rule">Без повторов до 22 карт. Первые три образуют расклад; карты сохраняются на день. Лимит можно сбросить отдельно, он не связан с адаптацией новостей.</p>
        </article>
      </div>
    </section>
    <section className="day-literacy" aria-label="О развлекательных карточках"><span className="spark" aria-hidden="true">✳</span><p><strong>Немного игры не помешает.</strong> Гороскоп и Таро — для вдохновения, не для решений о здоровье, деньгах или других людях. Кубик равновероятен. Результаты не влияют на новости.</p></section>
  </>;
}
