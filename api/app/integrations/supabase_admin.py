"""Admin API Supabase Auth: видалити користувача разом з email і паролем (право на видалення, GDPR ст. 17).

Потрібен секретний ключ проєкту (`SUPABASE_SERVICE_ROLE_KEY`: service_role або sb_secret_…). Він лише в Render,
у застосунок не потрапляє. Без ключа бекенд видаляє тільки свої дані, а вхід у Supabase лишається.
"""

from urllib.parse import quote

import httpx

from app.core.errors import UpstreamError


class SupabaseAuthAdmin:
    def __init__(self, http: httpx.AsyncClient, supabase_url: str, secret_key: str) -> None:
        self._http = http
        self._url = supabase_url.rstrip("/") + "/auth/v1/admin/users/"
        self._headers = {"apikey": secret_key, "Authorization": f"Bearer {secret_key}"}

    async def delete_user(self, user_id: str) -> None:
        """Видалити користувача Supabase Auth. Уже видалений (404) — теж успіх: повторна спроба не падає."""
        try:
            resp = await self._http.delete(self._url + quote(user_id, safe=""), headers=self._headers)
        except httpx.HTTPError as e:
            raise UpstreamError("Сервіс входу недоступний, акаунт не видалено. Спробуй ще раз") from e
        if resp.status_code == httpx.codes.NOT_FOUND:
            return
        if resp.is_error:
            raise UpstreamError(f"Сервіс входу не видалив акаунт ({resp.status_code}). Спробуй ще раз")
