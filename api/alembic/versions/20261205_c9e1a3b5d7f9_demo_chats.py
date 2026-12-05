"""Демо-листування для захисту: щоб у кожного, хто вже має акаунт, вкладка Chats не була порожня.

Кожному реальному профілю (не демо, не анонімному) — привітання від `mintbinder`, дві особисті розмови з демо-
колекціонерами й група «Warsaw traders». Пишуть лише демо-профілі: від імені справжніх людей нічого не вигадуємо.
Частина повідомлень непрочитана — видно значок на іконці чатів. Час — відносно моменту міграції (години й дні тому).
Профілі, створені після міграції, демо-чатів не отримують. Видалити: `alembic downgrade b8d0f2a4c6e8`.

Revision ID: c9e1a3b5d7f9
Revises: b8d0f2a4c6e8
Create Date: 2026-12-05 17:00:00
"""

from collections.abc import Sequence
from datetime import UTC, datetime, timedelta

import sqlalchemy as sa

from alembic import op

revision: str = "c9e1a3b5d7f9"
down_revision: str | Sequence[str] | None = "b8d0f2a4c6e8"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

HOST = "mintbinder-team"
DEMO = "demo-collector-"
# Демо-профілі з міграцій a1d3e5f7b9c0 і a7c9e1f3b5d7.
ID = {
    "mintbinder": HOST,
    "ash.binder": f"{DEMO}1",
    "misty_holo": f"{DEMO}2",
    "brock_pulls": f"{DEMO}4",
    "serena.tcg": f"{DEMO}5",
    "lillie.binder": f"{DEMO}12",
}
AUTHORS = list(ID.values())

# Розмова: (автор першого повідомлення = творець чату, назва групи або None, учасники-демо, повідомлення, скільки
# останніх повідомлень непрочитані). Повідомлення: (автор, хвилин тому, текст).
Message = tuple[str, int, str]
CHATS: list[tuple[str | None, list[str], list[Message], int]] = [
    (
        None,
        ["mintbinder"],
        [
            (
                "mintbinder",
                2 * 24 * 60,
                "Welcome to Mintbinder chats! Message any collector by @handle to arrange a trade or meet up at an "
                "event. Tip: tag cards as “For trade” — friends see the tags on your profile.",
            ),
        ],
        0,
    ),
    (
        None,
        ["ash.binder"],
        [
            ("ash.binder", 26 * 60, "Hey! Quick question — would you grade a Charizard ex SAR with tiny whitening on the back?"),
            ("ash.binder", 26 * 60 - 2, "Mintbinder says PSA 10 is ~3× raw, but below PSA 9 the fee eats most of it."),
            ("ash.binder", 25 * 60, "I'll bring it to the trade night, you can take a look 🙂"),
        ],
        0,
    ),
    (
        None,
        ["lillie.binder"],
        [
            (
                "lillie.binder",
                42,
                "Hi! I have a spare Japanese Lillie's Clefairy ex from Battle Partners (SV9 033) 🌙",
            ),
            ("lillie.binder", 40, "Up for a trade at the next trade night? I'm looking for Glimmora ex."),
        ],
        2,
    ),
    (
        "Warsaw traders",
        ["misty_holo", "brock_pulls", "serena.tcg", "lillie.binder", "ash.binder"],
        [
            ("misty_holo", 5 * 60, "Who's coming to the trade night this week?"),
            ("brock_pulls", 4 * 60 + 40, "Me! Bringing my binder of Paldea Evolved doubles."),
            ("serena.tcg", 3 * 60, "Count me in. Still hunting Japanese 151 cards — Wigglytuff ex especially."),
            ("lillie.binder", 2 * 60 + 15, "I have one! Will bring it 💫"),
            ("ash.binder", 20, "Table by the window is ours. See you there 🙌"),
        ],
        2,
    ),
]

users = sa.table(
    "users",
    sa.column("id", sa.String),
    sa.column("is_anonymous", sa.Boolean),
    sa.column("auth_provider", sa.String),
)
profiles = sa.table("profiles", sa.column("user_id", sa.String))
chats = sa.table(
    "chats",
    sa.column("id", sa.Integer),
    sa.column("is_group", sa.Boolean),
    sa.column("title", sa.String),
    sa.column("direct_key", sa.String),
    sa.column("created_by", sa.String),
    sa.column("created_at", sa.DateTime(timezone=True)),
    sa.column("last_message_at", sa.DateTime(timezone=True)),
)
members = sa.table(
    "chat_members",
    sa.column("chat_id", sa.Integer),
    sa.column("user_id", sa.String),
    sa.column("last_read_id", sa.Integer),
    sa.column("joined_at", sa.DateTime(timezone=True)),
)
messages = sa.table(
    "chat_messages",
    sa.column("id", sa.Integer),
    sa.column("chat_id", sa.Integer),
    sa.column("sender_id", sa.String),
    sa.column("body", sa.String),
    sa.column("created_at", sa.DateTime(timezone=True)),
)


def upgrade() -> None:
    conn = op.get_bind()
    # Без демо-профілів (видалені з бази) демо-чатів не робимо.
    present = set(conn.execute(sa.select(profiles.c.user_id).where(profiles.c.user_id.in_(AUTHORS))).scalars())
    if present != set(AUTHORS):
        return
    real = conn.execute(
        sa.select(profiles.c.user_id)
        .join(users, users.c.id == profiles.c.user_id)
        .where(
            users.c.is_anonymous.is_(False),
            sa.or_(users.c.auth_provider.is_(None), users.c.auth_provider != "demo"),
            profiles.c.user_id.not_in(AUTHORS),
            ~profiles.c.user_id.startswith(DEMO),
        )
        .order_by(profiles.c.user_id)
    ).scalars()
    now = datetime.now(UTC)
    for user_id in real:
        for title, people, msgs, unread in CHATS:
            _seed(conn, now, user_id, title, [ID[h] for h in people], msgs, unread)


def _seed(
    conn: sa.Connection,
    now: datetime,
    user_id: str,
    title: str | None,
    demo_ids: list[str],
    msgs: list[Message],
    unread: int,
) -> None:
    def ago(minutes: int) -> datetime:
        return now - timedelta(minutes=minutes)

    direct_key = None if title else "|".join(sorted((user_id, demo_ids[0])))
    if direct_key and conn.execute(sa.select(chats.c.id).where(chats.c.direct_key == direct_key)).first():
        return  # з цим демо-профілем людина вже листувалась — не чіпаємо
    started = ago(msgs[0][1] + 5)
    chat_id = conn.execute(
        sa.insert(chats)
        .values(
            is_group=title is not None,
            title=title,
            direct_key=direct_key,
            created_by=ID[msgs[0][0]],
            created_at=started,
            last_message_at=ago(msgs[-1][1]),
        )
        .returning(chats.c.id)
    ).scalar_one()
    ids = [
        conn.execute(
            sa.insert(messages)
            .values(chat_id=chat_id, sender_id=ID[author], body=body, created_at=ago(minutes))
            .returning(messages.c.id)
        ).scalar_one()
        for author, minutes, body in msgs
    ]
    read_upto = ids[-unread - 1] if unread < len(ids) else 0
    conn.execute(
        sa.insert(members),
        [
            {"chat_id": chat_id, "user_id": uid, "last_read_id": ids[-1], "joined_at": started}
            for uid in demo_ids
        ]
        + [{"chat_id": chat_id, "user_id": user_id, "last_read_id": read_upto, "joined_at": started}],
    )


def downgrade() -> None:
    # Демо-профілі самі чатів не створюють (під ними не можна увійти), тож усі їхні чати — з цієї міграції.
    demo_chats = sa.select(chats.c.id).where(chats.c.created_by.in_(AUTHORS)).scalar_subquery()
    op.execute(sa.delete(messages).where(messages.c.chat_id.in_(demo_chats)))
    op.execute(sa.delete(members).where(members.c.chat_id.in_(demo_chats)))
    op.execute(sa.delete(chats).where(chats.c.created_by.in_(AUTHORS)))
