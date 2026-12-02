"""Івенти: стрічка, видимість, фільтри, карта, RSVP, запрошення, редагування."""

from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi.testclient import TestClient

ALICE = {"X-User-Id": "alice-account-0001"}
BOB = {"X-User-Id": "bob-account-0002"}
CAROL = {"X-User-Id": "carol-account-0003"}
PHONE = {"X-Device-Id": "3f1c2a9e-1111-4c2b-9d3e-0000000000bb"}

WARSAW = {"city": "Warsaw", "lat": 52.2297, "lng": 21.0122}
BERLIN = {"city": "Berlin", "lat": 52.52, "lng": 13.405}


def soon(days: float = 3) -> str:
    return (datetime.now(UTC) + timedelta(days=days)).isoformat()


def create(client: TestClient, headers: dict[str, str] = ALICE, **kw: Any) -> dict[str, Any]:
    body = {"title": "Trade night", "category": "trade_night", "starts_at": soon(), **WARSAW, **kw}
    r = client.post("/events", json=body, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


def befriend(client: TestClient, a: dict[str, str], a_handle: str, b: dict[str, str], b_handle: str) -> None:
    client.put("/me/profile", json={"handle": a_handle, "display_name": a_handle.title()}, headers=a)
    client.put("/me/profile", json={"handle": b_handle, "display_name": b_handle.title()}, headers=b)
    rid = client.post("/friends/requests", json={"handle": b_handle}, headers=a).json()["request_id"]
    assert client.post(f"/friends/requests/{rid}/accept", headers=b).status_code == 200


def titles(client: TestClient, headers: dict[str, str] | None = None, **params: Any) -> list[str]:
    r = client.get("/events", params=params, headers=headers or {})
    assert r.status_code == 200, r.text
    return [e["title"] for e in r.json()["items"]]


def test_create_event_host_is_going(client: TestClient) -> None:
    e = create(client, description="Bring binders", capacity=20, entry_fee=5)
    assert e["is_host"] is True
    assert e["my_status"] == "going"
    assert e["going_count"] == 1
    assert e["host"]["handle"].startswith("collector")  # профіль створився автоматично
    assert e["can_invite"] is True
    assert e["entry_fee"] == 5.0


def test_create_needs_account_and_valid_times(client: TestClient) -> None:
    body = {"title": "Meetup", "starts_at": soon(), **WARSAW}
    assert client.post("/events", json=body, headers=PHONE).json()["code"] == "account_required"
    late = {**body, "ends_at": soon(1)}  # кінець раніше за початок
    assert client.post("/events", json=late, headers=ALICE).status_code == 422
    naive = {**body, "starts_at": "2027-01-01T10:00:00"}  # без часової зони
    assert client.post("/events", json=naive, headers=ALICE).status_code == 422


def test_feed_is_public_and_upcoming_only(client: TestClient) -> None:
    create(client, title="Future swap")
    create(client, title="Old swap", starts_at=soon(-10))
    assert titles(client) == ["Future swap"]  # без входу, без минулих
    assert titles(client, PHONE) == ["Future swap"]


def test_feed_sorted_by_date_and_filters(client: TestClient) -> None:
    create(client, title="Later", starts_at=soon(10), category="tournament")
    create(client, title="Sooner", starts_at=soon(2))
    create(client, title="Berlin show", category="card_show", **BERLIN)

    assert titles(client)[:2] == ["Sooner", "Berlin show"]
    assert titles(client, city="warsaw") == ["Sooner", "Later"]
    assert titles(client, category=["tournament", "card_show"]) == ["Berlin show", "Later"]
    assert titles(client, q="BERLIN") == ["Berlin show"]
    # Видима частина карти навколо Берліна.
    assert titles(client, bbox="52.0,13.0,53.0,14.0") == ["Berlin show"]
    assert client.get("/events", params={"bbox": "1,2"}).status_code == 400

    cities = client.get("/events/cities").json()
    assert cities[0] == {"city": "Warsaw", "count": 2, "lat": 52.2297, "lng": 21.0122}
    assert cities[1]["city"] == "Berlin"


def test_visibility_friends_and_private(client: TestClient) -> None:
    befriend(client, ALICE, "alice", BOB, "bob")
    create(client, title="Friends only", visibility="friends")
    private = create(client, title="Secret", visibility="private")

    assert titles(client, BOB) == ["Friends only"]
    assert titles(client, CAROL) == []
    assert titles(client) == []
    assert client.get(f"/events/{private['id']}", headers=BOB).status_code == 404
    assert client.get(f"/events/{private['id']}", headers=ALICE).status_code == 200


def test_rsvp_flow_and_counts(client: TestClient) -> None:
    e = create(client)
    url = f"/events/{e['id']}/rsvp"
    r = client.put(url, json={"status": "going"}, headers=BOB)
    assert r.status_code == 200
    assert r.json()["going_count"] == 2
    assert r.json()["my_status"] == "going"
    assert len(r.json()["going"]) == 2

    r = client.put(url, json={"status": "interested"}, headers=BOB)
    assert (r.json()["going_count"], r.json()["interested_count"]) == (1, 1)
    r = client.put(url, json={"status": "none"}, headers=BOB)
    assert r.json()["my_status"] is None

    assert titles(client, BOB, scope="going") == []
    client.put(url, json={"status": "going"}, headers=BOB)
    assert titles(client, BOB, scope="going") == ["Trade night"]
    assert titles(client, ALICE, scope="hosting") == ["Trade night"]

    assert client.put(url, json={"status": "declined"}, headers=ALICE).status_code == 400  # хост завжди йде
    assert client.put(url, json={"status": "going"}, headers=PHONE).status_code == 403


def test_capacity_limit(client: TestClient) -> None:
    e = create(client, capacity=1)  # хост уже зайняв єдине місце
    r = client.put(f"/events/{e['id']}/rsvp", json={"status": "going"}, headers=BOB)
    assert r.status_code == 409
    assert r.json()["code"] == "event_full"
    assert client.put(f"/events/{e['id']}/rsvp", json={"status": "interested"}, headers=BOB).status_code == 200


def test_friends_going_shown_in_feed(client: TestClient) -> None:
    befriend(client, ALICE, "alice", BOB, "bob")
    e = create(client, headers=CAROL)
    client.put(f"/events/{e['id']}/rsvp", json={"status": "going"}, headers=BOB)
    item = client.get("/events", headers=ALICE).json()["items"][0]
    assert [f["handle"] for f in item["friends_going"]] == ["bob"]
    assert client.get("/events").json()["items"][0]["friends_going"] == []


def test_invite_friends(client: TestClient) -> None:
    befriend(client, ALICE, "alice", BOB, "bob")
    client.put("/me/profile", json={"handle": "carol", "display_name": "Carol"}, headers=CAROL)
    e = create(client, visibility="private")

    r = client.post(f"/events/{e['id']}/invites", json={"handles": ["bob", "carol", "bob"]}, headers=ALICE)
    assert r.json() == {"invited": 1, "skipped": ["carol"]}  # Carol — не друг

    # Запрошений бачить приватний івент і хто запросив.
    detail = client.get(f"/events/{e['id']}", headers=BOB).json()
    assert detail["my_status"] == "invited"
    assert detail["invited_by"]["handle"] == "alice"
    assert titles(client, BOB, scope="invited") == ["Trade night"]

    # Запрошує лише хост або той, хто йде.
    assert client.post(f"/events/{e['id']}/invites", json={"handles": ["alice"]}, headers=BOB).status_code == 403


def test_update_and_delete_only_by_host(client: TestClient) -> None:
    e = create(client)
    url = f"/events/{e['id']}"
    r = client.patch(url, json={"title": "Trade night #2", "cover": "gold"}, headers=ALICE)
    assert r.status_code == 200
    assert (r.json()["title"], r.json()["cover"]) == ("Trade night #2", "gold")

    assert client.patch(url, json={"title": "Hacked"}, headers=BOB).status_code == 403
    assert client.patch(url, json={"title": None}, headers=ALICE).status_code == 400
    assert client.patch(url, json={"ends_at": soon(-1)}, headers=ALICE).status_code == 400
    assert client.delete(url, headers=BOB).status_code == 403
    assert client.delete(url, headers=ALICE).status_code == 204
    assert client.get(url).status_code == 404


def test_public_profile_lists_hosted_events(client: TestClient) -> None:
    client.put("/me/profile", json={"handle": "alice", "display_name": "Alice"}, headers=ALICE)
    create(client, title="Alice's swap")
    create(client, headers=BOB, title="Bob's swap")
    hosting = client.get("/users/alice").json()["hosting"]
    assert [h["title"] for h in hosting] == ["Alice's swap"]
