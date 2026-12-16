export type Topic = 'welcome' | 'society' | 'world' | 'economics' | 'culture' | 'science' | 'sport' | 'travel';

export type Profile = {
  birth_date: string | null;
  interests: Topic[];
  age: number | null;
  age_note: string | null;
  zodiac: string | null;
  selected_date: string;
  available_interests: { key: Topic; name: string }[];
};

export type Habit = { id: number; name: string; created_at: string; done: boolean; history?: string[] };
export type Habits = { selected_date: string; items: Habit[] };

export type Rating = 'interesting' | 'boring';
export type Weights = { topics: Partial<Record<Topic, number>>; categories: Record<string, number> };
export type HistoryEvent = { id: number; action: string; article_url: string | null; signals: { rating?: string; previous?: string | null; title?: string }; created_at: string };

export type Ranking = { base: number; personal: number; score: number; topic_weight: number; category_weight: number; reasons: string[]; freshness: string };
export type Article = {
  url: string; title: string; description: string; source_id: string; source_name: string;
  source_feed_url: string; source_feed_title: string; category: string; topic: Topic;
  source_category: string; feed_url: string; published_at: string; fetched_at: string;
  image_url: string | null; rating: 'interesting' | 'boring' | null; ranking: Ranking;
  proposed_revision?: { title: string; description: string; published_at: string; fetched_at: string; source_name: string } | null;
};
export type Feed = {
  id: string; name: string; label: string; url: string; watch_url?: string; state: 'fresh' | 'cached' | 'waiting' | 'checking';
  message: string | null; reason?: string; checked_at: string | null; fetched_at: string | null; count: number;
};
export type FeedInfo = { feeds: Feed[]; available: number; problems: number; checking: boolean; selected_date?: string };
export type News = {
  selected_date: string; items: Article[]; total: number; feeds: FeedInfo;
  profile: { birth_date: string | null; interests: Topic[] }; today: string;
};
export type NewsView = { params: { weights: Weights; default_weights: Weights; updated_at: string | null; revision: number; history: HistoryEvent[] }; news: News };
export type ProfileInput = { birth_date: string | null; interests: Topic[] };
export type DieFace = 1 | 2 | 3 | 4 | 5 | 6;
export type TarotCard = { number: number; title: string; theme: string; text: string; reversed: boolean; position: 'up' | 'core' | 'ahead' | `extra:${string}`; position_label: string; ordinal: number };
export type TarotReading = { selected_date: string; effect: 'tarot'; kind: string; remaining: number; total: number; cards: TarotCard[]; next_position: string | null; completed: boolean; exhausted: boolean; drawn?: boolean };
export type DiceReading = { selected_date: string; effect: 'dice'; kind: string; last?: DieFace | null; remaining: number; faces: number; value: DieFace | null; drawn?: boolean; message: string | null };
export type DailyPrediction = { selected_date: string; effect: 'prediction'; kind: string; title: string; text: string; kicker: string; zodiac: string | null; zodiac_label: string; zodiac_text: string; zodiac_rule: string };
export type LeisureReading = { selected_date: string; prediction: DailyPrediction; tarot: TarotReading; dice: DiceReading; reset_available?: boolean };

export type ApiFailure = { message: string; status?: number; kind?: string };
