"""Личное состояние и снимок новостей в SQLite. Правила ранжирования здесь не вычисляются."""

from contextlib import contextmanager
from datetime import date, datetime, timezone
from pathlib import Path
import json
import sqlite3

from .personalization import DEFAULT_WEIGHTS


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def db_time(value: datetime) -> str:
    return value.isoformat(timespec="milliseconds")


class Store:
    def __init__(self, path: str | Path = "data/navigator.sqlite3") -> None:
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._migrate()
        self._upgrade_columns()

    def _upgrade_columns(self) -> None:
        # Поля метаданных добавлены при разработке; старые снимки сохраняются,
        # их отсутствующие сведения заполняются при следующем получении RSS.
        additions = {"source_category": "TEXT NOT NULL DEFAULT ''", "source_feed_title": "TEXT NOT NULL DEFAULT ''", "image_url": "TEXT"}
        with self.transaction() as db:
            known = {row["name"] for row in db.execute("PRAGMA table_info(articles)")}
            for name, kind in additions.items():
                if name not in known:
                    db.execute(f"ALTER TABLE articles ADD COLUMN {name} {kind}")

    @contextmanager
    def transaction(self):
        connection = sqlite3.connect(self.path, timeout=5)
        try:
            connection.row_factory = sqlite3.Row
            connection.execute("PRAGMA foreign_keys = ON")
            with connection:
                yield connection
        finally:
            connection.close()

    def _migrate(self) -> None:
        with self.transaction() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS profile (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    birth_date TEXT,
                    interests_json TEXT NOT NULL DEFAULT '[]'
                );
                INSERT OR IGNORE INTO profile(id) VALUES (1);
                CREATE TABLE IF NOT EXISTS habits (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL CHECK(length(name) > 0),
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS habit_marks (
                    habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
                    day TEXT NOT NULL,
                    PRIMARY KEY (habit_id, day)
                );
                CREATE TABLE IF NOT EXISTS articles (
                    url TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    description TEXT NOT NULL DEFAULT '',
                    source_id TEXT NOT NULL,
                    source_name TEXT NOT NULL,
                    category TEXT NOT NULL,
                    topic TEXT NOT NULL,
                    feed_url TEXT NOT NULL,
                    source_category TEXT NOT NULL DEFAULT '',
                    source_feed_title TEXT NOT NULL DEFAULT '',
                    image_url TEXT,
                    published_at TEXT NOT NULL,
                    fetched_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS feed_status (
                    feed_url TEXT PRIMARY KEY,
                    ok INTEGER NOT NULL,
                    message TEXT,
                    checked_at TEXT NOT NULL,
                    fetched_at TEXT,
                    count INTEGER NOT NULL DEFAULT 0
                );
                CREATE TABLE IF NOT EXISTS ratings (
                    article_url TEXT NOT NULL REFERENCES articles(url) ON DELETE CASCADE,
                    rating TEXT NOT NULL CHECK(rating IN ('interesting', 'boring')),
                    rated_at TEXT NOT NULL,
                    PRIMARY KEY (article_url)
                );
                CREATE TABLE IF NOT EXISTS adaptation (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    weights_json TEXT NOT NULL,
                    updated_at TEXT,
                    revision INTEGER NOT NULL DEFAULT 0
                );
                CREATE TABLE IF NOT EXISTS revisions (
                    article_url TEXT PRIMARY KEY REFERENCES articles(url) ON DELETE CASCADE,
                    proposal_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS adaptation_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    action TEXT NOT NULL,
                    article_url TEXT,
                    signals_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
            """)
            db.execute("INSERT OR IGNORE INTO adaptation(id, weights_json) VALUES (1, ?)", (json.dumps(DEFAULT_WEIGHTS),))

    def profile(self) -> dict:
        with self.transaction() as db:
            row = db.execute("SELECT birth_date, interests_json FROM profile WHERE id = 1").fetchone()
            return {"birth_date": row["birth_date"], "interests": json.loads(row["interests_json"])}

    def save_profile(self, birth_date: str | None, interests: list[str]) -> None:
        with self.transaction() as db:
            db.execute("UPDATE profile SET birth_date = ?, interests_json = ? WHERE id = 1",
                       (birth_date, json.dumps(interests, ensure_ascii=False)))

    def habits(self, selected: date) -> list[dict]:
        with self.transaction() as db:
            rows = db.execute("""
                SELECT h.id, h.name, h.created_at, EXISTS(
                    SELECT 1 FROM habit_marks m WHERE m.habit_id=h.id AND m.day=?
                ) AS done FROM habits h ORDER BY h.id
            """, (selected.isoformat(),)).fetchall()
            return [dict(row) for row in rows]

    def create_habit(self, name: str, moment: str) -> int:
        with self.transaction() as db:
            return db.execute("INSERT INTO habits(name, created_at) VALUES (?, ?)", (name, moment)).lastrowid

    def habit(self, habit_id: int) -> dict | None:
        with self.transaction() as db:
            row = db.execute("SELECT id, name, created_at FROM habits WHERE id=?", (habit_id,)).fetchone()
            return dict(row) if row else None

    def set_mark(self, habit_id: int, day: date, done: bool) -> bool:
        with self.transaction() as db:
            previous = db.execute("""SELECT EXISTS(
                SELECT 1 FROM habit_marks WHERE habit_id=? AND day=?
            )""", (habit_id, day.isoformat())).fetchone()[0]
            if done:
                db.execute("INSERT OR IGNORE INTO habit_marks(habit_id, day) VALUES (?, ?)", (habit_id, day.isoformat()))
            else:
                db.execute("DELETE FROM habit_marks WHERE habit_id=? AND day=?", (habit_id, day.isoformat()))
            return bool(previous) != done

    def habit_history(self, habit_id: int) -> list[str]:
        with self.transaction() as db:
            rows = db.execute("SELECT day FROM habit_marks WHERE habit_id=? ORDER BY day DESC", (habit_id,)).fetchall()
            return [row["day"] for row in rows]

    def save_articles(self, articles: list[dict]) -> None:
        with self.transaction() as db:
            for article in articles:
                row = db.execute("SELECT published_at, fetched_at FROM articles WHERE url=?", (article["url"],)).fetchone()
                if row is None:
                    db.execute("""INSERT INTO articles
                        (url, title, description, source_id, source_name, category, topic, feed_url, source_category, source_feed_title, image_url, published_at, fetched_at)
                        VALUES (:url, :title, :description, :source_id, :source_name, :category, :topic, :feed_url, :source_category, :source_feed_title, :image_url, :published_at, :fetched_at)""", article)
                elif row["published_at"] != article["published_at"]:
                    # Издание могло исправить заголовок или дату. Новая информация
                    # вступает в силу только после явного подтверждения в интерфейсе.
                    db.execute("""UPDATE articles SET title=:title, description=:description, source_name=:source_name,
                        category=:category, topic=:topic, feed_url=:feed_url, source_category=:source_category,
                        source_feed_title=:source_feed_title, image_url=:image_url WHERE url=:url""", article)
                    db.execute("""INSERT INTO revisions(article_url, proposal_json, created_at) VALUES (?, ?, ?)
                        ON CONFLICT(article_url) DO UPDATE SET proposal_json=excluded.proposal_json, created_at=excluded.created_at""",
                        (article["url"], json.dumps({key: article[key] for key in ("title", "description", "published_at", "fetched_at", "source_name", "source_category", "source_feed_title")}, ensure_ascii=False), article["fetched_at"]))
                elif article["fetched_at"] >= row["fetched_at"]:
                    db.execute("""UPDATE articles SET title=:title, description=:description, source_name=:source_name,
                        category=:category, topic=:topic, feed_url=:feed_url, image_url=:image_url,
                        source_category=:source_category, source_feed_title=:source_feed_title, fetched_at=:fetched_at
                        WHERE url=:url""", article)

    def feed_statuses(self) -> dict[str, dict]:
        with self.transaction() as db:
            return {row["feed_url"]: dict(row) for row in db.execute("SELECT * FROM feed_status")}

    def save_feed_status(self, feed_url: str, ok: bool, message: str | None, checked_at: str,
                         fetched_at: str | None = None, count: int = 0) -> None:
        with self.transaction() as db:
            db.execute("""INSERT INTO feed_status(feed_url, ok, message, checked_at, fetched_at, count)
                VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(feed_url) DO UPDATE SET
                ok=excluded.ok, message=excluded.message, checked_at=excluded.checked_at,
                fetched_at=COALESCE(excluded.fetched_at, feed_status.fetched_at),
                count=CASE WHEN excluded.ok = 1 THEN excluded.count ELSE feed_status.count END""",
                (feed_url, int(ok), message, checked_at, fetched_at, count))

    def articles(self) -> list[dict]:
        with self.transaction() as db:
            rows = db.execute("SELECT a.*, r.rating, v.proposal_json FROM articles a LEFT JOIN ratings r ON r.article_url=a.url LEFT JOIN revisions v ON v.article_url=a.url").fetchall()
            return [{**dict(row), "proposed_revision": json.loads(row["proposal_json"]) if row["proposal_json"] else None} for row in rows]

    def article(self, url: str) -> dict | None:
        with self.transaction() as db:
            row = db.execute("SELECT a.*, r.rating, v.proposal_json FROM articles a LEFT JOIN ratings r ON r.article_url=a.url LEFT JOIN revisions v ON v.article_url=a.url WHERE a.url=?", (url,)).fetchone()
            return {**dict(row), "proposed_revision": json.loads(row["proposal_json"]) if row["proposal_json"] else None} if row else None

    def accept_revision(self, url: str) -> None:
        with self.transaction() as db:
            row = db.execute("SELECT proposal_json FROM revisions WHERE article_url=?", (url,)).fetchone()
            if row is None:
                return
            proposal = json.loads(row["proposal_json"])
            db.execute("""UPDATE articles SET title=:title, description=:description, published_at=:published_at,
                fetched_at=:fetched_at, source_name=:source_name, source_category=:source_category,
                source_feed_title=:source_feed_title WHERE url=:url""", {**proposal, "url": url})
            db.execute("DELETE FROM revisions WHERE article_url=?", (url,))

    def save_rating(self, url: str, params: dict | None, rating: str, signals: dict, created_at: str) -> None:
        with self.transaction() as db:
            if db.execute("SELECT 1 FROM articles WHERE url=?", (url,)).fetchone() is None:
                raise LookupError("Материал не найден")
            if params is not None:
                db.execute("UPDATE adaptation SET weights_json=?, updated_at=?, revision=revision+1 WHERE id=1",
                           (json.dumps(params, ensure_ascii=False), created_at))
            db.execute("""INSERT INTO ratings(article_url, rating, rated_at) VALUES (?, ?, ?)
                ON CONFLICT(article_url) DO UPDATE SET rating=excluded.rating, rated_at=excluded.rated_at""", (url, rating, created_at))
            db.execute("INSERT INTO adaptation_events(action, article_url, signals_json, created_at) VALUES (?, ?, ?, ?)",
                       ("rating", url, json.dumps(signals, ensure_ascii=False), created_at))

    def adaptation(self) -> dict:
        with self.transaction() as db:
            row = db.execute("SELECT weights_json, updated_at, revision FROM adaptation WHERE id=1").fetchone()
            return {**row, "weights": json.loads(row["weights_json"])}

    def adaptation_history(self) -> list[dict]:
        with self.transaction() as db:
            rows = db.execute("SELECT * FROM adaptation_events WHERE action='rating' ORDER BY id DESC LIMIT 100").fetchall()
            return [{**dict(row), "signals": json.loads(row["signals_json"])} for row in rows]

    def reset_adaptation(self, created_at: str) -> None:
        with self.transaction() as db:
            db.execute("DELETE FROM ratings")
            # История оценок выше остаётся. Сброс обнуляет только действующие веса.
            db.execute("UPDATE adaptation SET weights_json=?, updated_at=NULL, revision=0 WHERE id=1",
                       (json.dumps(DEFAULT_WEIGHTS),))
            db.execute("INSERT INTO adaptation_events(action, article_url, signals_json, created_at) VALUES (?, NULL, ?, ?)",
                       ("reset", "{}", created_at))
