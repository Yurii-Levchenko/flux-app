"""Демо-івенти для стрічки й карти: щоб на захисті (07.12.2026) вкладка Events не була порожня.

Хост — службовий користувач `mintbinder-team`, учасники — демо-профілі `demo-collector-*`.
Під цими ID ніхто не може увійти: у проді користувача визначає лише токен Supabase або X-Device-Id
(ID пристрою має префікс `device-`). Видалити демо: `alembic downgrade 962eaa221793`.

Revision ID: a1d3e5f7b9c0
Revises: 962eaa221793
Create Date: 2026-12-02 20:30:00
"""

from collections.abc import Sequence
from datetime import UTC, datetime

import sqlalchemy as sa

from alembic import op

revision: str = "a1d3e5f7b9c0"
down_revision: str | Sequence[str] | None = "962eaa221793"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

HOST = "mintbinder-team"
DEMO_PREFIX = "demo-collector-"

# (handle, ім'я, місто)
COLLECTORS = [
    ("ash.binder", "Ash K.", "Warsaw"),
    ("misty_holo", "Misty", "Warsaw"),
    ("oak_grades", "Prof. Oak", "Kyiv"),
    ("brock_pulls", "Brock", "Berlin"),
    ("serena.tcg", "Serena", "London"),
    ("gary_mint", "Gary", "New York"),
]


def _t(y: int, mo: int, d: int, h: int, mi: int = 0) -> datetime:
    return datetime(y, mo, d, h, mi, tzinfo=UTC)


# Час — UTC. (назва, категорія, початок, кінець, місто, місце, адреса, lat, lng, місткість, внесок, обкладинка, опис, хто йде)
EVENTS = [
    (
        "Pokémon Trade Night Warsaw",
        "trade_night",
        _t(2026, 12, 5, 17),
        _t(2026, 12, 5, 21),
        "Warsaw",
        "Board game café, Śródmieście",
        "Koszykowa, Warszawa",
        52.2226,
        21.0118,
        60,
        None,
        "gold",
        "Bring your binder and your trade list. Tables for trading, a price checker on the big screen "
        "and a few mystery packs to win. All levels welcome.",
        [0, 1, 2],
    ),
    (
        "League Cup practice: Standard",
        "tournament",
        _t(2026, 12, 12, 9),
        _t(2026, 12, 12, 16),
        "Warsaw",
        "Community hall, Mokotów",
        "Puławska, Warszawa",
        52.1935,
        21.0228,
        32,
        10.0,
        "navy",
        "Swiss rounds, best of three, Standard format. Bring a legal deck and sleeves. Prizes: booster packs.",
        [0, 1],
    ),
    (
        "Grading night: should I send it to PSA?",
        "meetup",
        _t(2026, 12, 18, 17, 30),
        _t(2026, 12, 18, 20),
        "Warsaw",
        "Coworking space, Wola",
        "Prosta, Warszawa",
        52.2319,
        20.9845,
        25,
        None,
        "sky",
        "We check centering and corners together, compare raw vs PSA 9 vs PSA 10 prices and decide what's "
        "worth grading. Bring up to 10 cards.",
        [1],
    ),
    (
        "Kraków Card Swap",
        "trade_night",
        _t(2027, 1, 10, 15),
        _t(2027, 1, 10, 19),
        "Kraków",
        "Café near the Main Square",
        "Rynek Główny, Kraków",
        50.0617,
        19.9373,
        40,
        None,
        "berry",
        "Monthly swap meet for Pokémon collectors in Kraków. Trade, buy and sell cards.",
        [0],
    ),
    (
        "Kyiv Card Swap",
        "trade_night",
        _t(2026, 12, 13, 14),
        _t(2026, 12, 13, 18),
        "Kyiv",
        "Board game club, Podil",
        "Kontraktova Square, Kyiv",
        50.4655,
        30.5155,
        50,
        None,
        "sky",
        "Swap cards, meet other collectors, check prices together. Shelter nearby in case of an alert.",
        [2],
    ),
    (
        "Lviv Collectors Meetup",
        "meetup",
        _t(2026, 12, 20, 13),
        _t(2026, 12, 20, 17),
        "Lviv",
        "Café in the Old Town",
        "Rynok Square, Lviv",
        49.8419,
        24.0315,
        30,
        None,
        "forest",
        "A relaxed meetup: show your best pulls, trade duplicates, talk about the new sets.",
        [2],
    ),
    (
        "Berlin TCG Card Show",
        "card_show",
        _t(2027, 1, 17, 9),
        _t(2027, 1, 17, 16),
        "Berlin",
        "Event hall, Kreuzberg",
        "Kreuzberg, Berlin",
        52.4986,
        13.4033,
        300,
        5.0,
        "navy",
        "Dealers, graded slabs, sealed product and a trade area. Entry fee covers the trade area.",
        [3, 4],
    ),
    (
        "Soirée d'échange Pokémon",
        "trade_night",
        _t(2026, 12, 19, 17),
        _t(2026, 12, 19, 21),
        "Paris",
        "Bar à jeux, Marais",
        "Le Marais, Paris",
        48.8590,
        2.3620,
        45,
        None,
        "berry",
        "Trade night for Pokémon collectors in Paris. Bring your binder.",
        [4],
    ),
    (
        "London Pokémon Card Fair",
        "card_show",
        _t(2027, 1, 24, 10),
        _t(2027, 1, 24, 17),
        "London",
        "Exhibition hall, Islington",
        "Islington, London",
        51.5362,
        -0.1033,
        400,
        5.0,
        "gold",
        "Over 40 tables: vintage, modern, Japanese and graded cards. Free grading advice desk.",
        [4, 3],
    ),
    (
        "NYC Trade & Grade Night",
        "trade_night",
        _t(2026, 12, 10, 23),
        _t(2026, 12, 11, 3),
        "New York",
        "Card shop back room, Brooklyn",
        "Williamsburg, Brooklyn, NY",
        40.7142,
        -73.9614,
        80,
        None,
        "sunset",
        "Trade, sell, and get a second opinion before you grade. Price checks with Mintbinder.",
        [5],
    ),
    (
        "Chicago Regional practice tournament",
        "tournament",
        _t(2027, 1, 9, 16),
        _t(2027, 1, 9, 23),
        "Chicago",
        "Game store, Lincoln Park",
        "Lincoln Park, Chicago, IL",
        41.9214,
        -87.6513,
        64,
        15.0,
        "navy",
        "Practice for Regionals: Swiss rounds, top cut, packs for everyone who plays all rounds.",
        [5],
    ),
    (
        "New set release party",
        "release",
        _t(2027, 1, 31, 1),
        _t(2027, 1, 31, 5),
        "Los Angeles",
        "Card shop, Downtown LA",
        "Downtown Los Angeles, CA",
        34.0407,
        -118.2468,
        120,
        None,
        "sunset",
        "Open packs together on release night, trade the pulls on the spot.",
        [5],
    ),
]

users = sa.table(
    "users",
    sa.column("id", sa.String),
    sa.column("is_anonymous", sa.Boolean),
    sa.column("auth_provider", sa.String),
    sa.column("created_at", sa.DateTime(timezone=True)),
    sa.column("last_seen_at", sa.DateTime(timezone=True)),
)
profiles = sa.table(
    "profiles",
    sa.column("user_id", sa.String),
    sa.column("handle", sa.String),
    sa.column("display_name", sa.String),
    sa.column("city", sa.String),
    sa.column("bio", sa.String),
    sa.column("created_at", sa.DateTime(timezone=True)),
    sa.column("updated_at", sa.DateTime(timezone=True)),
)
events = sa.table(
    "events",
    sa.column("id", sa.Integer),
    sa.column("host_id", sa.String),
    sa.column("title", sa.String),
    sa.column("description", sa.String),
    sa.column("category", sa.String),
    sa.column("starts_at", sa.DateTime(timezone=True)),
    sa.column("ends_at", sa.DateTime(timezone=True)),
    sa.column("city", sa.String),
    sa.column("venue", sa.String),
    sa.column("address", sa.String),
    sa.column("lat", sa.Float),
    sa.column("lng", sa.Float),
    sa.column("capacity", sa.Integer),
    sa.column("entry_fee", sa.Numeric(12, 2)),
    sa.column("visibility", sa.String),
    sa.column("cover", sa.String),
    sa.column("created_at", sa.DateTime(timezone=True)),
    sa.column("updated_at", sa.DateTime(timezone=True)),
)
attendees = sa.table(
    "event_attendees",
    sa.column("event_id", sa.Integer),
    sa.column("user_id", sa.String),
    sa.column("status", sa.String),
    sa.column("created_at", sa.DateTime(timezone=True)),
    sa.column("updated_at", sa.DateTime(timezone=True)),
)


def upgrade() -> None:
    now = datetime(2026, 12, 2, 20, 0, tzinfo=UTC)
    people = [(HOST, "mintbinder", "Mintbinder team", "Warsaw", "We run community events for card collectors.")]
    people += [
        (f"{DEMO_PREFIX}{i + 1}", handle, name, city, "Demo profile")
        for i, (handle, name, city) in enumerate(COLLECTORS)
    ]
    op.bulk_insert(
        users,
        [
            {"id": uid, "is_anonymous": False, "auth_provider": "demo", "created_at": now, "last_seen_at": now}
            for uid, *_ in people
        ],
    )
    op.bulk_insert(
        profiles,
        [
            {
                "user_id": uid,
                "handle": handle,
                "display_name": name,
                "city": city,
                "bio": bio,
                "created_at": now,
                "updated_at": now,
            }
            for uid, handle, name, city, bio in people
        ],
    )

    conn = op.get_bind()
    for title, category, start, end, city, venue, address, lat, lng, cap, fee, cover, desc, going in EVENTS:
        event_id = conn.execute(
            events.insert()
            .values(
                host_id=HOST,
                title=title,
                description=desc,
                category=category,
                starts_at=start,
                ends_at=end,
                city=city,
                venue=venue,
                address=address,
                lat=lat,
                lng=lng,
                capacity=cap,
                entry_fee=fee,
                visibility="public",
                cover=cover,
                created_at=now,
                updated_at=now,
            )
            .returning(events.c.id)
        ).scalar_one()
        if going:
            op.bulk_insert(
                attendees,
                [
                    {
                        "event_id": event_id,
                        "user_id": f"{DEMO_PREFIX}{i + 1}",
                        "status": "going",
                        "created_at": now,
                        "updated_at": now,
                    }
                    for i in going
                ],
            )


def downgrade() -> None:
    # Івенти, учасники й профілі видаляються каскадом разом із користувачами.
    ids = [HOST] + [f"{DEMO_PREFIX}{i + 1}" for i in range(len(COLLECTORS))]
    op.execute(sa.delete(users).where(users.c.id.in_(ids)))
