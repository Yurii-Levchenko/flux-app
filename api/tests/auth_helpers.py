"""Тестовий «Supabase»: власна пара ключів ES256, JWKS через httpx.MockTransport і видача токенів."""

import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

import httpx
import jwt
from cryptography.hazmat.primitives.asymmetric import ec
from jwt.algorithms import ECAlgorithm

SUPABASE_URL = "https://testproj.supabase.co"
ISSUER = f"{SUPABASE_URL}/auth/v1"
JWKS_URL = f"{ISSUER}/.well-known/jwks.json"
KID = "test-key-1"


@dataclass
class FakeSupabase:
    private_key: ec.EllipticCurvePrivateKey = field(default_factory=lambda: ec.generate_private_key(ec.SECP256R1()))
    kid: str = KID
    jwks_requests: int = 0
    jwks_down: bool = False
    extra_keys: list[dict[str, Any]] = field(default_factory=list)

    def jwks(self) -> dict[str, Any]:
        public = ECAlgorithm.to_jwk(self.private_key.public_key(), as_dict=True)
        return {"keys": [{**public, "kid": self.kid, "alg": "ES256", "use": "sig"}, *self.extra_keys]}

    def token(self, sub: str = "6f1c2a9e-1111-4c2b-9d3e-000000000001", **overrides: Any) -> str:
        now = int(time.time())
        claims: dict[str, Any] = {
            "sub": sub,
            "aud": "authenticated",
            "iss": ISSUER,
            "iat": now,
            "exp": now + 3600,
            "role": "authenticated",
            "is_anonymous": False,
            "app_metadata": {"provider": "google"},
        }
        headers = {"kid": overrides.pop("_kid", self.kid)}
        for key, value in overrides.items():
            if value is None:
                claims.pop(key, None)
            else:
                claims[key] = value
        return jwt.encode(claims, self.private_key, algorithm="ES256", headers=headers)

    def handler(self, fallback: Callable[[httpx.Request], httpx.Response] | None = None) -> httpx.MockTransport:
        def handle(request: httpx.Request) -> httpx.Response:
            if str(request.url) == JWKS_URL:
                self.jwks_requests += 1
                if self.jwks_down:
                    return httpx.Response(503)
                return httpx.Response(200, json=self.jwks())
            if fallback:
                return fallback(request)
            return httpx.Response(404)

        return httpx.MockTransport(handle)


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}
