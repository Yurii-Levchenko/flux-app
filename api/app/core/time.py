from datetime import UTC, datetime


def as_utc(dt: datetime) -> datetime:
    """SQLite повертає дату без часової зони; у нас усі дати — UTC."""
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def iso(dt: datetime) -> str:
    return as_utc(dt).isoformat(timespec="seconds")
