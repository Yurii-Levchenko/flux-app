"""Перевірка access-токенів Supabase Auth.

OAuth (Google, Apple), email і анонімний вхід виконує застосунок через Supabase. Бекенд не бачить паролів
і OAuth-секретів — лише перевіряє підписаний JWT:

- алгоритм — з білого списку (жодного `none`, HS256 — лише якщо задано секрет);
- підпис — публічним ключем із JWKS проєкту (за `kid`) або секретом HS256;
- `exp`, `iat`, `iss` (наш проєкт), `aud` (`authenticated`), `sub` — обов'язкові;
- `role` має бути `authenticated`: ключі `anon` / `service_role` не є користувачами.

Якщо JWKS недоступний — 503 (fail closed), а не пропуск без перевірки.
"""

import logging
import time
from collections.abc import Callable
from typing import Any

import httpx
import jwt
from jwt import PyJWK

from app.auth.principal import USER_ID_PATTERN, Principal
from app.core.errors import AuthenticationError, ServiceUnavailableError

log = logging.getLogger("flux.auth")

ASYMMETRIC_ALGS = frozenset({"ES256", "RS256", "EdDSA"})
SYMMETRIC_ALGS = frozenset({"HS256"})
REQUIRED_CLAIMS = ("exp", "iat", "iss", "aud", "sub")
AUTHENTICATED_ROLE = "authenticated"
# Не частіше одного позапланового оновлення JWKS за цей час (захист від флуду невідомими kid).
JWKS_MIN_REFRESH_SECONDS = 30


class SupabaseJwtVerifier:
    def __init__(
        self,
        *,
        http: httpx.AsyncClient,
        jwks_url: str,
        issuer: str,
        audience: str,
        secret: str | None = None,
        leeway_seconds: int = 30,
        jwks_cache_seconds: int = 600,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._http = http
        self._jwks_url = jwks_url
        self._issuer = issuer
        self._audience = audience
        self._secret = secret
        self._leeway = leeway_seconds
        self._cache_seconds = jwks_cache_seconds
        self._clock = clock
        self._keys: dict[str, PyJWK] = {}
        self._fetched_at: float | None = None

    async def verify(self, token: str) -> Principal:
        try:
            header = jwt.get_unverified_header(token)
        except jwt.PyJWTError as e:
            raise AuthenticationError("malformed token") from e

        alg = header.get("alg")
        key: Any
        if alg in SYMMETRIC_ALGS and self._secret:
            key = self._secret
        elif alg in ASYMMETRIC_ALGS:
            key = await self._public_key(header.get("kid"))
        else:
            raise AuthenticationError(f"algorithm not allowed: {alg}")

        try:
            claims = jwt.decode(
                token,
                key,
                algorithms=[alg],
                audience=self._audience,
                issuer=self._issuer,
                leeway=self._leeway,
                options={"require": list(REQUIRED_CLAIMS)},
            )
        except jwt.ExpiredSignatureError as e:
            raise AuthenticationError("token expired") from e
        except jwt.PyJWTError as e:
            raise AuthenticationError(f"token rejected: {type(e).__name__}") from e

        return self._principal(claims)

    @staticmethod
    def _principal(claims: dict[str, Any]) -> Principal:
        if claims.get("role") != AUTHENTICATED_ROLE:
            raise AuthenticationError(f"role not allowed: {claims.get('role')}")
        sub = str(claims["sub"])
        if not USER_ID_PATTERN.fullmatch(sub):
            raise AuthenticationError("invalid subject")
        is_anonymous = bool(claims.get("is_anonymous", False))
        app_metadata = claims.get("app_metadata") or {}
        provider = "anonymous" if is_anonymous else app_metadata.get("provider")
        return Principal(user_id=sub, is_anonymous=is_anonymous, provider=provider)

    async def _public_key(self, kid: str | None) -> PyJWK:
        if not kid:
            raise AuthenticationError("missing kid")
        if self._is_stale():
            await self._refresh()
        if kid not in self._keys and self._can_refresh_early():
            await self._refresh()  # ключі могли щойно ротувати
        if kid not in self._keys:
            raise AuthenticationError("unknown kid")
        return self._keys[kid]

    def _is_stale(self) -> bool:
        return self._fetched_at is None or self._clock() - self._fetched_at >= self._cache_seconds

    def _can_refresh_early(self) -> bool:
        return self._fetched_at is None or self._clock() - self._fetched_at >= JWKS_MIN_REFRESH_SECONDS

    async def _refresh(self) -> None:
        try:
            resp = await self._http.get(self._jwks_url)
            resp.raise_for_status()
            jwks = resp.json()
        except (httpx.HTTPError, ValueError) as e:
            log.error("JWKS unavailable: %s", type(e).__name__)  # noqa: TRY400 — без стектрейсу в лог
            if self._keys:  # краще старі ключі, ніж відмова всім; повторимо спробу за JWKS_MIN_REFRESH_SECONDS
                self._fetched_at = self._clock() - self._cache_seconds + JWKS_MIN_REFRESH_SECONDS
                return
            raise ServiceUnavailableError("Сервіс входу тимчасово недоступний") from e

        keys: dict[str, PyJWK] = {}
        for jwk in jwks.get("keys", []):
            if jwk.get("kid") and jwk.get("alg") in ASYMMETRIC_ALGS:
                try:
                    keys[jwk["kid"]] = PyJWK(jwk)
                except jwt.PyJWTError:
                    log.warning("skipping unusable JWK kid=%s", jwk.get("kid"))
        self._keys = keys
        self._fetched_at = self._clock()
