"""Проверенные публичные RSS. Это не гарантия долговечности URL или разрешения на перепубликацию."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Feed:
    id: str
    name: str
    url: str
    label: str
    topic: str
    kind: str = "rss"
    watch_url: str = ""

    def __post_init__(self):
        object.__setattr__(self, "watch_url", {
            "https://www.kommersant.ru/RSS/news.xml": "https://www.kommersant.ru/publishing/86",
            "https://tass.ru/rss/v2.xml": "https://tass.ru/rss/v2.xml",
            "https://lenta.ru/rss/news/science": "https://lenta.ru/rubrics/science/",
            "https://www.kommersant.ru/RSS/section-culture.xml": "https://www.kommersant.ru/rubric/9",
            "https://habr.com/ru/rss/hubs/artificial_intelligence/all/?fl=ru&limit=50": "https://habr.com/ru/hubs/artificial_intelligence/?fl=ru",
        }[self.url])


FEEDS = (
    Feed("kommersant", "Коммерсантъ", "https://www.kommersant.ru/RSS/news.xml", "Лента новостей", "welcome"),
    Feed("tass", "ТАСС", "https://tass.ru/rss/v2.xml", "Лента новостей", "welcome"),
    Feed("lenta-science", "Лента.ру", "https://lenta.ru/rss/news/science", "Наука и техника", "science"),
    Feed("kommersant-culture", "Коммерсантъ", "https://www.kommersant.ru/RSS/section-culture.xml", "Культура", "culture"),
    Feed("habr-ai", "Хабр", "https://habr.com/ru/rss/hubs/artificial_intelligence/all/?fl=ru&limit=50", "Искусственный интеллект", "science"),
)

# Консервативный словарь. Неизвестные термины не угадываем; «Мир»/«Происшествия»
# существуют как нерубрицированные изданием факты, а не совпадения с вашими интересами.
DEFAULT_TOPIC = "welcome"
RUBRIC = {
    "В мире": "world", "Общество": "society", "Политика": "world", "Экономика и бизнес": "economics",
    "Экономика": "economics", "Недвижимость": "economics", "Экономики": "economics", "Мировой футбол": "sport",
    "Культура": "culture", "Наука и техника": "science", "Забота о себе": "society", "Ценности": "society",
    "Путешествия": "travel", "Авто": "science", "Индустрии": "economics", "Потребление": "society",
    "Интернет и СМИ": "culture", "Медиа и Телеком": "science",
}
DIRECT_RUBRIC = {
    "Мир": "world", "Россия": "society", "Началась новая эра": "society", "Спорт": "sport", "Футбол": "sport", "Хоккей": "sport",
    "Летние виды спорта": "sport", "Летние олимпийские виды спорта": "sport", "Происшествия": "world",
    "Силовые структуры": "world", "Бывший СССР": "world", "Из жизни": "culture", "Среда обитания": "science",
    "Новости": "welcome", "Лента новостей": "welcome", "Топ главной": "welcome",
    "Искусственный интеллект": "science", "Военная операция на Украине": "world", "Армия и ОПК": "world",
}
DISPLAY_RUBRIC = {
    "В мире": "Мир", "Экономика и бизнес": "Экономика", "Экономики": "Экономика", "Деньги": "Экономика",
    "Мир": "Мир", "Россия": "Общество", "Общество": "Общество", "Политика": "Мир", "Экономика": "Экономика",
    "Индустрии": "Экономика", "Недвижимость": "Экономика", "Потребление": "Общество", "Медиа и Телеком": "Наука и техника",
    "Наука и техника": "Наука и техника", "Началась новая эра": "Наука и техника", "Авто": "Наука и техника",
    "Спорт": "Спорт", "Футбол": "Спорт", "Хоккей": "Спорт", "Мировой футбол": "Спорт",
    "Летние виды спорта": "Спорт", "Летние олимпийские виды спорта": "Спорт",
    "Культура": "Культура", "Путешествия": "Путешествия", "Путешествие": "Путешествия",
    "Интернет и СМИ": "Культура", "Ценности": "Культура", "Из жизни": "Культура",
    "Среда обитания": "Наука и техника", "Жизнь": "Культура", "Забота о себе": "Общество",
    "Топ главной": "Главное", "Новости": "Общество", "Лента новостей": "Главное", "Искусственный интеллект": "Наука и техника",
}
HABR_SUBSCRIBER = (
    "Python", "Rust", "Go", "C++", "C#", "Java", "JavaScript", "TypeScript", "Blazor", "React", "Angular", "Vue",
    "PyTorch", "TensorFlow", "PHP", "Разработка ПО", "Алгоритмы", "Программирование", "Open source", "Figma",
    "Docker", "DevOps", "Базы данных", "SQL", "Искусственный интеллект", "Машинное обучение", "Нейронные сети",
    "LLM", "Хранение данных", "Высоконагруженные системы", "Космонавтика", "Нанотехнологии", "Робототехника",
    "Физика", "Математика", "Медицина", "Биотехнологии", "Энергетика и батареи", "Российское ПО",
)


def category_for(feed: Feed, raw: str) -> tuple[str, str]:
    topic = feed.topic if feed.topic != "welcome" else RUBRIC.get(raw, DIRECT_RUBRIC.get(raw, DEFAULT_TOPIC))
    shown = DISPLAY_RUBRIC.get(raw, topic_title(topic)) if feed.id in {"kommersant", "lenta-science"} else feed.label if feed.topic != "welcome" else topic_title(topic)
    return shown, topic


def topic_title(topic: str) -> str:
    return {"welcome": "Главное", "society": "Общество", "world": "Мир", "economics": "Экономика",
            "culture": "Культура", "science": "Наука и техника", "sport": "Спорт", "travel": "Путешествия"}[topic]
