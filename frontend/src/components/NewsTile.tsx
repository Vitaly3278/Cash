import { useState } from 'react';
import { timeLabel } from '../calendar';
import type { Article, FeedInfo, NewsView, Topic } from '../types';
import { Alert, Link, Refresh, Right } from './Icons';

const topicNames: Record<Topic, string> = { welcome: 'Главное', society: 'Общество', world: 'Мир', economics: 'Экономика', culture: 'Культура', science: 'Наука и техника', sport: 'Спорт', travel: 'Путешествия' };
type Props = {
  news: NewsView | null; loading: boolean; error: string | null; active: string | null;
  onActive: (url: string | null) => void; onRating: (article: Article, rating: 'interesting' | 'boring') => void;
  onRefresh: () => void; onRetry: () => void; notify: (text: string) => void; hasLocal: boolean;
  onAcceptRevision: (article: Article) => void; adapting: boolean;
};
const FeedMark = ({ state }: { state: string }) => <span className={`feed-mark feed-${state}`} aria-hidden="true" />;

export function NewsTile({ news, loading, error, active, onActive, onRating, onRefresh, onRetry, notify, hasLocal, onAcceptRevision, adapting }: Props) {
  const [limit, setLimit] = useState(10);
  const items = news?.news.items ?? [];
  const feeds: FeedInfo | undefined = news?.news.feeds;
  const available = feeds ? feeds.available : 0;
  const problems = feeds ? feeds.problems : 0;
  const checking = feeds?.checking ?? false;
  const refreshing = checking || !feeds;
  const hasRegular = Boolean(news?.news.profile.interests.length);
  return <div className="news-area">
    <section className="news-toolbar" aria-label="Подбор новостей">
      <div><span className="eyebrow">03 · Свежие материалы</span><h2 id="news-title">Новости <span className="counter">{news?.news.total || 0}</span></h2><p className="lead">{hasRegular ? 'Вначале — то, что совпадает с вашими интересами. Оценивайте материалы, чтобы улучшить подбор.' : 'Подбор пока общий. Выберите интересы в профиле, чтобы изменить порядок.'}</p></div>
      <button className="outline-button" type="button" disabled={refreshing} onClick={onRefresh}><span className={refreshing ? 'spin' : ''}><Refresh /></span>{refreshing ? 'Обновляем…' : 'Обновить ленты'}</button>
    </section>
    {feeds && <div className="feed-strip" aria-label="Состояние изданий"><div className="feed-summary"><span className="live-dot" />{checking ? 'Проверяем источники…' : available ? `${available} из ${feeds.feeds.length} лент отвечают` : news?.news.total ? 'Сохранённые ленты · обновление не удалось' : 'Материалов пока нет'}</div><div className="feed-chips">{feeds.feeds.map(feed => <details className={`feed-chip ${feed.state}`} key={feed.url}><summary><FeedMark state={feed.state} />{feed.name}<span className="feed-mini">{feed.state === 'cached' ? 'сохранено' : feed.state === 'checking' ? '…' : '⌄'}</span></summary><div className="feed-popover"><strong>{feed.name} · {feed.label}</strong><p>{feed.state === 'fresh' ? `Получено публикаций: ${feed.count}. Проверено в ${timeLabel(feed.checked_at)}.` : feed.state === 'cached' ? `Показаны ранее полученные материалы. Не удалось обновить: ${feed.message}.` : feed.state === 'checking' ? 'Ожидаем ответ издания.' : 'Лента пока не загружалась.'}</p><a href={feed.watch_url || feed.url} target="_blank" rel="noopener noreferrer">Лента на сайте издания ↗</a><a href="#news" onClick={(event) => { event.preventDefault(); event.stopPropagation(); onRefresh(); if (event.currentTarget.closest('details')) event.currentTarget.closest('details')!.removeAttribute('open'); }}>{checking ? 'Обновление уже идёт' : 'Проверить ленту ещё раз'}</a></div></details>)}</div></div>}
    {problems > 0 && <div className="notice notice-source" role="status"><Alert /><p>{problems === 1 ? 'Не удалось обновить одну ленту' : `Не удалось обновить лент: ${problems}`}. {news?.news.total ? 'Сохранённые материалы остаются в подборке.' : 'Проверьте соединение и повторите.'} <button type="button" className="inline-link" onClick={onRefresh} disabled={refreshing}>Повторить</button></p></div>}
    {error && !news && <div className="news-error" role="alert"><Alert /><h3>Не удалось загрузить новости</h3><p>{error}</p><button type="button" className="outline-button" onClick={onRetry}>Повторить загрузку</button></div>}
    {!news && loading && <div className="news-loading" role="status"><span className="news-loader" aria-hidden="true">↗</span><h3>Собираем свежий выпуск</h3><p>Проверяем RSS-ленты изданий и сопоставляем темы с вашими интересами. Это может занять несколько секунд.</p></div>}
    {!news && !loading && !error && <div className="news-error"><h3>Новости пока не получены</h3><p>Обновите ленты, чтобы загрузить материалы изданий.</p><button type="button" className="outline-button" onClick={onRefresh}>Получить новости</button></div>}
    {news && !items.length && <div className="news-error"><h3>{checking ? 'Получаем первый выпуск' : 'В сохранённых лентах пока нет материалов'}</h3><p>{checking ? 'Карточки появятся после ответа изданий. Можно продолжать работу с календарём и привычками.' : 'Проверьте подключение к изданиям и повторите обновление.'}</p>{!checking && <button className="outline-button" type="button" onClick={onRefresh}>Повторить загрузку</button>}</div>}
    {items.length > 0 && <div className="news-grid" aria-label="Подобранные новости" aria-busy={loading || refreshing}>
      {items.slice(0, limit).map((article, index) => {
        const isOpen = active === article.url;
        const keys = ['Публикация', 'Рубрика', 'Вклад в оценку'];
        const values = [article.ranking.base.toFixed(2), `Рубрика ${article.ranking.category_weight >= 0 ? '+' : '−'}${Math.abs(article.ranking.category_weight).toFixed(1)} · тема ${article.ranking.topic_weight >= 0 ? '+' : '−'}${Math.abs(article.ranking.topic_weight).toFixed(1)}`, `${article.ranking.personal >= 0 ? '+' : ''}${article.ranking.personal.toFixed(2)}`];
        return <article className={`news-item ${index === 0 ? 'featured' : ''}`} key={article.url}>
          <a className="news-cover" href={article.url} target="_blank" rel="noopener noreferrer" aria-label={`Открыть «${article.title}» на ${article.source_name}`} style={{ backgroundImage: article.image_url ? `url("/api/media?url=${encodeURIComponent(article.image_url)}")` : undefined }}>{!article.image_url && <><span className="news-cover-number">{String(index + 1).padStart(2, '0')}</span><span className="news-cover-label">{article.category}</span></>}</a>
          <div className="news-copy"><div className="article-meta"><span className="article-rubric">{article.category}</span><span>{article.source_name}</span><time dateTime={article.published_at}>{timeLabel(article.published_at)}</time></div><h3><a href={article.url} target="_blank" rel="noopener noreferrer">{article.title}</a></h3>{article.description && <p className="article-desc">{article.description}</p>}<div className="article-reasons">{article.ranking.reasons.length ? article.ranking.reasons.map(reason => <span key={reason}>{reason}</span>) : <span>{article.ranking.freshness}</span>}</div><div className="article-actions"><div className="rating-buttons" aria-label="Оценить новость"><button type="button" className={article.rating === 'interesting' ? 'selected' : ''} aria-pressed={article.rating === 'interesting'} onClick={() => onRating(article, 'interesting')}>↑ Интересно</button><button type="button" className={article.rating === 'boring' ? 'selected' : ''} aria-pressed={article.rating === 'boring'} onClick={() => onRating(article, 'boring')}>↓ Не интересно</button></div><a className="source-toggle" href={article.url} target="_blank" rel="noopener noreferrer" aria-label={`Источник: ${article.source_name}`}><Link />Источник</a><button type="button" aria-expanded={isOpen} aria-controls={`source-${index}`} className={`plain-button more-toggle ${isOpen ? 'open' : ''}`} onClick={() => onActive(isOpen ? null : article.url)}>Почему здесь <Right /></button></div>
            {isOpen && <div className="ranking-detail" id={`source-${index}`}>{article.proposed_revision && <div className="revision" role="status"><strong>Издание изменило публикацию · {timeLabel(article.proposed_revision.fetched_at)}</strong><p>В подборке пока ваш проверенный снимок. Новая формулировка: «{article.proposed_revision.title}».{article.proposed_revision.description && ` ${article.proposed_revision.description}`}</p><button type="button" className="outline-button" disabled={adapting} onClick={() => onAcceptRevision(article)}>Применить обновление</button></div>}<div className="ranking-scores">{keys.map((key, idx) => <div key={key}><span>{key}</span><strong>{values[idx]}</strong></div>)}</div><p className="ranking-text">{article.ranking.reasons.join('. ') || 'Нет персонального бонуса: выбрано по свежести публикации.'}. Итог: {article.ranking.score.toFixed(2)}. Свежесть не изменяет ваши вкусы.</p><div className="source-meta"><span>Рубрика источника: «{article.source_category}»</span><span>Получено {timeLabel(article.fetched_at)} · {article.source_feed_title}</span><a href={article.feed_url} target="_blank" rel="noopener noreferrer">Открыть исходную ленту <Link /></a></div>{article.description && <blockquote>{article.description}<small>Текст из RSS {article.source_name}</small></blockquote>}</div>}
          </div>
        </article>;
      })}
    </div>}
    {limit < items.length && <button type="button" className="show-more outline-button" onClick={() => setLimit(limit + 10)}>Показать ещё <span>{items.length - limit}</span></button>}
    <p className="news-disclaimer">Ранжирование учитывает свежесть и ваши настройки, а не проверяет достоверность публикации. Подпись темы — рубрика издания или явная рубрика нашей ленты.</p>
  </div>;
}
