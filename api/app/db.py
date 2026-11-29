"""SQLite для портфелів. Один файл, без окремого сервера — достатньо для MVP і демо.

Перехід на Supabase (Postgres) пізніше: схема та сама, змінюється лише цей модуль.
"""
import sqlite3
from contextlib import contextmanager
from typing import Iterator

from app.config import settings

SCHEMA = """
CREATE TABLE IF NOT EXISTS portfolio_items (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id        TEXT    NOT NULL,
    card_id        TEXT    NOT NULL,
    name           TEXT    NOT NULL,
    set_name       TEXT,
    image          TEXT,
    quantity       INTEGER NOT NULL DEFAULT 1,
    purchase_price REAL,
    condition      TEXT    NOT NULL DEFAULT 'raw',
    grade_company  TEXT,
    grade          TEXT,
    variant        TEXT,
    added_at       TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_portfolio_user ON portfolio_items(user_id);
"""


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(settings.database_path)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init() -> None:
    with connect() as conn:
        conn.executescript(SCHEMA)
