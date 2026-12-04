"""Демо для захисту: ще 8 демо-профілів, співорганізатори й анонси на демо-івентах, «Going» на івентах у США.

Співорганізатори й анонси — лише на вигаданих демо-івентах з міграції a1d3e5f7b9c0 (Варшава, Київ). На реальних
івентах у США демо-профілі лише «йдуть», а єдиний анонс від `mintbinder-team` нічого не вигадує про сам івент.
Під демо-ID ніхто не може увійти (див. a1d3e5f7b9c0). Видалити: `alembic downgrade f6a8b0c2d4e6`.

Revision ID: a7c9e1f3b5d7
Revises: f6a8b0c2d4e6
Create Date: 2026-12-05 01:00:00
"""

from collections.abc import Sequence
from datetime import UTC, datetime

import sqlalchemy as sa

from alembic import op

revision: str = "a7c9e1f3b5d7"
down_revision: str | Sequence[str] | None = "f6a8b0c2d4e6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

HOST = "mintbinder-team"
DEMO = "demo-collector-"
# Позначка рядків цієї міграції: за нею downgrade прибирає «Going» старих демо-профілів.
SEEDED = datetime(2026, 12, 4, 22, 0, tzinfo=UTC)

# Нові демо-профілі: demo-collector-7…14. (handle, ім'я, місто)
NEW_PEOPLE = [
    ("jessie.slabs", "Jessie R.", "New York"),
    ("james_pulls", "James T.", "Los Angeles"),
    ("dawn.collects", "Dawn", "Chicago"),
    ("cynthia_psa", "Cynthia", "Houston"),
    ("max.trades", "Max P.", "Phoenix"),
    ("lillie.binder", "Lillie", "Warsaw"),
    ("kiawe_tcg", "Kiawe", "Los Angeles"),
    ("iris.holo", "Iris", "New York"),
]
FIRST_NEW = 7
NEW_IDS = [f"{DEMO}{FIRST_NEW + i}" for i in range(len(NEW_PEOPLE))]
# Ніки старих демо-профілів (a1d3e5f7b9c0) → ID.
OLD = {
    h: f"{DEMO}{i + 1}"
    for i, h in enumerate(["ash.binder", "misty_holo", "oak_grades", "brock_pulls", "serena.tcg", "gary_mint"])
}
NEW = {h: NEW_IDS[i] for i, (h, _, _) in enumerate(NEW_PEOPLE)}
ID = {"mintbinder": HOST, **OLD, **NEW}


def _t(d: int, h: int, mi: int = 0) -> datetime:
    return datetime(2026, 12, d, h, mi, tzinfo=UTC)


# Назва івенту → (співорганізатори, хто ще йде, анонси: (автор, заголовок, текст, коли)).
PLAN: dict[str, tuple[list[str], list[str], list[tuple[str, str | None, str, datetime]]]] = {
    "League Cup practice: Standard": (
        ["ash.binder", "misty_holo", "lillie.binder"],
        ["oak_grades", "brock_pulls", "serena.tcg", "gary_mint", "iris.holo"],
        [
            (
                "mintbinder",
                "Deck check at 9:30",
                "Doors open at 9:00, first round starts at 10:00 sharp. Bring a printed or app decklist — "
                "we do a quick deck check before round one. Sleeves are mandatory.",
                _t(3, 18, 42),
            ),
            (
                "ash.binder",
                "Prize support is in",
                "Booster packs for every player who finishes all rounds, plus a sealed Elite Trainer Box for first "
                "place. Snacks and water on the side table.",
                _t(4, 16, 10),
            ),
            (
                "misty_holo",
                None,
                "Short on sleeves? We'll have a few spare packs at the entrance — ask at the desk.",
                _t(4, 20, 5),
            ),
        ],
    ),
    "Grading night: should I send it to PSA?": (
        ["oak_grades", "serena.tcg", "ash.binder"],
        ["misty_holo", "lillie.binder", "brock_pulls"],
        [
            (
                "oak_grades",
                "Bring a loupe if you have one",
                "We'll compare centering with a printed ruler and check corners under a lamp. Up to 10 cards each. "
                "Mintbinder shows raw vs PSA 9 vs PSA 10 prices on the big screen.",
                _t(4, 19, 30),
            ),
        ],
    ),
    "Kyiv Card Swap": (["oak_grades"], ["serena.tcg", "lillie.binder"], []),
    # Реальні івенти в США: лише «Going» і нейтральний анонс від команди.
    "New York Evolving TCG Show (Flushing)": ([], ["jessie.slabs", "iris.holo", "gary_mint", "james_pulls"], []),
    "The PokeDojo Night Show": ([], ["iris.holo", "jessie.slabs", "gary_mint"], []),
    "LA Card Show at SoFi Stadium": (
        [],
        ["james_pulls", "kiawe_tcg", "max.trades", "jessie.slabs", "dawn.collects"],
        [
            (
                "mintbinder",
                "Check the organizer's page before you go",
                "Card show schedules and ticket prices can change. The link to the organizer's page is at the end of "
                "the event description — check it on the day of the show.",
                _t(4, 22, 0),
            ),
        ],
    ),
    "Pokémon TCG League Challenge at Logan Arch": ([], ["dawn.collects", "max.trades", "cynthia_psa"], []),
    "Houston Trading Card Con": ([], ["cynthia_psa", "dawn.collects", "max.trades", "james_pulls"], []),
    "Front Row Card Show – Phoenix (Glendale)": ([], ["max.trades", "kiawe_tcg", "cynthia_psa"], []),
}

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
events = sa.table("events", sa.column("id", sa.Integer), sa.column("host_id", sa.String), sa.column("title", sa.String))
attendees = sa.table(
    "event_attendees",
    sa.column("event_id", sa.Integer),
    sa.column("user_id", sa.String),
    sa.column("status", sa.String),
    sa.column("created_at", sa.DateTime(timezone=True)),
    sa.column("updated_at", sa.DateTime(timezone=True)),
)
cohosts = sa.table(
    "event_cohosts",
    sa.column("event_id", sa.Integer),
    sa.column("user_id", sa.String),
    sa.column("created_at", sa.DateTime(timezone=True)),
)
announcements = sa.table(
    "event_announcements",
    sa.column("event_id", sa.Integer),
    sa.column("author_id", sa.String),
    sa.column("title", sa.String),
    sa.column("body", sa.String),
    sa.column("created_at", sa.DateTime(timezone=True)),
)


def upgrade() -> None:
    op.bulk_insert(
        users,
        [
            {"id": uid, "is_anonymous": False, "auth_provider": "demo", "created_at": SEEDED, "last_seen_at": SEEDED}
            for uid in NEW_IDS
        ],
    )
    op.bulk_insert(
        profiles,
        [
            {
                "user_id": NEW[handle],
                "handle": handle,
                "display_name": name,
                "city": city,
                "bio": "Demo profile",
                "created_at": SEEDED,
                "updated_at": SEEDED,
            }
            for handle, name, city in NEW_PEOPLE
        ],
    )

    conn = op.get_bind()
    for title, (co, going, news) in PLAN.items():
        # Якщо демо-івент уже видалили з проду — просто пропускаємо його.
        event_id = conn.execute(
            sa.select(events.c.id)
            .where(events.c.host_id == HOST, events.c.title == title)
            .order_by(events.c.id)
            .limit(1)
        ).scalar()
        if event_id is None:
            continue
        taken = set(conn.execute(sa.select(attendees.c.user_id).where(attendees.c.event_id == event_id)).scalars())
        # Співорганізатори теж «йдуть» — як і в сервісі.
        new_going = [ID[h] for h in dict.fromkeys(co + going) if ID[h] not in taken]
        if new_going:
            op.bulk_insert(
                attendees,
                [
                    {
                        "event_id": event_id,
                        "user_id": uid,
                        "status": "going",
                        "created_at": SEEDED,
                        "updated_at": SEEDED,
                    }
                    for uid in new_going
                ],
            )
        if co:
            op.bulk_insert(cohosts, [{"event_id": event_id, "user_id": ID[h], "created_at": SEEDED} for h in co])
        if news:
            op.bulk_insert(
                announcements,
                [
                    {"event_id": event_id, "author_id": ID[a], "title": title_, "body": body, "created_at": when}
                    for a, title_, body, when in news
                ],
            )


def downgrade() -> None:
    demo_ids = [HOST, *OLD.values()]
    op.execute(sa.delete(cohosts).where(cohosts.c.user_id.in_(demo_ids), cohosts.c.created_at == SEEDED))
    op.execute(sa.delete(announcements).where(announcements.c.author_id.in_(demo_ids)))
    op.execute(sa.delete(attendees).where(attendees.c.user_id.in_(demo_ids), attendees.c.created_at == SEEDED))
    # Нові профілі, їхні «Going», співорганізаторство й анонси — каскадом.
    op.execute(sa.delete(users).where(users.c.id.in_(NEW_IDS)))
