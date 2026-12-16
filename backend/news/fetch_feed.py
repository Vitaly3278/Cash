"""Получение разрешённых RSS. Не выполняет подбор и не сохраняет веса пользователя."""

from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor
import httpx

from .normalize import FeedError, parse_feed
from .sources import FEEDS, Feed
from ..storage import now_utc

MAX_FEED_BYTES = 4_000_000
ALLOWED_TYPE = ("application/rss+xml", "application/xml", "text/xml")


class FeedClient:
    def __init__(self, feeds: tuple[Feed, ...] = FEEDS, transport: httpx.BaseTransport | None = None, timeout: float = 8) -> None:
        self.feeds = feeds
        self.client = httpx.Client(transport=transport, timeout=httpx.Timeout(timeout, connect=min(timeout, 3)),
                                   follow_redirects=True, max_redirects=3,
                                   headers={"User-Agent": "NavigatorDnya/0.1 (personal RSS reader; public feeds only)"})

    def fetch(self, feed: Feed) -> tuple[bytes, datetime]:
        fetched_at = now_utc()
        try:
            with self.client.stream("GET", feed.url) as response:
                if response.status_code != 200:
                    raise FeedError(f"Издание вернуло ошибку {response.status_code}")
                kind = response.headers.get("content-type", "").split(";", 1)[0].strip().lower()
                # ТАСС перечисляет MIME с параметрами; валидный XML дополнительно
                # проверяет parse_feed, поэтому оставляем строгий список типов (без HTML).
                if not any(part.strip() in ALLOWED_TYPE for part in kind.split(",")):
                    raise FeedError("Издание вернуло не RSS-документ")
                raw_bytes = bytearray()
                for chunk in response.iter_bytes():
                    raw_bytes.extend(chunk)
                    if len(raw_bytes) > MAX_FEED_BYTES:
                        raise FeedError("Лента превышает допустимый размер 4 МБ")
                if not raw_bytes:
                    raise FeedError("Издание вернуло пустой документ")
                return bytes(raw_bytes), fetched_at
        except FeedError:
            raise
        except httpx.TimeoutException:
            raise FeedError("Издание не ответило вовремя") from None
        except httpx.HTTPError:
            raise FeedError("Не удалось подключиться к изданию") from None

    def refresh(self, store) -> None:
        source = self
        def one(feed: Feed) -> None:
            checked_at = now_utc().isoformat()
            try:
                data, fetched_at = source.fetch(feed)
                articles = parse_feed(data, feed, fetched_at)
                store.save_articles(articles)
                store.save_feed_status(feed.url, True, None, checked_at, fetched_at.isoformat(), len(articles))
            except FeedError as error:
                store.save_feed_status(feed.url, False, str(error), checked_at)
            except Exception:
                # Конкретная ошибка не должна остановить получение остальных лент или попасть в ответ.
                store.save_feed_status(feed.url, False, "Не удалось обработать или сохранить ленту", checked_at)

        if not self.feeds:
            return
        with ThreadPoolExecutor(max_workers=min(5, len(self.feeds))) as pool:
            for future in [pool.submit(one, feed) for feed in self.feeds]:
                future.result()


def public_article(article: dict) -> dict:
    return {key: article.get(key) for key in (
        "url", "title", "description", "source_id", "source_name", "source_feed_url", "source_feed_title",
        "category", "topic", "source_category", "feed_url", "published_at", "fetched_at", "image_url", "rating", "ranking", "proposed_revision",
    )}
