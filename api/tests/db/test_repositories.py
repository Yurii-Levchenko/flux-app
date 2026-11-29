"""Репозиторії на справжній БД (SQLite або Postgres у CI)."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.principal import Principal
from app.core.time import as_utc
from app.db.models import PortfolioItem, ScanLog, User
from app.repositories.portfolio import PortfolioRepository
from app.repositories.scans import ScanLogRepository
from app.repositories.users import UserRepository

pytestmark = pytest.mark.anyio
NOW = datetime(2026, 11, 29, 12, 0, tzinfo=UTC)


async def make_user(session: AsyncSession, user_id: str = "user-0001") -> str:
    await UserRepository(session).touch(Principal(user_id))
    return user_id


class TestUsers:
    async def test_touch_creates_then_updates(self, session: AsyncSession) -> None:
        repo = UserRepository(session)
        created = await repo.touch(Principal("device-1234", is_anonymous=True, provider="anonymous"), now=NOW)
        assert (created.is_anonymous, created.auth_provider) == (True, "anonymous")

        # Протягом 5 хвилин last_seen не перезаписується (менше записів у БД).
        same = await repo.touch(
            Principal("device-1234", is_anonymous=True, provider="anonymous"), now=NOW + timedelta(minutes=1)
        )
        assert as_utc(same.last_seen_at) == NOW

        # Користувач прив'язав Google: тип входу оновлюється одразу.
        linked = await repo.touch(Principal("device-1234", provider="google"), now=NOW + timedelta(minutes=2))
        assert (linked.is_anonymous, linked.auth_provider) == (False, "google")

        later = await repo.touch(Principal("device-1234", provider="google"), now=NOW + timedelta(minutes=10))
        assert as_utc(later.last_seen_at) == NOW + timedelta(minutes=10)

    async def test_delete_cascades_portfolio_and_anonymizes_scans(self, session: AsyncSession) -> None:
        user_id = await make_user(session, "deleted-0001")
        await PortfolioRepository(session).add(PortfolioItem(user_id=user_id, card_id="x", name="x"))
        await ScanLogRepository(session).add(ScanLog(user_id=user_id, name="Pikachu"))
        assert await UserRepository(session).delete(user_id)
        session.expunge_all()
        assert await PortfolioRepository(session).list_for_user(user_id) == []
        assert await ScanLogRepository(session).list_for_user(user_id) == []
        orphan = (await session.scalars(select(ScanLog).where(ScanLog.name == "Pikachu"))).one()
        assert orphan.user_id is None  # статистика лишається, людина — ні
        assert not await UserRepository(session).delete(user_id)

    async def test_concurrent_create_returns_existing(
        self, session: AsyncSession, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """Імітуємо гонку: get() не бачить користувача, а commit() падає, бо його вже створив інший запит."""
        await make_user(session, "racer-0001")
        repo = UserRepository(session)
        real_get = session.get
        calls = 0

        async def first_miss(model, key, **kw):  # type: ignore[no-untyped-def]
            nonlocal calls
            calls += 1
            return None if calls == 1 else await real_get(model, key, **kw)

        monkeypatch.setattr(session, "get", first_miss)
        session.expunge_all()
        user = await repo.touch(Principal("racer-0001"))
        assert user.id == "racer-0001"

    async def test_integrity_error_without_existing_user_is_raised(
        self, session: AsyncSession, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        async def always_none(*_, **__):  # type: ignore[no-untyped-def]
            return None

        async def failing_commit() -> None:
            raise IntegrityError("insert", {}, Exception("boom"))

        monkeypatch.setattr(session, "get", always_none)
        monkeypatch.setattr(session, "commit", failing_commit)
        with pytest.raises(IntegrityError):
            await UserRepository(session).touch(Principal("ghost-0001"))


class TestPortfolio:
    async def test_crud_and_ownership(self, session: AsyncSession) -> None:
        owner = await make_user(session, "owner-0001")
        other = await make_user(session, "other-0001")
        repo = PortfolioRepository(session)

        item = await repo.add(PortfolioItem(user_id=owner, card_id="base1-4", name="Charizard", purchase_price=12.35))
        assert item.id is not None
        assert item.purchase_price == pytest.approx(12.35)

        assert await repo.get(owner, item.id) is not None
        assert await repo.get(other, item.id) is None
        assert await repo.get(owner, 999_999) is None

        updated = await repo.update(item, {"quantity": 4, "grade": "10"})
        assert (updated.quantity, updated.grade) == (4, "10")

        assert not await repo.remove(other, item.id)
        assert await repo.remove(owner, item.id)
        assert await repo.list_for_user(owner) == []

    async def test_list_newest_first(self, session: AsyncSession) -> None:
        owner = await make_user(session)
        repo = PortfolioRepository(session)
        for i, card in enumerate(["a", "b", "c"]):
            await repo.add(PortfolioItem(user_id=owner, card_id=card, name=card, created_at=NOW + timedelta(minutes=i)))
        assert [i.card_id for i in await repo.list_for_user(owner)] == ["c", "b", "a"]

    async def test_quantity_constraint(self, session: AsyncSession) -> None:
        owner = await make_user(session)
        with pytest.raises(IntegrityError):
            await PortfolioRepository(session).add(PortfolioItem(user_id=owner, card_id="x", name="x", quantity=0))

    async def test_items_deleted_with_user(self, session: AsyncSession) -> None:
        owner = await make_user(session, "leaver-0001")
        repo = PortfolioRepository(session)
        await repo.add(PortfolioItem(user_id=owner, card_id="x", name="x"))
        user = await session.get(User, owner)
        await session.delete(user)
        await session.commit()
        assert await repo.list_for_user(owner) == []


class TestScanLogs:
    async def test_billable_count_rules(self, session: AsyncSession) -> None:
        user = await make_user(session)
        repo = ScanLogRepository(session)
        month = NOW.replace(day=1, hour=0)
        for log in [
            ScanLog(user_id=user, created_at=NOW),  # рахується
            ScanLog(user_id=user, created_at=NOW, mock=True),  # тестовий
            ScanLog(user_id=user, created_at=NOW, success=False),  # невдалий
            ScanLog(user_id=user, created_at=month - timedelta(seconds=1)),  # минулий місяць
            ScanLog(user_id=None, created_at=NOW),  # анонімний
        ]:
            await repo.add(log)
        assert await repo.count_billable_since(user, month) == 1

    async def test_cost_summary(self, session: AsyncSession) -> None:
        repo = ScanLogRepository(session)
        for cost, tokens in [(0.01, 1000), (0.03, 3000)]:
            await repo.add(ScanLog(model="m1", cost_usd=cost, input_tokens=tokens, output_tokens=100, duration_ms=900))
        await repo.add(ScanLog(model="m1", mock=True, cost_usd=5))
        await repo.add(ScanLog(model="m2", input_tokens=10, output_tokens=1))  # без цін → вартість невідома

        rows = {r.model: r for r in await repo.cost_summary()}
        assert rows["m1"].scans == 2
        assert rows["m1"].avg_cost_usd == pytest.approx(0.02)
        assert rows["m1"].total_cost_usd == pytest.approx(0.04)
        assert rows["m1"].avg_input_tokens == pytest.approx(2000)
        assert rows["m2"].avg_cost_usd is None
        assert await repo.cost_summary(since=datetime.now(UTC) + timedelta(days=1)) == []


class TestAccountService:
    async def test_missing_user(self, session: AsyncSession) -> None:
        from app.core.errors import NotFoundError
        from app.services.account import AccountService

        service = AccountService(UserRepository(session), PortfolioRepository(session), ScanLogRepository(session))
        with pytest.raises(NotFoundError):
            await service.me("nobody-0001")
        with pytest.raises(NotFoundError):
            await service.delete("nobody-0001")


class TestRetention:
    async def test_anonymize_older_than(self, session: AsyncSession) -> None:
        user = await make_user(session, "retained-0001")
        repo = ScanLogRepository(session)
        await repo.add(ScanLog(user_id=user, name="old", created_at=NOW - timedelta(days=400)))
        await repo.add(ScanLog(user_id=user, name="new", created_at=NOW - timedelta(days=10)))
        assert await repo.anonymize_older_than(NOW - timedelta(days=365)) == 1
        session.expunge_all()
        assert [s.name for s in await repo.list_for_user(user)] == ["new"]


def test_retention_script(capsys: pytest.CaptureFixture[str]) -> None:
    from app.scripts import retention

    retention.main(["--days", "30"])
    assert "старших за 30 дн." in capsys.readouterr().out
