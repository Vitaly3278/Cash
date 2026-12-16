"""Разбор RSS с защитой от неверных форматов и HTML в полях."""

from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import re
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET
from html.parser import HTMLParser

from .sources import Feed, category_for


class FeedError(ValueError):
    pass


class TextExtractor(HTMLParser):
    def __init__(self, images: bool = False) -> None:
        super().__init__(convert_charrefs=True)
        self.images = images
        self.image_urls: list[str] = []
        self.parts: list[str] = []
        self.ignored = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if self.images and tag == "img":
            # Не переписываем исходный URL: тот же адрес остаётся в RSS для проверки.
            url = dict(attrs).get("src", "")
            if url.startswith(("http://", "https://")) and url not in self.image_urls:
                self.image_urls.append(url)
        if tag in ("script", "style", "noscript"):
            self.ignored += 1

    def handle_endtag(self, tag: str) -> None:
        if tag in ("script", "style", "noscript"):
            self.ignored = max(0, self.ignored - 1)

    def handle_data(self, data: str) -> None:
        if not self.ignored:
            self.parts.append(data)


def visible_text(raw: str) -> str:
    parser = TextExtractor()
    parser.feed(raw)
    parser.close()
    return " ".join(" ".join(parser.parts).split())


def article_link(url: str, host: str) -> bool:
    try:
        parts = urlsplit(url)
        return parts.scheme == "https" and parts.hostname == host and not parts.username and not parts.password
    except ValueError:
        return False


def parse_feed(raw: bytes, feed: Feed, fetched_at: datetime) -> list[dict]:
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        raise FeedError("Издание вернуло не RSS-документ") from None
    if root.tag != "rss":
        raise FeedError("Формат ленты не поддерживается: нужен RSS 2.0")
    channel = root.find("channel")
    if channel is None:
        raise FeedError("В RSS-выдаче нет описания ленты")
    host = urlsplit(feed.url).hostname
    seen = set()
    articles = []
    for item in channel.findall("item")[:80]:
        title = visible_text(item.findtext("title", ""))
        link = (item.findtext("link") or "").strip()
        if not title or not article_link(link, host) or link in seen:
            continue
        stamp = (item.findtext("pubDate") or "").strip()
        try:
            published = parsedate_to_datetime(stamp).astimezone(timezone.utc)
        except (ValueError, TypeError):
            continue
        description = visible_text(item.findtext("description", ""))
        raw_category = visible_text(item.findtext("category", ""))
        if feed.id == "habr-ai":
            # Ключевые слова конкретной статьи лишь показываем; они не решают, новая ли тема.
            raw_category = feed.label
        category, topic = category_for(feed, raw_category or feed.label)
        images: list[str] = []
        html = TextExtractor(images=True)
        html.feed(item.findtext("description", ""))
        html.close()
        for child in item.findall("enclosure"):
            if child.attrib.get("type", "").startswith("image/") and child.attrib.get("url", "").startswith(("http://", "https://")):
                if child.attrib["url"] not in html.image_urls:
                    images.append(child.attrib["url"])
        images = html.image_urls + images
        seen.add(link)
        articles.append({
            "url": link, "title": title, "description": description, "source_id": feed.id,
            "source_name": feed.name, "source_feed_url": feed.url, "source_feed_title": feed.label,
            "category": category, "topic": topic, "source_category": raw_category or category,
            "feed_url": feed.url, "published_at": published.isoformat(), "fetched_at": fetched_at.isoformat(),
            "image_url": next((url for url in images if url.startswith("https://")), None),
        })
    if not articles:
        raise FeedError("В ленте нет пригодных материалов с заголовком, ссылкой и датой")
    return articles
