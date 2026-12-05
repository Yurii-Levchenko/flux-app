"""Тестові акаунти для демо: у них можна увійти в застосунку (email + пароль) і перевірити івенти з різних ролей.

Що робить (повторний запуск безпечний):
1. Створює в Supabase Auth трьох користувачів tester1…3@mintbinder.test з уже підтвердженим email.
2. Входить під кожним і через API Flux ставить профіль (нік, ім'я, місто).
3. Робить їх друзями між собою.
4. tester1 організовує івент «Mintbinder demo trade night», tester2 і tester3 — співорганізатори (+ демо-профіль
   ash.binder → у «Hosts» четверо, ряд аватарок), tester1 і tester2 публікують анонси.
5. Реєструє всіх трьох («Going») на кілька реальних івентів — щоб було видно список Going і вкладку «Going».
6. Листування між ними: особистий чат tester1 ↔ tester2 і група всіх трьох (якщо там ще порожньо).
   Демо-чати з колекціонерами (ash.binder, lillie.binder…) вже є в усіх, хто мав акаунт на момент міграції
   c9e1a3b5d7f9; нові тестери отримають лише це листування.

Секрети — лише зі змінних середовища, у файли й лог не потрапляють. Пароль обираєш сам:

    cd api
    SUPABASE_SERVICE_ROLE_KEY=… DEMO_PASSWORD=… python scripts/demo_accounts.py

Необов'язково: SUPABASE_URL (за замовчуванням — проєкт Flux), API_URL (за замовчуванням — прод на Render).
"""

import os
import sys
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx

SUPABASE_URL = os.environ.get("SUPABASE_URL", "https://ahpuzmqmkfthwzfixodj.supabase.co").rstrip("/")
API_URL = os.environ.get("API_URL", "https://flux-api-6s2b.onrender.com").rstrip("/")

# (email, нік, ім'я, місто)
TESTERS = [
    ("tester1@mintbinder.test", "tester.one", "Tester One", "Warsaw"),
    ("tester2@mintbinder.test", "tester.two", "Tester Two", "Warsaw"),
    ("tester3@mintbinder.test", "tester.three", "Tester Three", "New York"),
]
DEMO_EVENT = "Mintbinder demo trade night"
# Реальні івенти, на які реєструються всі тестери (назви — з міграцій демо-даних).
GOING = [
    "League Cup practice: Standard",
    "Grading night: should I send it to PSA?",
    "New York Evolving TCG Show (Flushing)",
    "LA Card Show at SoFi Stadium",
]
ANNOUNCEMENTS = [
    (
        0,
        "Welcome!",
        "Thanks for joining the demo trade night. Bring your binder and a list of cards you're looking for — "
        "we'll scan prices together with Mintbinder.",
    ),
    (1, "Table layout", "Trading tables are on the left, the price-check screen is next to the bar."),
]


def need(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        sys.exit(f"Немає змінної середовища {name} — див. інструкцію на початку файлу.")
    return value


def create_user(admin: httpx.Client, email: str, password: str) -> None:
    r = admin.post("/auth/v1/admin/users", json={"email": email, "password": password, "email_confirm": True})
    if r.status_code in (200, 201):
        print(f"  створено {email}")
    elif r.status_code == 422 and "already" in r.text:
        print(f"  {email} уже є — пропускаю")
    else:
        sys.exit(f"Supabase не створив {email}: {r.status_code} {r.text[:200]}")


def sign_in(admin: httpx.Client, email: str, password: str) -> str:
    r = admin.post("/auth/v1/token", params={"grant_type": "password"}, json={"email": email, "password": password})
    if r.status_code != 200:
        sys.exit(f"Не вдалося увійти як {email}: {r.status_code} {r.text[:200]} (пароль змінювали?)")
    return str(r.json()["access_token"])


def api(token: str) -> httpx.Client:
    return httpx.Client(base_url=API_URL, headers={"Authorization": f"Bearer {token}"}, timeout=90)


def find_event(client: httpx.Client, title: str, scope: str = "all") -> dict[str, Any] | None:
    r = client.get("/events", params={"q": title, "scope": scope, "limit": 20})
    r.raise_for_status()
    return next((e for e in r.json()["items"] if e["title"] == title), None)


# (хто пише: індекс тестера, текст)
DIRECT = [
    (1, "Hey! Are you bringing the Japanese 151 binder to the trade night?"),
    (0, "Yes! Wigglytuff ex and Glimmora ex are in there 🙂"),
    (1, "Perfect, I'd love to swap for the Wigglytuff."),
]
GROUP_TITLE = "Trade night crew"
GROUP = [
    (0, "Doors open at 17:00 — I'll set up the tables."),
    (2, "I'll bring sleeves and a few spare top-loaders."),
    (1, "See you there! 🎉"),
]


def seed_chats(clients: list[httpx.Client]) -> None:
    """Повідомлення лише в порожні чати — повторний запуск нічого не дублює."""
    chat = clients[0].post("/chats", json={"handles": [TESTERS[1][1]]})
    chat.raise_for_status()
    direct_id = chat.json()["id"]
    if not clients[0].get(f"/chats/{direct_id}/messages").json()["items"]:
        for who, body in DIRECT:
            clients[who].post(f"/chats/{direct_id}/messages", json={"body": body}).raise_for_status()

    mine = clients[0].get("/chats").json()["items"]
    if not any(c["is_group"] and c["title"] == GROUP_TITLE for c in mine):
        group = clients[0].post("/chats", json={"handles": [TESTERS[1][1], TESTERS[2][1]], "title": GROUP_TITLE})
        group.raise_for_status()
        for who, body in GROUP:
            clients[who].post(f"/chats/{group.json()['id']}/messages", json={"body": body}).raise_for_status()


def main() -> None:
    key = need("SUPABASE_SERVICE_ROLE_KEY")
    password = need("DEMO_PASSWORD")
    admin = httpx.Client(base_url=SUPABASE_URL, headers={"apikey": key, "Authorization": f"Bearer {key}"}, timeout=30)

    print("Будимо API (безкоштовний Render, до хвилини)…")
    httpx.get(f"{API_URL}/health", timeout=120)

    print("1. Акаунти в Supabase")
    for email, *_ in TESTERS:
        create_user(admin, email, password)
    clients = [api(sign_in(admin, email, password)) for email, *_ in TESTERS]

    print("2. Профілі")
    for c, (_, handle, name, city) in zip(clients, TESTERS, strict=True):
        c.put("/me/profile", json={"handle": handle, "display_name": name, "city": city}).raise_for_status()

    print("3. Друзі")
    for i, a in enumerate(clients):
        for j in range(i + 1, len(clients)):
            a.post("/friends/requests", json={"handle": TESTERS[j][1]})  # уже друзі — API відповість помилкою, це ок
    for c in clients:
        for req in c.get("/friends").json()["incoming"]:
            c.post(f"/friends/requests/{req['id']}/accept")

    print("4. Демо-івент, співорганізатори, анонси")
    host = clients[0]
    event = find_event(host, DEMO_EVENT, scope="hosting")
    if event is None:
        start = (datetime.now(UTC) + timedelta(days=4)).replace(hour=17, minute=0, second=0, microsecond=0)
        r = host.post(
            "/events",
            json={
                "title": DEMO_EVENT,
                "description": "A test event for the Mintbinder demo: trade cards, check prices, meet collectors.",
                "category": "trade_night",
                "starts_at": start.isoformat(),
                "ends_at": (start + timedelta(hours=3)).isoformat(),
                "city": "Warsaw",
                "venue": "Board game café, Śródmieście",
                "address": "Koszykowa, Warszawa",
                "lat": 52.2226,
                "lng": 21.0118,
                "capacity": 40,
                "visibility": "public",
                "cover": "berry",
            },
        )
        r.raise_for_status()
        event = r.json()
    for handle in ("tester.two", "tester.three", "ash.binder"):
        host.post(f"/events/{event['id']}/cohosts", json={"handle": handle}).raise_for_status()
    existing = host.get(f"/events/{event['id']}/announcements").json()["items"]
    if not existing:
        for who, title, body in ANNOUNCEMENTS:
            r = clients[who].post(f"/events/{event['id']}/announcements", json={"title": title, "body": body})
            r.raise_for_status()

    print("5. Реєстрація на івенти")
    for title in GOING:
        found = find_event(host, title)
        if found is None:
            print(f"  не знайдено «{title}» — пропускаю")
            continue
        for c in clients:
            c.put(f"/events/{found['id']}/rsvp", json={"status": "going"})
        print(f"  Going: {title}")

    print("6. Чати")
    seed_chats(clients)

    print("\nГотово. Увійди в застосунку як tester1@mintbinder.test (організатор), tester2 (співорганізатор)")
    print("або tester3 (гість) з паролем, який ти задав.")


if __name__ == "__main__":
    main()
