"""Перевірка JWT Supabase: типові атаки на токени мають отримати 401, а збій JWKS — 503 (fail closed)."""

import base64
import hashlib
import hmac
import json
import time

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives import serialization

from app.auth.supabase import SupabaseJwtVerifier
from app.core.errors import AuthenticationError, ServiceUnavailableError
from tests.auth_helpers import ISSUER, JWKS_URL, FakeSupabase

pytestmark = pytest.mark.anyio
SECRET = "super-secret-hs256-key-at-least-32-bytes!"


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def make_verifier(fake: FakeSupabase, secret: str | None = None, clock: Clock | None = None) -> SupabaseJwtVerifier:
    return SupabaseJwtVerifier(
        http=httpx.AsyncClient(transport=fake.handler()),
        jwks_url=JWKS_URL,
        issuer=ISSUER,
        audience="authenticated",
        secret=secret,
        clock=clock or Clock(),
    )


def unsigned(claims: dict[str, object], alg: str = "none") -> str:
    def b64(obj: dict[str, object]) -> str:
        return base64.urlsafe_b64encode(json.dumps(obj).encode()).rstrip(b"=").decode()

    return f"{b64({'alg': alg, 'typ': 'JWT', 'kid': 'test-key-1'})}.{b64(claims)}."


@pytest.fixture
def fake() -> FakeSupabase:
    return FakeSupabase()


async def test_valid_token(fake: FakeSupabase) -> None:
    principal = await make_verifier(fake).verify(fake.token())
    assert principal.user_id == "6f1c2a9e-1111-4c2b-9d3e-000000000001"
    assert (principal.is_anonymous, principal.provider) == (False, "google")


async def test_anonymous_sign_in(fake: FakeSupabase) -> None:
    principal = await make_verifier(fake).verify(fake.token(is_anonymous=True, app_metadata={}))
    assert (principal.is_anonymous, principal.provider) == (True, "anonymous")


async def test_jwks_cached(fake: FakeSupabase) -> None:
    verifier = make_verifier(fake)
    for _ in range(5):
        await verifier.verify(fake.token())
    assert fake.jwks_requests == 1


@pytest.mark.parametrize(
    ("overrides", "reason"),
    [
        ({"exp": int(time.time()) - 3600}, "token expired"),
        ({"aud": "anon"}, "InvalidAudienceError"),
        ({"iss": "https://evil.supabase.co/auth/v1"}, "InvalidIssuerError"),
        ({"role": "anon"}, "role not allowed"),
        ({"role": "service_role"}, "role not allowed"),
        ({"sub": None}, "MissingRequiredClaimError"),
        ({"exp": None}, "MissingRequiredClaimError"),
        ({"iat": None}, "MissingRequiredClaimError"),
        ({"sub": "../../etc/passwd"}, "invalid subject"),
        ({"iat": int(time.time()) + 3600}, "ImmatureSignatureError"),
    ],
)
async def test_rejected_claims(fake: FakeSupabase, overrides: dict[str, object], reason: str) -> None:
    with pytest.raises(AuthenticationError) as exc:
        await make_verifier(fake).verify(fake.token(**overrides))
    assert reason in exc.value.reason
    assert exc.value.status_code == 401


async def test_signature_from_other_key_rejected(fake: FakeSupabase) -> None:
    attacker = FakeSupabase()  # власний ключ, той самий kid
    with pytest.raises(AuthenticationError) as exc:
        await make_verifier(fake).verify(attacker.token())
    assert "InvalidSignatureError" in exc.value.reason


async def test_tampered_payload_rejected(fake: FakeSupabase) -> None:
    header, _, signature = fake.token().split(".")
    forged = base64.urlsafe_b64encode(json.dumps({"sub": "someone-else-0001"}).encode()).rstrip(b"=").decode()
    with pytest.raises(AuthenticationError):
        await make_verifier(fake).verify(f"{header}.{forged}.{signature}")


async def test_alg_none_rejected(fake: FakeSupabase) -> None:
    with pytest.raises(AuthenticationError) as exc:
        await make_verifier(fake).verify(unsigned({"sub": "user-00001", "role": "authenticated"}))
    assert "algorithm not allowed" in exc.value.reason


async def test_key_confusion_hs256_with_public_key_rejected(fake: FakeSupabase) -> None:
    """Класична атака: підписати HS256 публічним ключем. Без секрету HS256 не приймаємо взагалі."""
    public_pem = fake.private_key.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    _, payload, _ = fake.token().split(".")
    header = base64.urlsafe_b64encode(json.dumps({"alg": "HS256", "kid": fake.kid}).encode()).rstrip(b"=").decode()
    mac = hmac.new(public_pem, f"{header}.{payload}".encode(), hashlib.sha256).digest()
    forged = f"{header}.{payload}.{base64.urlsafe_b64encode(mac).rstrip(b'=').decode()}"
    with pytest.raises(AuthenticationError) as exc:
        await make_verifier(fake).verify(forged)
    assert "algorithm not allowed" in exc.value.reason


async def test_hs256_with_configured_secret(fake: FakeSupabase) -> None:
    claims = jwt.decode(fake.token(), options={"verify_signature": False})
    token = jwt.encode(claims, SECRET, algorithm="HS256")
    principal = await make_verifier(fake, secret=SECRET).verify(token)
    assert principal.provider == "google"
    with pytest.raises(AuthenticationError):
        await make_verifier(fake, secret=SECRET).verify(
            jwt.encode(claims, "wrong-secret-wrong-secret-wrong!", algorithm="HS256")
        )


async def test_malformed_token(fake: FakeSupabase) -> None:
    with pytest.raises(AuthenticationError) as exc:
        await make_verifier(fake).verify("not-a-jwt")
    assert exc.value.reason == "malformed token"


async def test_missing_and_unknown_kid(fake: FakeSupabase) -> None:
    verifier = make_verifier(fake)
    with pytest.raises(AuthenticationError) as missing:
        await verifier.verify(jwt.encode({"sub": "x"}, fake.private_key, algorithm="ES256"))
    assert missing.value.reason == "missing kid"
    with pytest.raises(AuthenticationError) as exc:
        await verifier.verify(fake.token(_kid="rotated-away"))
    assert exc.value.reason == "unknown kid"


async def test_key_rotation_picked_up(fake: FakeSupabase) -> None:
    clock = Clock()
    verifier = make_verifier(fake, clock=clock)
    await verifier.verify(fake.token())
    new_key = FakeSupabase(kid="test-key-2")
    fake.extra_keys = new_key.jwks()["keys"]
    clock.now += 31  # дозволене позапланове оновлення
    assert (await verifier.verify(new_key.token())).user_id
    assert fake.jwks_requests == 2


async def test_unknown_kid_flood_does_not_hammer_jwks(fake: FakeSupabase) -> None:
    verifier = make_verifier(fake)
    await verifier.verify(fake.token())
    for _ in range(10):
        with pytest.raises(AuthenticationError):
            await verifier.verify(fake.token(_kid="random-kid"))
    assert fake.jwks_requests == 1


async def test_jwks_down_without_cache_fails_closed(fake: FakeSupabase) -> None:
    fake.jwks_down = True
    with pytest.raises(ServiceUnavailableError):
        await make_verifier(fake).verify(fake.token())


async def test_jwks_down_with_cache_keeps_working(fake: FakeSupabase) -> None:
    clock = Clock()
    verifier = make_verifier(fake, clock=clock)
    await verifier.verify(fake.token())
    fake.jwks_down = True
    clock.now += 601  # кеш застарів
    assert (await verifier.verify(fake.token())).user_id
    assert (await verifier.verify(fake.token())).user_id
    assert fake.jwks_requests == 2  # повторна спроба — не на кожен запит


async def test_unusable_jwks_entries_skipped(fake: FakeSupabase) -> None:
    fake.extra_keys = [{"kid": "broken", "alg": "ES256", "kty": "EC"}, {"kid": "hs", "alg": "HS256", "kty": "oct"}]
    assert (await make_verifier(fake).verify(fake.token())).user_id
