import { useCallback, useEffect, useRef, useState } from 'react';
import { api, post } from './api';
import { dayLabel, isoToday, shiftDaySafe, shortDay, timeLabel, weekdayLabel } from './calendar';
import { AdaptationDialog } from './components/AdaptationDialog';
import { Arrow, Settings } from './components/Icons';
import { CalendarTile } from './components/CalendarTile';
import { HabitsTile } from './components/HabitsTile';
import { NewsTile } from './components/NewsTile';
import { LeisureTiles } from './components/LeisureTiles';
import { Notice } from './components/Notice';
import { ProfileDialog } from './components/ProfileDialog';
import type { Article, FeedInfo, Habits, LeisureReading, NewsView, Profile, Rating } from './types';
import { tropicalSunSign } from './zodiac';

export function App() {
  const [selected, setSelected] = useState(isoToday);
  const [today, setToday] = useState(isoToday);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [habits, setHabits] = useState<Habits | null>(null);
  const [habitsLoading, setHabitsLoading] = useState(true);
  const [habitsError, setHabitsError] = useState<string | null>(null);
  const [newsView, setNewsView] = useState<NewsView | null>(null);
  const [newsLoading, setNewsLoading] = useState(true);
  const [newsError, setNewsError] = useState<string | null>(null);
  const [leisure, setLeisure] = useState<LeisureReading | null>(null);
  const [leisureLoading, setLeisureLoading] = useState(true);
  const [leisureError, setLeisureError] = useState<string | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [modal, setModal] = useState<'profile' | 'adaptation' | null>(null);
  const [toast, setToast] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [adapting, setAdapting] = useState(false);
  const [adaptError, setAdaptError] = useState<string | null>(null);
  const [activeArticle, setActiveArticle] = useState<string | null>(null);
  const [selecting, setSelecting] = useState<number | null>(null);
  const toastTimer = useRef<number | null>(null);
  const dayRequests = useRef(new Map<string, AbortController>());
  const profileRequest = useRef(0);
  const viewGeneration = useRef(0);
  const ratingPending = useRef(false);
  const currentDay = useRef(selected);
  const loadedHabitsDate = useRef<string | null>(null);
  const loadedNewsDate = useRef<string | null>(null);
  currentDay.current = selected;

  const activeDay = useRef<string | null>(null);
  const notify = useCallback((text: string) => {
    setToast(text);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 7500);
  }, []);
  useEffect(() => () => { if (toastTimer.current) window.clearTimeout(toastTimer.current); dayRequests.current.forEach(c => c.abort()); }, []);
  const loadNews = useCallback(async (date: string, quiet = false): Promise<NewsView | null> => {
    if (!quiet) { setNewsLoading(true); setNewsError(null); }
    try {
      const view = await api<NewsView>(`/api/adaptation?date=${date}`);
      if (currentDay.current !== date) return null;
      setNewsView(view);
      if (!view.news.feeds.checking) setRefreshing(false);
      if (!view.params.updated_at) setAdapting(false);
      loadedNewsDate.current = date;
      return view;
    } catch (error) {
      if (currentDay.current === date) setNewsError(error instanceof Error ? error.message : 'Не удалось загрузить новости');
      return null;
    } finally { if (currentDay.current === date) setNewsLoading(false); }
  }, []);

  const loadDay = async (date: string) => {
    if (!profile || date === selected || date > today || activeDay.current === date) return;
    activeDay.current = date;
    currentDay.current = date;
    setSelecting(viewGeneration.current + 1);
    setSelected(date); currentDay.current = date; setActiveArticle(null);
    dayRequests.current.forEach(c => c.abort());
    const controller = new AbortController();
    dayRequests.current.set(date, controller);
    setHabitsLoading(true); setHabitsError(null); setNewsLoading(true); setNewsError(null);
    setLeisure(null); setLeisureLoading(true); setLeisureError(null);
    const generation = ++viewGeneration.current;
    const ticket = ++profileRequest.current;
    const [habitResult, newsResult, profileResult, leisureResult] = await Promise.allSettled([
      api<Habits>(`/api/habits?date=${date}`, {}, controller.signal),
      api<NewsView>(`/api/adaptation?date=${date}`, {}, controller.signal),
      api<Profile>(`/api/profile?date=${date}`, {}, controller.signal),
      api<LeisureReading>(`/api/leisure/reading?date=${date}`, {}, controller.signal),
    ]);
    if (generation !== viewGeneration.current) return;
    if (leisureResult.status === 'fulfilled') setLeisure(leisureResult.value);
    else if (!controller.signal.aborted) setLeisureError(leisureResult.reason instanceof Error ? leisureResult.reason.message : 'Не удалось получить развлечения дня');
    setLeisureLoading(false);
    if (habitResult.status === 'fulfilled') { setHabits(habitResult.value); loadedHabitsDate.current = date; }
    else if (!controller.signal.aborted) setHabitsError(habitResult.reason instanceof Error ? habitResult.reason.message : 'Не удалось загрузить привычки');
    if (newsResult.status === 'fulfilled') { setNewsView(newsResult.value); loadedNewsDate.current = date; setAdapting(false); setAdaptError(null); }
    else if (!controller.signal.aborted) setNewsError(newsResult.reason instanceof Error ? newsResult.reason.message : 'Не удалось загрузить новости');
    if (profileResult.status === 'fulfilled' && ticket === profileRequest.current) setProfile(profileResult.value);
    setHabitsLoading(false); setNewsLoading(false); setSelecting(null);
  };



  // Стартовая загрузка запускает обновление лент только при пустом хранилище,
  // при наличии снимков сразу показывает их и отдельно проверяет свежесть.
  useEffect(() => {
    const controller = new AbortController();
    // AbortController не должен отменять уже запущенный сервером фоновый refresh.
    // Запросы загрузки управляют только ожиданием ответа этого браузера.
    const generation = ++profileRequest.current;
    (async () => {
      try {
        const [me, health, _feedStatus] = await Promise.all([
          api<Profile>('/api/profile', {}, controller.signal),
          api<{ today: string }>('/api/health', {}, controller.signal),
          api<FeedInfo>('/api/news/status', {}, controller.signal),
        ]);
        // В StrictMode cleanup помечает effect отменённым. Completed-ответ
        // только этого потока нужно отбросить; остальные загрузки диапазона
        // должны получить snapshot дня, особенно при смене UTC даты.
        if (controller.signal.aborted) return;
        // Серверный день может отличаться от локального. Сразу ставим дату
        // API в календарь; иначе он формирует диапазон до другого дня.
        // Семантика выбора дня и расчёт гороскопа здесь не меняются.
        setSelected(health.today); currentDay.current = health.today;
        setProfile(me); setToday(health.today); setProfileError(null);
        activeDay.current = health.today;
        const loadView = () => api<NewsView>(`/api/adaptation?date=${health.today}`, {}, controller.signal).then(value => {
          if (!controller.signal.aborted) { setNewsView(value); loadedNewsDate.current = health.today; }
        });
        // При активной проверке только наблюдаем за ней. Не запускаем второй
        // запрос по той же причине и не ожидаем его внутри строгого повторного mount.
        // Проверка питает экран: загрузку должен запускать видимый поток.
        // Не прерываем запрос при смене режима. На сервере от идемпотентности
        // POST защищает очередь: новая проверка не возьмёт уже занятый ресурс.
        setNewsLoading(true);
        try {
          await post('/api/news/refresh', {}, undefined, { 'X-Navigator-Refresh': 'manual' });
          setRefreshing(true);
        } catch { setRefreshing(false); }
        const [habitResult, dayProfile, _loadedNews, leisureResult] = await Promise.allSettled([
          api<Habits>(`/api/habits?date=${health.today}`, {}, controller.signal),
          api<Profile>(`/api/profile?date=${health.today}`, {}, controller.signal),
          loadView(),
          api<LeisureReading>(`/api/leisure/reading?date=${health.today}`, {}, controller.signal),
        ]);
        if (controller.signal.aborted) return;
        setNewsLoading(false);
        if (habitResult.status === 'fulfilled') { setHabits(habitResult.value); loadedHabitsDate.current = health.today; }
        else setHabitsError(habitResult.reason instanceof Error ? habitResult.reason.message : 'Не удалось загрузить привычки');
        if (dayProfile.status === 'fulfilled') setProfile(dayProfile.value);
        setLeisureLoading(false);
        if (leisureResult.status === 'fulfilled') { setLeisure(leisureResult.value); setLeisureError(null); }
        else setLeisureError(leisureResult.reason instanceof Error ? leisureResult.reason.message : 'Не удалось загрузить развлечения дня');
        setHabitsLoading(false);
      } catch (error) {
        if (!controller.signal.aborted) setProfileError(error instanceof Error ? error.message : 'Не удалось подключиться к приложению');
        setNewsLoading(false); setHabitsLoading(false); setLeisureLoading(false);
      } finally { if (!controller.signal.aborted) setProfileLoading(false); }
    })();
    // Как и у HTTP-запросов, смена режима не должна отменять сам запуск
    // фоновой проверки. Только её результат игнорируется устаревшим экраном.
    return () => { if (profileRequest.current === generation) profileRequest.current += 1; };
  }, [loadNews]);

  // Опрос статуса осуществляется только пока есть активное обновление. После
  // его окончания повторный запрос не нужен; при ошибке остаётся ручной повтор.
  useEffect(() => {
    if (!refreshing) return;
    let active = true;
    const timer = window.setInterval(async () => {
      try {
        const feedStatus = await api<FeedInfo>('/api/news/status');
        if (!active) return;
        if (!feedStatus.checking) {
          window.clearInterval(timer); setRefreshing(false);
          const view = await loadNews(currentDay.current, true);
          if (view) {
            if (!view.news.total) notify('Новости пока не получены. Проверьте сообщения о загрузке лент и повторите.');
            else if (view.news.feeds.problems) notify(`${view.news.feeds.problems === 1 ? 'Не удалось обновить одну ленту' : `Не удалось обновить лент: ${view.news.feeds.problems}`}. Проверьте сообщения над подборкой.`);
            else notify(view.news.total ? `Ленты обновлены. В подборке ${view.news.total} материалов.` : 'Ленты проверены, но новых публикаций нет.');
          }
        }
      } catch { if (active) { setRefreshing(false); setNewsView(prev => prev ? { ...prev, news: { ...prev.news, feeds: { ...prev.news.feeds, checking: false } } } : prev); notify('Статус лент не получен. Сохранённые новости доступны; обновление можно повторить.'); } }
    }, 800);
    return () => { active = false; window.clearInterval(timer); };
  }, [refreshing, loadNews, notify]);

  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true); setNewsError(null);
    setNewsView(prev => prev ? { ...prev, news: { ...prev.news, feeds: { ...prev.news.feeds, checking: true, feeds: prev.news.feeds.feeds.map(f => ({ ...f, state: 'checking' })) } } } : prev);
    try { await post('/api/news/refresh', {}, undefined, { 'X-Navigator-Refresh': 'manual' }); }
    catch (e) { setRefreshing(false); setNewsError(e instanceof Error ? e.message : 'Не удалось запустить обновление'); await loadNews(currentDay.current, true); }
  };

  const rate = async (article: Article, rating: Rating) => {
    if (rating === article.rating || ratingPending.current) return;
    ratingPending.current = true; setAdaptError(null);
    const date = selected;
    const old = article.rating;
    const previous = newsView;
    setNewsView(view => view ? { ...view, news: { ...view.news, items: view.news.items.map(a => a.url === article.url ? { ...a, rating } : a) } } : null);
    setAdapting(true);
    try {
      const next = await post<NewsView>(`/api/news/${encodeURIComponent(article.url)}/rating?date=${date}`, { rating });
      if (currentDay.current === date) {
        setNewsView(next);
        notify(rating === 'interesting' ? 'Интерес учтён. Параметры и порядок будущих подборок обновлены.' : 'Отметка «Не интересно» учтена. Похожие темы будут опускаться ниже.');
      }
    } catch (error) {
      setNewsView(prev => prev ? { ...prev, news: { ...prev.news, items: prev.news.items.map(a => a.url === article.url ? { ...a, rating: old } : a) } } : null);
      // При обрыве связи сервер мог сохранить оценку. Перечитаем подтверждённое состояние;
      // не откатываем UI вслепую. Если узла нет, остаётся локальное действие.
      void loadNews(date, true);
      setAdaptError(`${error instanceof Error ? error.message : 'Оценка не сохранена.'} ${previous ? 'Порядок оставлен прежним.' : ''}`);
    } finally { ratingPending.current = false; setAdapting(false); void loadNews(date, true); }
  };

  const acceptRevision = async (article: Article) => {
    if (adapting) return;
    setAdapting(true); setAdaptError(null);
    try {
      const next = await post<NewsView>(`/api/news/${encodeURIComponent(article.url)}/accept-revision?date=${selected}`, {});
      if (currentDay.current === selected) { setNewsView(next); notify('Новая версия публикации применена. Ваши оценки сохранены.'); }
    } catch (failure) { setAdaptError(`${failure instanceof Error ? failure.message : 'Не удалось применить обновление'} Старая версия не изменена.`); }
    finally { setAdapting(false); }
  };

  const resetAdaptation = async () => {
    if (adapting) return;
    setAdapting(true); setAdaptError(null);
    try {
      const result = await post<NewsView>(`/api/adaptation/reset?date=${selected}`, {});
      setNewsView(result);
      notify('Адаптация сброшена. Подбор использует только интересы из профиля; история сохранена.');
    } catch (error) { setAdaptError(error instanceof Error ? error.message : 'Не удалось сбросить адаптацию.'); }
    finally { setAdapting(false); }
  };

  // Пересчёт на новых данных сохраняет старый профиль в состоянии до успешного ответа,
  // чтобы ошибка выбора даты не подменила будущую загрузку «пустым» профилем.
  const savedProfile = async (value: Profile) => {
    // После профиля подгружаем только новости и их проекцию; состояние открытого
    // диалога не должно зависеть от гонки с более ранним ответом GET /api/profile.
    if (loadedNewsDate.current === value.selected_date) await loadNews(value.selected_date, true);
    void retryLeisure();
  };

  const confirmProfile = async (value: Profile) => {
    setProfile(value);
    setNewsView(null);
    setNewsLoading(true);
    // Выбираем свежий профиль с сервера, при сбое — возможность повторить подбор без потери профиля.
    await loadNews(selected, true);
  };

  // Личностный вопрос для развлечения — не основание менять подбор новостей.
  // Таро, установка и кубик хранятся отдельно на сервере, таймер не запущен.
  // Развлечения загружаются только для выбранного дня и не меняют адаптацию новостей.
  const shownProfile = profile;
  const showingProfile = profile;
  let zodiac: string | null = null;
  let zodiacError = false;
  if (shownProfile?.birth_date) {
    try { zodiac = tropicalSunSign(shownProfile.birth_date); }
    catch { zodiacError = true; }
  }
  const previousSelected = shiftDaySafe(selected, -1);
  const nextSelected = shiftDaySafe(selected, 1, today);
  const adaptCount = newsView?.params.history.filter(e => e.action === 'rating').length ?? 0;
  const retryLeisure = useCallback(async () => {
    const date = currentDay.current;
    setLeisureLoading(true); setLeisureError(null);
    try { const result = await api<LeisureReading>(`/api/leisure/reading?date=${date}`); if (currentDay.current === date) setLeisure(result); }
    catch (error) { if (currentDay.current === date) setLeisureError(error instanceof Error ? error.message : 'Не удалось загрузить развлечения дня'); }
    finally { if (currentDay.current === date) setLeisureLoading(false); }
  }, []);

  const retryDay = useCallback(async () => {
    const date = currentDay.current;
    setHabitsLoading(true); setHabitsError(null);
    try { const result = await api<Habits>(`/api/habits?date=${date}`); if (currentDay.current === date) { setHabits(result); loadedHabitsDate.current = date; } }
    catch (e) { if (currentDay.current === date) setHabitsError(e instanceof Error ? e.message : 'Не удалось получить привычки'); }
    finally { if (currentDay.current === date) setHabitsLoading(false); }
  }, []);

  return <div className="app-shell">
    <header className="topbar"><div className="topbar-inner">
      <a href="#top" className="brand" aria-label="Навигатор дня — начало"><span className="brand-mark"><Arrow /></span><span>Навигатор дня</span></a>
      <nav className="top-links" aria-label="Разделы страницы"><a href="#day">Мой день</a><a href="#habits">Привычки</a><a href="#news">Новости</a><a href="#ritual">Для себя</a></nav>
      <button type="button" className="profile-button" onClick={() => setModal('profile')} disabled={!showingProfile && profileLoading}><span className="avatar" aria-hidden="true">{shownProfile?.birth_date ? 'М' : '＋'}</span><span className="profile-short">{shownProfile?.birth_date ? 'Профиль' : 'Настроить себя'}</span><Settings /></button>
    </div></header>
    <main className="page" id="top">
      <section className="hero"><div><div className="hero-kicker"><span className="short-rule" />ВЫПУСК НА {shortDay(selected).toUpperCase()}</div><h1>Ваш день. <em>В вашем ритме.</em></h1><p>Привычки, планы и любимые темы — на одной странице.</p></div><div className="hero-right"><div className="profile-summary"><span className="avatar avatar-big" aria-hidden="true">{shownProfile?.birth_date ? 'М' : '＋'}</span><div><button type="button" className="profile-name" disabled={!profile} onClick={() => setModal('profile')}>{shownProfile?.birth_date ? `${shownProfile.age ?? '—'} ${shownProfile.age === 0 ? 'лет' : 'полных лет'}` : 'Ваш профиль'} {!shownProfile?.birth_date && <span aria-hidden="true">↗</span>}</button><span className="profile-zodiac">{zodiac ? `Знак зодиака · ${zodiac}` : zodiacError ? 'Знак пока не рассчитан. Повторите загрузку.' : shownProfile?.birth_date ? 'Знак не определён по дате · развлечение' : 'Укажите интересы — подбор изменится'}</span></div></div><div className="hero-time"><span>{weekdayLabel(selected)},</span><strong>{dayLabel(selected).replace(' г.', '')}</strong></div></div></section>
      {profileError && <div className="global-error"><Notice action={<button type="button" className="text-button" onClick={() => window.location.reload()}>Повторить</button>}>Профиль недоступен: {profileError} Остальные разделы можно открыть повторно.</Notice></div>}
      <section className="orientation" id="day"><div className="orientation-title"><span className="eyebrow">Карта вашего выпуска</span><p>Начните с маленькой победы над собой.</p></div><div className="orientation-steps"><a href="#habits"><span className="orientation-number">01</span><span><strong>Отметьте шаг</strong><small>для выбранного дня</small></span></a><a href="#news"><span className="orientation-number">02</span><span><strong>Настройте чтение</strong><small>интересы и оценки</small></span></a><button type="button" onClick={() => setModal('adaptation')}><span className="orientation-number">03</span><span><strong>Посмотрите, что влияет</strong><small>{adaptCount ? `оценок учтено: ${adaptCount}` : 'ваши интересы и оценки'}</small></span></button></div></section>
      <section className="board-top" aria-label="Календарь и привычки"><div id="calendar"><CalendarTile selected={selected} today={today} busy={selecting !== null} onSelect={date => void loadDay(date)} /></div><div id="habits"><HabitsTile selected={selected} habits={habits} loading={habitsLoading} error={habitsError ? { message: habitsError } : null} onReload={() => void retryDay()} notify={notify} onUpdate={value => setHabits(previous => ({ ...value, items: value.items.map(item => ({ ...item, history: previous?.items.find(old => old.id === item.id)?.history ?? item.history })) }))} onHistory={(id: number, dates: string[]) => setHabits(previous => previous ? { ...previous, items: previous.items.map(h => h.id === id ? { ...h, history: dates.length ? dates : h.history } : h) } : previous)} /></div></section>
      <section className="news-layout" id="news" aria-labelledby="news-title"><NewsTile news={newsView} loading={newsLoading} error={newsError} active={activeArticle} onActive={(url: string | null) => setActiveArticle(url)} onRating={rate} onRefresh={refresh} onRetry={() => void loadNews(selected)} notify={notify} hasLocal={false} adapting={adapting} onAcceptRevision={acceptRevision} /><aside className="sidebar"><article className="card pulse-card"><span className="eyebrow">Подбор на вашей волне</span><h2>Больше <em>того, что важно.</em></h2><p>Ваши оценки настраивают подбор. У каждой новости вы увидите, за что она оказалась на этом месте.</p><button type="button" className="dark-button wide-button" disabled={!newsView} onClick={() => setModal('adaptation')}><Settings />Настройки подбора</button>{adapting && <span className="micro" role="status">Пересчитываем…</span>}<div className="pulse-example"><span>СЕЙЧАС В ВАШЕЙ ЛЕНТЕ</span><div><strong>{newsView?.params.weights.topics.culture ? 'Культура' : newsView?.params.weights.topics.science ? 'Наука и техника' : 'Ваша тема'}</strong><span className={`trend ${newsView?.params.updated_at && !newsView.params.revision ? 'neutral' : ''}`}>{newsView?.params.revision ? `${newsView.params.revision} изм.` : 'Нет оценки'}</span></div>{newsView && Object.entries(newsView.params.weights.categories).slice(0, 3).map(([name, value]) => <div className="signal-line" key={name}><span>{name}</span><span className="signal-track"><i style={{ width: `${Math.min(100, Math.abs(value) * 50)}%` }} /></span><small>{value > 0 ? '▲' : '▼'}</small></div>)}</div></article><aside className="sidenote"><span className="sidebar-note-mark" aria-hidden="true">✦</span><div><span className="eyebrow">Заметка на полях</span><p>Читайте на своей волне.<br />Один день — один повод заметить хорошее.</p></div></aside></aside></section>
      <LeisureTiles selected={selected} reading={leisure} loading={leisureLoading} error={leisureError} onReload={() => void retryLeisure()} onResult={value => setLeisure(value)} />
      <footer className="page-footer"><span>НАВИГАТОР ДНЯ <span className="footer-dot">·</span> ЛИЧНЫЙ РИТМ, А НЕ ГОНКА</span><span>Новости отКоммерсантъ, ТАСС, Ленты.ру и Хабра</span></footer>
    </main>
    {modal === 'profile' && shownProfile && <ProfileDialog profile={shownProfile} today={today} selected={selected} onClose={() => setModal(null)} notify={notify} onSaved={savedProfile} />}
    {modal === 'adaptation' && <AdaptationDialog view={newsView} selected={selected} error={adaptError} busy={adapting} onClose={() => { setAdaptError(null); setModal(null); }} onReset={resetAdaptation} />}
    {toast && <div className="toast" role="status"><span className="toast-check">✓</span>{toast}<button type="button" className="icon-button" aria-label="Закрыть уведомление" onClick={() => setToast('')}>×</button></div>}
    {refreshing && <div className="update-pill" role="status"><span className="spinner" />Проверяем новые публикации…</div>}
  </div>;
}
