"""Співорганізатори й анонси івентів (Blast у Luma)."""

from typing import Any

from fastapi.testclient import TestClient

from tests.api.test_events import ALICE, BOB, CAROL, PHONE, create

DAVE = {"X-User-Id": "dave-account-0004"}


def profile(client: TestClient, headers: dict[str, str], handle: str) -> None:
    r = client.put("/me/profile", json={"handle": handle, "display_name": handle.title()}, headers=headers)
    assert r.status_code == 200, r.text


def detail(client: TestClient, event_id: int, headers: dict[str, str] | None = None) -> dict[str, Any]:
    r = client.get(f"/events/{event_id}", headers=headers or {})
    assert r.status_code == 200, r.text
    return r.json()


def announce(client: TestClient, event_id: int, headers: dict[str, str], **body: Any) -> Any:
    return client.post(f"/events/{event_id}/announcements", json={"body": "See you!", **body}, headers=headers)


def test_cohosts_listed_after_host_and_going(client: TestClient) -> None:
    profile(client, ALICE, "alice")
    profile(client, BOB, "bob")
    profile(client, CAROL, "carol")
    e = create(client)
    assert [h["handle"] for h in e["hosts"]] == ["alice"]
    assert e["can_announce"] is True

    r = client.post(f"/events/{e['id']}/cohosts", json={"handle": "@Bob"}, headers=ALICE)
    assert r.status_code == 200, r.text
    client.post(f"/events/{e['id']}/cohosts", json={"handle": "carol"}, headers=ALICE)
    client.post(f"/events/{e['id']}/cohosts", json={"handle": "bob"}, headers=ALICE)  # повторно — без дубля
    d = detail(client, e["id"], BOB)
    assert [h["handle"] for h in d["hosts"]] == ["alice", "bob", "carol"]
    assert d["going_count"] == 3  # співорганізатори автоматично йдуть
    assert d["can_announce"] is True
    assert d["is_host"] is False

    # Прибрати може лише хост; невідомий нік — без помилки.
    assert client.delete(f"/events/{e['id']}/cohosts/carol", headers=BOB).status_code == 403
    assert client.delete(f"/events/{e['id']}/cohosts/nobody", headers=ALICE).status_code == 200
    d = client.delete(f"/events/{e['id']}/cohosts/@Carol", headers=ALICE).json()
    assert [h["handle"] for h in d["hosts"]] == ["alice", "bob"]


def test_cohost_errors(client: TestClient) -> None:
    profile(client, ALICE, "alice")
    profile(client, BOB, "bob")
    e = create(client)
    url = f"/events/{e['id']}/cohosts"
    assert client.post(url, json={"handle": "ghost"}, headers=ALICE).status_code == 404
    assert client.post(url, json={"handle": "alice"}, headers=ALICE).status_code == 400
    assert client.post(url, json={"handle": "alice"}, headers=BOB).status_code == 403
    assert client.post(url, json={"handle": "bob"}, headers=PHONE).json()["code"] == "account_required"


def test_cohost_sees_private_event(client: TestClient) -> None:
    profile(client, ALICE, "alice")
    profile(client, BOB, "bob")
    e = create(client, visibility="private")
    client.post(f"/events/{e['id']}/cohosts", json={"handle": "bob"}, headers=ALICE)
    # Навіть якщо співорганізатор відмовився йти, він бачить свій івент.
    client.put(f"/events/{e['id']}/rsvp", json={"status": "none"}, headers=BOB)
    assert detail(client, e["id"], BOB)["can_announce"] is True


def test_organizers_post_announcements_guests_read(client: TestClient) -> None:
    profile(client, ALICE, "alice")
    profile(client, BOB, "bob")
    e = create(client)
    client.post(f"/events/{e['id']}/cohosts", json={"handle": "bob"}, headers=ALICE)

    r = announce(client, e["id"], ALICE, title="  Bring   binders ", body="  Doors at 6 PM.\n\nSee you!  ")
    assert r.status_code == 201, r.text
    a = r.json()
    assert a["title"] == "Bring binders"
    assert a["body"] == "Doors at 6 PM.\n\nSee you!"
    assert a["author"]["handle"] == "alice"
    assert a["can_delete"] is True
    assert announce(client, e["id"], BOB, title="").status_code == 201  # співорганізатор теж може

    # Гість і людина без акаунта не можуть, порожній текст — ні.
    assert announce(client, e["id"], CAROL).status_code == 403
    assert announce(client, e["id"], PHONE).json()["code"] == "account_required"
    assert announce(client, e["id"], ALICE, body="   ").status_code == 422

    d = detail(client, e["id"])  # без входу
    assert d["announcements_count"] == 2
    assert [x["author"]["handle"] for x in d["announcements"]] == ["bob", "alice"]  # новіші першими
    assert d["announcements"][0]["title"] is None
    assert d["can_announce"] is False
    assert all(x["can_delete"] is False for x in d["announcements"])


def test_preview_shows_three_and_full_list(client: TestClient) -> None:
    e = create(client)
    for i in range(5):
        announce(client, e["id"], ALICE, body=f"News {i}")
    d = detail(client, e["id"], CAROL)
    assert d["announcements_count"] == 5
    assert [x["body"] for x in d["announcements"]] == ["News 4", "News 3", "News 2"]
    items = client.get(f"/events/{e['id']}/announcements").json()["items"]
    assert len(items) == 5


def test_delete_announcement_rules(client: TestClient) -> None:
    profile(client, ALICE, "alice")
    profile(client, BOB, "bob")
    e = create(client)
    client.post(f"/events/{e['id']}/cohosts", json={"handle": "bob"}, headers=ALICE)
    by_bob = announce(client, e["id"], BOB).json()
    by_alice = announce(client, e["id"], ALICE).json()
    url = f"/events/{e['id']}/announcements"

    assert client.delete(f"{url}/{by_alice['id']}", headers=BOB).status_code == 403  # чужий анонс
    assert client.delete(f"{url}/{by_bob['id']}", headers=CAROL).status_code == 403
    assert client.delete(f"{url}/{by_bob['id']}", headers=ALICE).status_code == 204  # хост може будь-який
    assert client.delete(f"{url}/{by_alice['id']}", headers=ALICE).status_code == 204
    assert client.delete(f"{url}/{by_alice['id']}", headers=ALICE).status_code == 404
    assert client.get(url).json()["items"] == []


def test_private_event_announcements_hidden(client: TestClient) -> None:
    e = create(client, visibility="private")
    announce(client, e["id"], ALICE)
    assert client.get(f"/events/{e['id']}/announcements", headers=DAVE).status_code == 404
    assert announce(client, e["id"], DAVE).status_code == 404
    assert client.delete(f"/events/{e['id']}/announcements/1", headers=DAVE).status_code == 404
