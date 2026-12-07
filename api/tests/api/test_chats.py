"""Чати: особисті й групові, повідомлення, непрочитані, доступ."""

from typing import Any

from fastapi.testclient import TestClient

from tests.api.test_event_announcements import DAVE, profile
from tests.api.test_events import ALICE, BOB, CAROL, PHONE


def people(client: TestClient) -> None:
    profile(client, ALICE, "alice")
    profile(client, BOB, "bob")
    profile(client, CAROL, "carol")


def new_chat(client: TestClient, headers: dict[str, str], *handles: str, title: str | None = None) -> dict[str, Any]:
    r = client.post("/chats", json={"handles": list(handles), "title": title}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def send(client: TestClient, chat_id: int, headers: dict[str, str], body: str) -> dict[str, Any]:
    r = client.post(f"/chats/{chat_id}/messages", json={"body": body}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


def test_direct_chat_is_reused_and_needs_messages_to_show(client: TestClient) -> None:
    people(client)
    chat = new_chat(client, ALICE, "@Bob")
    assert chat["is_group"] is False
    assert chat["title"] == "Bob"
    assert [m["handle"] for m in chat["members"]] == ["bob"]
    assert new_chat(client, ALICE, "bob")["id"] == chat["id"]
    assert new_chat(client, BOB, "alice")["id"] == chat["id"]  # той самий чат з іншого боку

    # Порожній чат видно лише тому, хто його створив.
    assert [c["id"] for c in client.get("/chats", headers=ALICE).json()["items"]] == [chat["id"]]
    assert client.get("/chats", headers=CAROL).json() == {"items": [], "unread_total": 0}


def test_messages_unread_and_read(client: TestClient) -> None:
    people(client)
    chat = new_chat(client, ALICE, "bob")
    m1 = send(client, chat["id"], ALICE, "  Hi! Trading Charizard?  ")
    assert m1["body"] == "Hi! Trading Charizard?"
    assert m1["mine"] is True
    assert m1["sender"]["handle"] == "alice"
    send(client, chat["id"], ALICE, "PSA 9")

    listing = client.get("/chats", headers=BOB).json()
    assert listing["unread_total"] == 2
    item = listing["items"][0]
    assert item["title"] == "Alice"
    assert item["unread"] == 2
    assert item["last_message"]["body"] == "PSA 9"
    assert item["last_message"]["mine"] is False
    assert client.get("/chats/unread", headers=BOB).json() == {"unread": 2}
    assert client.get("/chats/unread", headers=ALICE).json() == {"unread": 0}  # свої не рахуються

    page = client.get(f"/chats/{chat['id']}/messages", headers=BOB).json()
    assert [m["body"] for m in page["items"]] == ["Hi! Trading Charizard?", "PSA 9"]
    assert page["has_more"] is False
    assert client.post(f"/chats/{chat['id']}/read", headers=BOB).status_code == 204
    assert client.get("/chats/unread", headers=BOB).json() == {"unread": 0}

    # Відповідь Боба: у нього прочитано, в Аліси — 1 нове. Опитування after_id віддає лише нове.
    send(client, chat["id"], BOB, "Deal")
    assert client.get(f"/chats/{chat['id']}", headers=ALICE).json()["unread"] == 1
    newer = client.get(f"/chats/{chat['id']}/messages", params={"after_id": m1["id"] + 1}, headers=ALICE).json()
    assert [m["body"] for m in newer["items"]] == ["Deal"]


def test_paging_older_messages(client: TestClient) -> None:
    people(client)
    chat = new_chat(client, ALICE, "bob")
    ids = [send(client, chat["id"], ALICE, f"m{i}")["id"] for i in range(5)]
    url = f"/chats/{chat['id']}/messages"
    last = client.get(url, params={"limit": 2}, headers=BOB).json()
    assert [m["body"] for m in last["items"]] == ["m3", "m4"]
    assert last["has_more"] is True
    older = client.get(url, params={"limit": 2, "before_id": ids[3]}, headers=BOB).json()
    assert [m["body"] for m in older["items"]] == ["m1", "m2"]


def test_group_chat(client: TestClient) -> None:
    people(client)
    group = new_chat(client, ALICE, "bob", "carol", "bob")
    assert group["is_group"] is True
    assert group["title"] == "Bob, Carol"
    named = new_chat(client, ALICE, "bob", title="  Warsaw   traders ")
    assert named["is_group"] is True
    assert named["title"] == "Warsaw traders"
    assert named["id"] != group["id"]

    send(client, group["id"], CAROL, "Hello group")
    assert client.get("/chats", headers=BOB).json()["unread_total"] == 1
    assert [m["handle"] for m in client.get(f"/chats/{group['id']}", headers=CAROL).json()["members"]] == [
        "alice",
        "bob",
    ]

    # Вийти можна з групи; останній, хто вийшов, видаляє чат.
    for who in (ALICE, BOB, CAROL):
        assert client.post(f"/chats/{group['id']}/leave", headers=who).status_code == 204
    assert client.get(f"/chats/{group['id']}", headers=ALICE).status_code == 404


def test_errors_and_access(client: TestClient) -> None:
    people(client)
    assert client.post("/chats", json={"handles": ["ghost"]}, headers=ALICE).status_code == 404
    assert client.post("/chats", json={"handles": ["alice"]}, headers=ALICE).status_code == 400
    assert client.post("/chats", json={"handles": []}, headers=ALICE).status_code == 422
    assert client.post("/chats", json={"handles": ["bob"]}, headers=PHONE).json()["code"] == "account_required"
    assert client.get("/chats", headers=PHONE).status_code == 403

    chat = new_chat(client, ALICE, "bob")
    assert client.post(f"/chats/{chat['id']}/leave", headers=ALICE).status_code == 400  # особистий
    assert client.post(f"/chats/{chat['id']}/messages", json={"body": "  "}, headers=ALICE).status_code == 422
    # Чужий чат — 404 на все.
    assert client.get(f"/chats/{chat['id']}", headers=DAVE).status_code == 404
    assert client.get(f"/chats/{chat['id']}/messages", headers=CAROL).status_code == 404
    assert client.post(f"/chats/{chat['id']}/messages", json={"body": "hi"}, headers=CAROL).status_code == 404
    assert client.post(f"/chats/{chat['id']}/read", headers=CAROL).status_code == 404
    assert client.get("/chats/999999", headers=ALICE).status_code == 404


def test_group_management(client: TestClient) -> None:
    people(client)
    profile(client, DAVE, "dave")
    group = new_chat(client, ALICE, "bob", title="Traders")
    assert group["admin"] == "alice"
    assert group["can_manage"] is True
    gid = group["id"]
    assert client.get(f"/chats/{gid}", headers=BOB).json()["can_manage"] is False

    # Перейменувати може будь-хто з учасників.
    r = client.patch(f"/chats/{gid}", json={"title": "  Warsaw   traders "}, headers=BOB)
    assert r.status_code == 200, r.text
    assert r.json()["title"] == "Warsaw traders"
    assert client.patch(f"/chats/{gid}", json={"title": "   "}, headers=BOB).status_code == 422

    # Додати теж може будь-хто; повтор і вже присутні — без змін.
    r = client.post(f"/chats/{gid}/members", json={"handles": ["@Carol", "bob", "carol"]}, headers=BOB)
    assert r.status_code == 200, r.text
    assert [m["handle"] for m in r.json()["members"]] == ["alice", "carol"]
    assert client.post(f"/chats/{gid}/members", json={"handles": ["ghost"]}, headers=BOB).status_code == 404

    # Прибрати — лише адмін; себе не прибирають, а виходять.
    assert client.delete(f"/chats/{gid}/members/carol", headers=BOB).status_code == 403
    assert client.delete(f"/chats/{gid}/members/alice", headers=ALICE).status_code == 400
    assert client.delete(f"/chats/{gid}/members/dave", headers=ALICE).status_code == 404
    assert client.delete(f"/chats/{gid}/members/ghost", headers=ALICE).status_code == 404
    r = client.delete(f"/chats/{gid}/members/carol", headers=ALICE)
    assert r.status_code == 200, r.text
    assert [m["handle"] for m in r.json()["members"]] == ["bob"]
    assert client.get(f"/chats/{gid}", headers=CAROL).status_code == 404

    # Адмін вийшов — адміном стає найдавніший учасник.
    assert client.post(f"/chats/{gid}/leave", headers=ALICE).status_code == 204
    after = client.get(f"/chats/{gid}", headers=BOB).json()
    assert after["admin"] == "bob"
    assert after["can_manage"] is True
    assert client.post(f"/chats/{gid}/leave", headers=BOB).status_code == 204


def test_group_limits_and_direct_chats(client: TestClient) -> None:
    people(client)
    direct = new_chat(client, ALICE, "bob")
    assert direct["admin"] is None
    assert client.patch(f"/chats/{direct['id']}", json={"title": "x"}, headers=ALICE).status_code == 400
    assert client.post(f"/chats/{direct['id']}/members", json={"handles": ["carol"]}, headers=ALICE).status_code == 400
    assert client.delete(f"/chats/{direct['id']}/members/bob", headers=ALICE).status_code == 400
    # Чужа група — 404.
    group = new_chat(client, ALICE, "bob", title="Pair")
    assert client.patch(f"/chats/{group['id']}", json={"title": "x"}, headers=CAROL).status_code == 404

    # Не більше 20 людей разом.
    for i in range(19):
        profile(client, {"X-User-Id": f"filler-{i}"}, f"filler{i:02d}")
    r = client.post(
        f"/chats/{group['id']}/members", json={"handles": [f"filler{i:02d}" for i in range(19)]}, headers=ALICE
    )
    assert r.status_code == 400
    assert "20" in r.json()["detail"]
    assert client.post(f"/chats/{group['id']}/members", json={"handles": ["carol"]}, headers=ALICE).status_code == 200
    for who in (ALICE, BOB, CAROL):
        client.post(f"/chats/{group['id']}/leave", headers=who)
