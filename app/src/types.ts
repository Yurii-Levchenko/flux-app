// Типи відповідей API — за api/CONTRACT.md (v0.8.0).

/** Категорія каталогу (ADR-0014): Pokémon — TCGdex, ігри — JustTCG, спорт — CardSight AI. */
export type Category = "pokemon" | "onepiece" | "magic" | "yugioh" | "lorcana" | "sports";

export type Reading = {
  /** Гра або спорт, які прочитала модель; other — щось інше (кандидатів немає). */
  category: Category | "other";
  name: string | null;
  name_en?: string | null;
  set_name: string | null;
  set_code?: string | null;
  number: string | null;
  language: string | null;
  year: number | null;
  variant: string | null;
  is_graded: boolean;
  grade_company: string | null;
  grade: string | null;
  confidence: number;
};

export type Candidate = {
  id: string;
  /** З якого каталогу картка (немає у старих відповідях — pokemon). */
  category?: Category;
  /** ja — картка з японського каталогу TCGdex. */
  lang?: "en" | "ja";
  name: string;
  number: string | null;
  set_name: string | null;
  image: string | null;
};

export type ScanResponse = {
  reading: Reading;
  candidates: Candidate[];
  mock: boolean;
  scans_left: number | null;
};

export type PricePoint = {
  source: string;
  currency: string;
  low: number | null;
  market: number | null;
  high: number | null;
  updated: string | null;
  variant: string | null;
};

export type PriceResponse = {
  card_id: string;
  category?: Category;
  /** ja — японська картка: лише Cardmarket (EUR), без PSA. */
  lang?: "en" | "ja";
  name: string;
  number?: string | null;
  set_name: string | null;
  image: string | null;
  /** Звідки фото, якщо не з джерела цін: Scryfall (Magic), optcgapi.com (One Piece). */
  image_source?: string | null;
  raw: PricePoint[];
  /** Ключі "PSA 9", "PSA 10", USD. null — цін з грейдом немає. */
  graded: Record<string, number> | null;
  graded_source?: string | null;
  /** Середні ціни Cardmarket за 1 / 7 / 30 днів і тренд — короткий тренд за місяць. */
  trend?: CardmarketTrend | null;
  notes: string[];
};

export type CardmarketTrend = {
  source: string;
  currency: string;
  avg1: number | null;
  avg7: number | null;
  avg30: number | null;
  trend: number | null;
  updated: string | null;
};

/** Власні щоденні знімки ціни (історія для Trader): ряд на кожне джерело й варіант. */
export type PriceSeries = { source: string; variant: string; currency: string; points: { day: string; market: number }[] };
export type PriceHistory = { card_id: string; since: string | null; series: PriceSeries[] };

export type GradeAdviceRequest = {
  card_id?: string;
  category?: Category;
  raw_price?: number;
  psa9_price?: number;
  psa10_price?: number;
  p10?: number;
  p9?: number;
  condition?: CardCondition;
  grading_fee?: number;
};

/** Стан картки для поради «грейдити чи ні»: задає шанси PSA 10 / PSA 9. */
export type CardCondition = "mint" | "near_mint" | "worn";

export type GradeAdvice = {
  expected_value_graded: number;
  expected_profit: number;
  roi: number;
  recommendation: "grade" | "borderline" | "dont_grade";
  explanation: string;
  /** З чим рахували: тариф PSA, доставка, шанси. */
  grading_fee?: number | null;
  service_level?: string | null;
  shipping_and_other?: number | null;
  p10?: number | null;
  p9?: number | null;
};

export type PortfolioItem = {
  id: number;
  card_id: string;
  category?: Category;
  name: string;
  set_name: string | null;
  image: string | null;
  quantity: number;
  purchase_price: number | null;
  condition: "raw" | "graded";
  grade_company: string | null;
  grade: string | null;
  variant: string | null;
  raw_condition?: "NM" | "LP" | "MP" | "HP" | "DMG" | null;
  acquired_on?: string | null;
  note?: string | null;
  added_at: string;
  unit_value: number | null;
  total_value: number | null;
  pnl: number | null;
  price_source: string | null;
  price_updated: string | null;
};

export type PortfolioResponse = {
  items: PortfolioItem[];
  total_value: number;
  total_cost: number | null;
  pnl: number | null;
  currency: string;
  cards_count: number;
  unpriced_items: number;
  notes: string[];
};

export type Me = {
  user_id: string;
  is_anonymous: boolean;
  auth_provider: string | null;
  created_at: string;
  portfolio_items: number;
};

// ---------- Соцфункції ----------
export type Profile = { handle: string; display_name: string; city: string | null; bio: string | null };
export type Relation = "self" | "friend" | "incoming" | "outgoing" | "none";
export type UserOut = Profile & { relation: Relation; request_id: number | null };
export type FriendRequest = { id: number; user: Profile; created_at: string };
export type FriendsResponse = { friends: Profile[]; incoming: FriendRequest[]; outgoing: FriendRequest[] };

export type CardTag = "looking" | "selling" | "trading" | "just_got" | "to_grade";
export type CardMark = {
  card_id: string;
  /** Гра картки; у старих версіях бекенду поля немає — тоді це Pokémon. */
  category?: Category;
  name: string;
  set_name: string | null;
  image: string | null;
  saved: boolean;
  tags: CardTag[];
  updated_at: string;
};

/** Збережений сет (GET /saved-sets). */
export type SavedSet = { set_id: string; category?: Category; lang: "en" | "ja"; name: string; logo: string | null; saved_at: string };

export type EventCategory = "tournament" | "trade_night" | "meetup" | "card_show" | "release" | "other";
export type Visibility = "public" | "friends" | "private";
export type Cover = "navy" | "gold" | "sky" | "sunset" | "forest" | "berry";
export type AttendeeStatus = "going" | "interested" | "invited" | "declined";
export type EventScope = "all" | "going" | "interested" | "invited" | "hosting" | "past";

export type EventSummary = {
  id: number;
  title: string;
  category: EventCategory;
  starts_at: string;
  ends_at: string | null;
  city: string;
  venue: string | null;
  address: string | null;
  lat: number;
  lng: number;
  capacity: number | null;
  entry_fee: number | null;
  visibility: Visibility;
  cover: Cover;
  host: Profile;
  going_count: number;
  interested_count: number;
  my_status: AttendeeStatus | null;
  is_host: boolean;
  friends_going: Profile[];
};

export type EventDetail = EventSummary & {
  description: string | null;
  going: Profile[];
  invited_by: Profile | null;
  can_invite: boolean;
  /** Головний хост першим, далі співорганізатори. */
  hosts: Profile[];
  can_announce: boolean;
  /** Останні 3 анонси, новіші першими. */
  announcements: Announcement[];
  announcements_count: number;
};

/** Анонс організатора (Blast у Luma). */
export type Announcement = { id: number; author: Profile; title: string | null; body: string; created_at: string; can_delete: boolean };

export type EventInput = {
  title: string;
  description?: string | null;
  category: EventCategory;
  starts_at: string;
  ends_at?: string | null;
  city: string;
  venue?: string | null;
  address?: string | null;
  lat: number;
  lng: number;
  capacity?: number | null;
  entry_fee?: number | null;
  visibility: Visibility;
  cover: Cover;
};

// ---------- Чати ----------
export type ChatMessage = { id: number; sender: Profile; body: string; created_at: string; mine: boolean };
export type Chat = {
  id: number;
  is_group: boolean;
  /** Назва групи або ім'я співрозмовника. */
  title: string;
  /** Інші учасники, без мене. */
  members: Profile[];
  /** Нік адміна групи (null в особистому чаті). */
  admin: string | null;
  /** Я адмін: можу прибирати учасників. */
  can_manage: boolean;
  /** Фото групи: шлях на API (/chat-avatars/….jpg) або null. */
  avatar_url?: string | null;
  last_message: ChatMessage | null;
  unread: number;
  updated_at: string;
};

export type CityCount = { city: string; count: number; lat: number; lng: number };

export type PublicProfile = UserOut & { friends_count: number; tagged_cards: CardMark[]; hosting: EventSummary[] };

// ---------- Каталог за категоріями (GET /sets, GET /sets/{id}/cards) ----------
export type CatalogSet = {
  id: string;
  name: string;
  category: Category;
  series: string | null;
  release_date: string | null;
  year: string | null;
  card_count: number | null;
  /** Обкладинка (логотип або фото першої картки); шлях з "/" — відносно адреси API. */
  logo: string | null;
  /** Код для плитки без обкладинки: OP01, EB05, PRIZM WNBA. */
  code: string;
};

export type CatalogCard = {
  id: string;
  name: string;
  category: Category;
  number: string | null;
  set_id: string;
  set_name: string | null;
  rarity: string | null;
  /** Шлях, що починається з "/", — відносно адреси API (див. apiImage). */
  image: string | null;
  price: number | null;
};

export type SetsResponse = { category: Category; source: string; sets: CatalogSet[] };
export type SetCardsResponse = {
  category: Category;
  source: string;
  set_id: string;
  cards: CatalogCard[];
  offset: number;
  next_offset: number | null;
};
