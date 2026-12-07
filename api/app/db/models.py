"""ORM-моделі. Змінив модель — створи міграцію: `alembic revision --autogenerate -m "що змінено"`."""

from datetime import UTC, date, datetime

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    false,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


def _now() -> datetime:
    return datetime.now(UTC)


# Гроші зберігаємо як Numeric (без похибок float), а в Python віддаємо float.
Money = Numeric(12, 2, asdecimal=False)


class User(Base):
    """Користувач = `sub` з токена Supabase (UUID). Мінімізація даних: email, ім'я, фото не зберігаємо —
    вони живуть лише в Supabase Auth. Тут тільки те, без чого бекенд не працює."""

    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    is_anonymous: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    auth_provider: Mapped[str | None] = mapped_column(String(30))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, server_default=func.now())
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, server_default=func.now())

    # Не колонка: позначка «щойно створений» для аналітики першого входу.
    is_new = False

    portfolio_items: Mapped[list["PortfolioItem"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )


class PortfolioItem(Base):
    __tablename__ = "portfolio_items"
    __table_args__ = (
        CheckConstraint("quantity >= 1", name="quantity_positive"),
        CheckConstraint("condition IN ('raw', 'graded')", name="condition_valid"),
        CheckConstraint(
            "category IN ('pokemon', 'onepiece', 'magic', 'yugioh', 'lorcana', 'sports')", name="category_valid"
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    card_id: Mapped[str] = mapped_column(String(64))
    # З якого каталогу картка (ADR-0014): від неї залежить, у якого джерела брати ціну.
    category: Mapped[str] = mapped_column(String(16), default="pokemon", server_default="pokemon")
    name: Mapped[str] = mapped_column(String(200))
    set_name: Mapped[str | None] = mapped_column(String(200))
    image: Mapped[str | None] = mapped_column(String(500))
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    purchase_price: Mapped[float | None] = mapped_column(Money)
    condition: Mapped[str] = mapped_column(String(10), default="raw")
    grade_company: Mapped[str | None] = mapped_column(String(20))
    grade: Mapped[str | None] = mapped_column(String(10))
    variant: Mapped[str | None] = mapped_column(String(50))
    # Стан raw-картки (NM, LP, MP, HP, DMG), дата, коли її отримали, і нотатка власника. Усе необов'язкове.
    raw_condition: Mapped[str | None] = mapped_column(String(4))
    acquired_on: Mapped[date | None] = mapped_column(Date)
    note: Mapped[str | None] = mapped_column(String(280))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_now, server_default=func.now(), onupdate=_now
    )

    user: Mapped[User] = relationship(back_populates="portfolio_items")


class ScanLog(Base):
    """Кожен виклик /scan: для юніт-економіки (вартість скану) і ліміту безкоштовних сканів."""

    __tablename__ = "scan_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_now, server_default=func.now(), index=True
    )
    mock: Mapped[bool] = mapped_column(Boolean, default=False)
    success: Mapped[bool] = mapped_column(Boolean, default=True)
    error: Mapped[str | None] = mapped_column(String(300))
    category: Mapped[str | None] = mapped_column(String(20))
    name: Mapped[str | None] = mapped_column(String(200))
    set_name: Mapped[str | None] = mapped_column(String(200))
    number: Mapped[str | None] = mapped_column(String(30))
    confidence: Mapped[float | None] = mapped_column(Float)
    top_candidate_id: Mapped[str | None] = mapped_column(String(64))
    model: Mapped[str | None] = mapped_column(String(60))
    input_tokens: Mapped[int | None] = mapped_column(Integer)
    output_tokens: Mapped[int | None] = mapped_column(Integer)
    cost_usd: Mapped[float | None] = mapped_column(Numeric(10, 6, asdecimal=False))
    duration_ms: Mapped[int | None] = mapped_column(Integer)


class ActivityEvent(Base):
    """Продуктова подія (воронка: вхід → скан → портфель). Без особистих даних у `props`.
    При видаленні акаунта події знеособлюються (user_id = NULL) — агрегати лишаються."""

    __tablename__ = "activity_events"
    __table_args__ = (Index("ix_activity_events_name_created_at", "name", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    name: Mapped[str] = mapped_column(String(50))
    props: Mapped[dict[str, object] | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, server_default=func.now())


class CardMark(Base):
    """Вішліст і теги картки: «шукаю», «продаю», «обміняю», «щойно отримав», «на грейд».
    Теги видно друзям у профілі (так знаходять, з ким обмінятися); «збережено» бачить лише власник."""

    __tablename__ = "card_marks"
    __table_args__ = (
        UniqueConstraint("user_id", "card_id", name="uq_card_marks_user_card"),
        CheckConstraint(
            "category IN ('pokemon', 'onepiece', 'magic', 'yugioh', 'lorcana', 'sports')", name="category_valid"
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    card_id: Mapped[str] = mapped_column(String(64))
    # Гра картки (як у портфелі й збережених сетах): Collection → Saved фільтрує за нею.
    category: Mapped[str] = mapped_column(String(16), default="pokemon", server_default="pokemon")
    name: Mapped[str] = mapped_column(String(200))
    set_name: Mapped[str | None] = mapped_column(String(200))
    image: Mapped[str | None] = mapped_column(String(500))
    saved: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    tags: Mapped[list[str]] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_now, server_default=func.now(), onupdate=_now
    )


class SavedSet(Base):
    """Збережений сет («Збережені» → Сети): щоб швидко повертатися до сетів, які людина збирає.
    Видно лише власнику. Назву й лого зберігаємо, щоб список показувався без запиту до каталогу."""

    __tablename__ = "saved_sets"
    __table_args__ = (
        UniqueConstraint("user_id", "category", "lang", "set_id", name="uq_saved_sets_user_category_lang_set"),
        CheckConstraint(
            "category IN ('pokemon', 'onepiece', 'magic', 'yugioh', 'lorcana', 'sports')", name="category_valid"
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    category: Mapped[str] = mapped_column(String(16), default="pokemon", server_default="pokemon")
    lang: Mapped[str] = mapped_column(String(2))  # для категорій, крім Pokémon, — завжди "en"
    set_id: Mapped[str] = mapped_column(String(128))
    name: Mapped[str] = mapped_column(String(200))
    logo: Mapped[str | None] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, server_default=func.now())


class Profile(Base):
    """Публічний профіль для друзів та івентів. Створюється, лише коли людина користується соцфункціями.
    Нік та ім'я людина обирає сама: це не дані з Supabase Auth."""

    __tablename__ = "profiles"

    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    handle: Mapped[str] = mapped_column(String(30), unique=True)
    display_name: Mapped[str] = mapped_column(String(60))
    city: Mapped[str | None] = mapped_column(String(80))
    bio: Mapped[str | None] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_now, server_default=func.now(), onupdate=_now
    )


class Friendship(Base):
    """Запит у друзі (pending) або дружба (accepted). Одна пара — один рядок, напрямок = хто запросив."""

    __tablename__ = "friendships"
    __table_args__ = (
        UniqueConstraint("requester_id", "addressee_id", name="uq_friendships_pair"),
        CheckConstraint("requester_id <> addressee_id", name="not_self"),
        CheckConstraint("status IN ('pending', 'accepted')", name="status_valid"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    requester_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    addressee_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    status: Mapped[str] = mapped_column(String(10), default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, server_default=func.now())
    responded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


EVENT_CATEGORIES = ("tournament", "trade_night", "meetup", "card_show", "release", "other")
EVENT_VISIBILITY = ("public", "friends", "private")
ATTENDEE_STATUSES = ("going", "interested", "invited", "declined")


def _in(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


class Event(Base):
    """Івент спільноти: турнір, вечір обміну, зустріч, виставка. Видимість: усім, друзям хоста або за запрошенням."""

    __tablename__ = "events"
    __table_args__ = (
        CheckConstraint(_in("category", EVENT_CATEGORIES), name="category_valid"),
        CheckConstraint(_in("visibility", EVENT_VISIBILITY), name="visibility_valid"),
        Index("ix_events_city_starts_at", "city", "starts_at"),
        Index("ix_events_starts_at", "starts_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    host_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str | None] = mapped_column(String(2000))
    category: Mapped[str] = mapped_column(String(20), default="meetup")
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    city: Mapped[str] = mapped_column(String(80))
    venue: Mapped[str | None] = mapped_column(String(120))
    address: Mapped[str | None] = mapped_column(String(200))
    lat: Mapped[float] = mapped_column(Float)
    lng: Mapped[float] = mapped_column(Float)
    capacity: Mapped[int | None] = mapped_column(Integer)
    entry_fee: Mapped[float | None] = mapped_column(Money)
    visibility: Mapped[str] = mapped_column(String(10), default="public")
    cover: Mapped[str] = mapped_column(String(20), default="navy")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_now, server_default=func.now(), onupdate=_now
    )


class EventAttendee(Base):
    """Хто йде, цікавиться, запрошений або відмовився. Один рядок на людину й івент."""

    __tablename__ = "event_attendees"
    __table_args__ = (
        UniqueConstraint("event_id", "user_id", name="uq_event_attendees_event_user"),
        CheckConstraint(_in("status", ATTENDEE_STATUSES), name="status_valid"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    status: Mapped[str] = mapped_column(String(12))
    invited_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_now, server_default=func.now(), onupdate=_now
    )


class EventCohost(Base):
    """Співорганізатор івенту: показується серед хостів, може публікувати анонси. Головний хост — Event.host_id."""

    __tablename__ = "event_cohosts"
    __table_args__ = (UniqueConstraint("event_id", "user_id", name="uq_event_cohosts_event_user"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, server_default=func.now())


class EventAnnouncement(Base):
    """Анонс від організаторів (як Blast у Luma): новини для гостей на сторінці івенту."""

    __tablename__ = "event_announcements"
    __table_args__ = (Index("ix_event_announcements_event_created", "event_id", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"))
    author_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str | None] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(String(4000))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, server_default=func.now())


class Chat(Base):
    """Чат: особистий (двоє, `direct_key` не дає створити дубль) або груповий (з назвою)."""

    __tablename__ = "chats"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    is_group: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    title: Mapped[str | None] = mapped_column(String(80))
    # Особистий чат: «id1|id2» у порядку сортування. NULL для групових.
    direct_key: Mapped[str | None] = mapped_column(String(140), unique=True)
    created_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, server_default=func.now())
    # Час останнього повідомлення — для сортування списку чатів. NULL, поки ніхто нічого не написав.
    last_message_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    # Аватар групи: випадковий токен у публічній адресі картинки. Нове фото — новий токен, тож кеш не заважає.
    avatar_token: Mapped[str | None] = mapped_column(String(32), unique=True)


class ChatAvatar(Base):
    """Фото групи: квадрат 256 × 256, JPEG без EXIF (≈ 15–30 KB). Окремо від chats, щоб список чатів не тягнув байти."""

    __tablename__ = "chat_avatars"

    chat_id: Mapped[int] = mapped_column(ForeignKey("chats.id", ondelete="CASCADE"), primary_key=True)
    token: Mapped[str] = mapped_column(String(32), unique=True)
    data: Mapped[bytes] = mapped_column(LargeBinary)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, server_default=func.now())


class ChatMember(Base):
    __tablename__ = "chat_members"
    __table_args__ = (UniqueConstraint("chat_id", "user_id", name="uq_chat_members_chat_user"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    chat_id: Mapped[int] = mapped_column(ForeignKey("chats.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # ID останнього прочитаного повідомлення: усе новіше від інших — непрочитане.
    last_read_id: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, server_default=func.now())


class ChatMessage(Base):
    __tablename__ = "chat_messages"
    __table_args__ = (Index("ix_chat_messages_chat_id_id", "chat_id", "id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    chat_id: Mapped[int] = mapped_column(ForeignKey("chats.id", ondelete="CASCADE"))
    sender_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    body: Mapped[str] = mapped_column(String(2000))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, server_default=func.now())


class PriceSnapshot(Base):
    """Щоденний знімок ринкової ціни картки (історія цін для Trader). Без користувачів — лише картка, день і ціна.

    Один рядок = одне джерело й варіант (TCGplayer holofoil, Cardmarket normal…) за день; повтор за той самий
    день не записуємо. Збирається з переглядів /price і щоденним проходом по колекціях і вішлістах."""

    __tablename__ = "price_snapshots"
    __table_args__ = (
        # Він же — індекс для вибірки історії картки за датою (card_id, day — перші колонки).
        UniqueConstraint("card_id", "day", "source", "variant", name="uq_price_snapshots_card_day_source_variant"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    card_id: Mapped[str] = mapped_column(String(64))
    day: Mapped[date] = mapped_column(Date)
    source: Mapped[str] = mapped_column(String(64))
    variant: Mapped[str] = mapped_column(String(40))
    currency: Mapped[str] = mapped_column(String(3))
    market: Mapped[float] = mapped_column(Money)


class CacheEntry(Base):
    """Постійний кеш відповідей зовнішніх джерел (картки, сети, ціни). Без даних користувачів.

    Кеш у пам'яті зникає, коли Render присипляє сервер чи деплоїть нову версію; цей — ні. Ключ — простір
    (`tcgdex:en`, `justtcg:magic:prices`…) і ключ у ньому; значення — JSON, `fetched_at` — коли взяли з джерела."""

    __tablename__ = "cache_entries"

    namespace: Mapped[str] = mapped_column(String(48), primary_key=True)
    key: Mapped[str] = mapped_column(String(200), primary_key=True)
    value: Mapped[str] = mapped_column(Text)
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
