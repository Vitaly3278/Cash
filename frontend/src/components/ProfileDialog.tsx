import { useEffect, useRef, useState } from 'react';
import { api, del, post, put, RequestError } from '../api';
import { dayLabel, shortDay } from '../calendar';
import { tropicalSunSign } from '../zodiac';
import type { ApiFailure, Profile, ProfileInput, Topic } from '../types';
import { Close } from './Icons';
import { Notice } from './Notice';

function birthHint(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
  const [, month, day] = date.split('-').map(Number);
  const valid = new Date(Date.UTC(Number(date.slice(0, 4)), month - 1, day));
  if (valid.getUTCMonth() !== month - 1 || valid.getUTCDate() !== day) return '';
  try { return tropicalSunSign(date) ?? (Number(date.slice(0, 4)) >= 1900 ? 'знак у границы не определён по дате' : 'знак не рассчитываем для этой даты'); }
  catch { return 'знак пока не рассчитан'; }
}

type Props = { profile: Profile; today: string; selected: string; onClose: () => void; notify: (value: string) => void; onSaved: (profile: Profile) => Promise<void> };

export function ProfileDialog({ profile, today, selected, onClose, notify, onSaved }: Props) {
  const [birthDate, setBirthDate] = useState(profile.birth_date ?? '');
  const [interests, setInterests] = useState<Topic[]>(profile.interests);
  const [saving, setSaving] = useState(false);
  const [pendingInterest, setPendingInterest] = useState<Topic | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [saveError, setSaveError] = useState<ApiFailure | null>(null);
  const [dirty, setDirty] = useState(false);
  const [savedDate, setSavedDate] = useState(profile.birth_date ?? '');
  const closeButton = useRef<HTMLButtonElement>(null);
  const form = useRef<HTMLFormElement>(null);

  const closeRef = useRef(onClose);
  const savingRef = useRef(saving);
  closeRef.current = onClose;
  savingRef.current = saving;
  useEffect(() => {
    // Фокус и обработчик Esc привязаны к монтированию, а не к смене сохранения.
    const restore = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButton.current?.focus();
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !savingRef.current) closeRef.current(); };
    window.addEventListener('keydown', escape);
    return () => { window.removeEventListener('keydown', escape); restore?.focus(); };
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = birthDate.trim();
    if (cleaned && !/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) { setSaveError({ message: 'Введите дату в формате ГГГГ-ММ-ДД, например 1990-05-17.', kind: 'validation' }); return; }
    const candidate = cleaned || null;
    const y = candidate ? Number(candidate.slice(0, 4)) : null;
    const m = candidate ? Number(candidate.slice(5, 7)) : null;
    const d = candidate ? Number(candidate.slice(8, 10)) : null;
    const check = candidate ? new Date(Date.UTC(y!, m! - 1, d!)) : null;
    if (candidate && (!check || check.getUTCFullYear() !== y || check.getUTCMonth() + 1 !== m || check.getUTCDate() !== d)) {
      setSaveError({ message: 'Такой календарной даты нет. Проверьте месяц и число.', kind: 'validation' }); return;
    }
    if (candidate && candidate > today) { setSaveError({ message: `Дата рождения не может быть позже ${shortDay(today)}.`, kind: 'validation' }); return; }
    if (candidate && Number(candidate.slice(0, 4)) < 1900) { setSaveError({ message: 'Дата рождения должна быть не раньше 1900 года.', kind: 'validation' }); return; }
    setSaving(true); setSaveError(null);
    try {
      await onSaved(await put<Profile>(`/api/profile?date=${selected}`, { birth_date: candidate, interests }));
      setDirty(false);
      setSavedDate(candidate ?? '');
      setBirthDate(candidate ?? '');
      onClose();
      notify(candidate ? 'Дата рождения сохранена. Подбор и возраст обновлены.' : 'Дата рождения не указана. Изменения сохранены.');
    } catch (failure) { setSaveError(failure instanceof Error ? failure : { message: 'Не удалось сохранить профиль' }); }
    finally { setSaving(false); }
  };

  const toggle = async (key: Topic) => {
    if (pendingInterest || dirty) return;
    const include = !interests.includes(key);
    const previous = [...interests], next = include ? [...previous, key] : previous.filter(x => x !== key);
    setPendingInterest(key); setError(null); setInterests(next);
    try {
      const fresh = include
        ? await post<Profile>(`/api/interests?date=${selected}`, { name: key })
        : await del<Profile>(`/api/interests/${key}?date=${selected}`);
      await onSaved(fresh);
      const name = profile.available_interests.find(x => x.key === key)?.name ?? key;
      notify(include ? `Добавлен интерес «${name}». Новости пересчитаны.` : `Интерес «${name}» убран. Новости пересчитаны.`);
    } catch (failure) {
      if (failure instanceof RequestError && failure.kind === 'network') {
        // Подтверждение сохранения не получено: не утверждаем, что настройка отменена.
        setError({ message: `Не получили подтверждения сохранения: ${failure.message} Переоткройте профиль перед повтором.` });
      } else {
        setInterests(previous);
        setError({ message: `Изменение интереса не сохранено. ${failure instanceof Error ? failure.message : 'Повторите действие.'}` });
      }
    } finally { setPendingInterest(null); }
  };

  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !saving) onClose(); }}>
    <div role="dialog" aria-modal="true" aria-labelledby="profile-title" className="profile-dialog">
      <div className="dialog-top"><span className="eyebrow">Личный профиль</span><button type="button" className="icon-button" aria-label="Закрыть профиль" ref={closeButton} disabled={saving} onClick={onClose}><Close /></button></div>
      <h2 id="profile-title">Немного о вас — <em>и о подборке.</em></h2>
      <p className="dialog-lead">Дата нужна для возраста и знака зодиака. Новости настраиваются интересами и вашими оценками. Эти данные хранятся только на вашем сервере.</p>
      <form onSubmit={submit} noValidate ref={form}>
        <label htmlFor="birth-date">Дата рождения <span className="optional">необязательно</span></label>
        <div className="profile-date-row"><input id="birth-date" type="text" inputMode="numeric" maxLength={10} placeholder="1990-05-17" aria-invalid={saveError?.kind === 'validation'} aria-describedby="birth-hint" value={birthDate} onChange={e => { setBirthDate(e.target.value); setDirty(true); setSaveError(null); }} disabled={saving} />{birthDate && <button type="button" className="text-button" disabled={saving || dirty} onClick={() => { setBirthDate(''); setDirty(true); setSaveError(null); }} aria-label="Очистить дату рождения">Очистить</button>}</div>
        <span id="birth-hint" className="micro">ГГГГ-ММ-ДД · на {shortDay(selected)} {profile.age !== null ? `${profile.age} ${profile.age === 0 ? 'лет' : 'полных лет'}` : profile.age_note ? 'возраст ещё не рассчитан — день рождения позже' : 'возраст пока не рассчитан'}{savedDate && birthDate === savedDate && birthHint(birthDate) ? ` · ${birthHint(birthDate)}` : ''}</span>
        {saveError && <div className="profile-error"><Notice action={<button type="button" className="text-button" onClick={() => form.current?.requestSubmit()}>Повторить</button>}>{saveError.message}</Notice></div>}
        <div className="dialog-section"><div className="interests-heading"><h3>Ваши интересы</h3><span>{interests.length} из 7</span></div><p className="micro">Снимите или добавьте тему, чтобы сразу изменить порядок новостей.</p>{pendingInterest && <p className="status-line" role="status">Сохраняем данные…</p>}{error && <Notice>{error.message}</Notice>}<div className="interest-chips">{profile.available_interests.filter(x => x.key !== 'welcome').map(option => <button type="button" className={`interest-chip ${interests.includes(option.key) ? 'active' : ''}`} key={option.key} aria-pressed={interests.includes(option.key)} disabled={Boolean(pendingInterest) || dirty || saving} onClick={() => toggle(option.key)}><span className="check-box" aria-hidden="true">{interests.includes(option.key) && '✓'}</span>{option.name}</button>)}</div>{dirty && <p className="micro interest-draft">Сохраните дату, чтобы изменить интересы.</p>}</div>
        <div className="dialog-actions"><button type="button" className="plain-button" disabled={saving} onClick={onClose}>Закрыть</button><button className="submit-button" type="submit" disabled={saving}>{saving ? 'Сохраняем…' : 'Сохранить профиль'}</button></div>
      </form>
    </div>
  </div>;
}
