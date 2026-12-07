"""Профіль, друзі, вішліст і теги карток."""

from fastapi.testclient import TestClient

from tests.fakes import FakePrices

ALICE = {"X-User-Id": "alice-account-0001"}
BOB = {"X-User-Id": "bob-account-0002"}
CAROL = {"X-User-Id": "carol-account-0003"}
PHONE = {"X-Device-Id": "3f1c2a9e-1111-4c2b-9d3e-0000000000aa"}


def set_profile(client: TestClient, headers: dict[str, str], handle: str, name: str = "Name") -> None:
    r = client.put("/me/profile", json={"handle": handle, "display_name": name}, headers=headers)
    assert r.status_code == 200, r.text


# ---------- Профіль ----------
def test_profile_created_on_first_request(client: TestClient) -> None:
    r = client.get("/me/profile", headers=ALICE)
    assert r.status_code == 200
    body = r.json()
    assert body["handle"].startswith("collector")
    # Ім'я з тими ж цифрами, що й нік: нових людей можна розрізнити.
    assert body["display_name"] == "Collector " + body["handle"].removeprefix("collector")
    assert client.get("/me/profile", headers=ALICE).json() == body  # той самий профіль


def test_update_profile_normalizes_and_validates(client: TestClient) -> None:
    r = client.put(
        "/me/profile",
        json={"handle": "@Ash.Binder", "display_name": "  Ash   K. ", "city": "Warsaw"},
        headers=ALICE,
    )
    assert r.status_code == 200
    assert r.json() == {"handle": "ash.binder", "display_name": "Ash K.", "city": "Warsaw", "bio": None}

    bad = client.put("/me/profile", json={"handle": "a b", "display_name": "X"}, headers=ALICE)
    assert bad.status_code == 422


def test_handle_must_be_unique(client: TestClient) -> None:
    set_profile(client, ALICE, "ash")
    r = client.put("/me/profile", json={"handle": "ash", "display_name": "Bob"}, headers=BOB)
    assert r.status_code == 409
    assert r.json()["code"] == "handle_taken"


def test_social_needs_account(client: TestClient) -> None:
    r = client.get("/friends", headers=PHONE)
    assert r.status_code == 403
    assert r.json()["code"] == "account_required"
    assert client.get("/me/profile").status_code == 401


# ---------- Друзі ----------
def test_friend_request_flow(client: TestClient) -> None:
    set_profile(client, ALICE, "alice", "Alice")
    set_profile(client, BOB, "bob", "Bob")

    r = client.post("/friends/requests", json={"handle": "@BOB"}, headers=ALICE)
    assert r.status_code == 201
    assert r.json()["relation"] == "outgoing"
    request_id = r.json()["request_id"]

    bob = client.get("/friends", headers=BOB).json()
    assert bob["incoming"][0]["user"]["handle"] == "alice"
    assert bob["friends"] == []

    assert client.post(f"/friends/requests/{request_id}/accept", headers=ALICE).status_code == 404  # не адресат
    r = client.post(f"/friends/requests/{request_id}/accept", headers=BOB)
    assert r.status_code == 200
    assert r.json()["handle"] == "alice"

    assert [f["handle"] for f in client.get("/friends", headers=ALICE).json()["friends"]] == ["bob"]
    found = client.get("/users/search", params={"q": "bo"}, headers=ALICE).json()
    assert found[0]["handle"] == "bob"
    assert found[0]["relation"] == "friend"

    assert client.delete("/friends/bob", headers=ALICE).status_code == 204
    assert client.get("/friends", headers=BOB).json()["friends"] == []


def test_mutual_request_becomes_friendship(client: TestClient) -> None:
    set_profile(client, ALICE, "alice")
    set_profile(client, BOB, "bob")
    client.post("/friends/requests", json={"handle": "bob"}, headers=ALICE)
    r = client.post("/friends/requests", json={"handle": "alice"}, headers=BOB)
    assert r.json()["relation"] == "friend"


def test_cannot_befriend_self_or_unknown(client: TestClient) -> None:
    set_profile(client, ALICE, "alice")
    assert client.post("/friends/requests", json={"handle": "alice"}, headers=ALICE).status_code == 400
    assert client.post("/friends/requests", json={"handle": "nobody"}, headers=ALICE).status_code == 404


def test_decline_request(client: TestClient) -> None:
    set_profile(client, ALICE, "alice")
    set_profile(client, BOB, "bob")
    request_id = client.post("/friends/requests", json={"handle": "bob"}, headers=ALICE).json()["request_id"]
    assert client.delete(f"/friends/requests/{request_id}", headers=CAROL).status_code == 404
    assert client.delete(f"/friends/requests/{request_id}", headers=BOB).status_code == 204
    assert client.get("/friends", headers=ALICE).json()["outgoing"] == []


# ---------- Вішліст і теги ----------
def test_marks_save_tag_and_remove(client: TestClient, fake_prices: FakePrices) -> None:
    r = client.put("/marks/base1-4", json={"saved": True}, headers=PHONE)  # працює й без акаунта
    assert r.status_code == 200
    assert r.json()["name"] == "Charizard"
    assert r.json()["saved"] is True
    assert r.json()["tags"] == []

    r = client.put("/marks/base1-4", json={"tags": ["trading", "selling", "trading"]}, headers=PHONE)
    assert r.json()["tags"] == ["trading", "selling"]
    assert r.json()["saved"] is True

    items = client.get("/marks", headers=PHONE).json()["items"]
    assert [i["card_id"] for i in items] == ["base1-4"]

    r = client.put("/marks/base1-4", json={"saved": False, "tags": []}, headers=PHONE)
    assert r.status_code == 200
    assert r.json() is None
    assert client.get("/marks", headers=PHONE).json()["items"] == []


def test_marks_validate_input(client: TestClient, fake_prices: FakePrices) -> None:
    assert client.put("/marks/base1-4", json={"tags": ["hoarding"]}, headers=ALICE).status_code == 422
    assert client.put("/marks/unknown-1", json={"saved": True}, headers=ALICE).status_code == 404
    bad_image = {"saved": True, "name": "X", "image": "https://evil.example/x.png"}
    assert client.put("/marks/unknown-1", json=bad_image, headers=ALICE).status_code == 422
    # Картка поза каталогом цін (напр. японська) — з назвою від застосунку.
    ja = {"saved": True, "name": "Pikachu", "image": "https://assets.tcgdex.net/ja/sv/sv1/001"}
    assert client.put("/marks/sv1a-001", json=ja, headers=ALICE).json()["name"] == "Pikachu"


def test_marks_keep_category(client: TestClient, fake_prices: FakePrices) -> None:
    # Без category — Pokémon, як раніше.
    assert client.put("/marks/base1-4", json={"saved": True}, headers=PHONE).json()["category"] == "pokemon"
    # Інша гра: назва й сет — від застосунку, каталог цін Pokémon не питаємо.
    magic = {"saved": True, "name": "Black Lotus", "set_name": "Alpha", "category": "magic"}
    r = client.put("/marks/8fa6bdbf-b92f-58ce-8702-6c07185c5345", json=magic, headers=PHONE)
    assert r.status_code == 200
    assert (r.json()["category"], r.json()["name"]) == ("magic", "Black Lotus")
    assert (
        client.put(
            "/marks/8fa6bdbf-b92f-58ce-8702-6c07185c5346", json={"saved": True, "category": "magic"}, headers=PHONE
        ).status_code
        == 404
    )
    # Наступна зміна без category гру не скидає.
    r = client.put("/marks/8fa6bdbf-b92f-58ce-8702-6c07185c5345", json={"tags": ["looking"]}, headers=PHONE)
    assert r.json()["category"] == "magic"
    assert client.put("/marks/base1-4", json={"category": "sports"}, headers=PHONE).json()["category"] == "sports"
    assert client.put("/marks/base1-4", json={"category": "chess"}, headers=PHONE).status_code == 422
    items = {i["card_id"]: i["category"] for i in client.get("/marks", headers=PHONE).json()["items"]}
    assert items == {"base1-4": "sports", "8fa6bdbf-b92f-58ce-8702-6c07185c5345": "magic"}
    for card_id in items:
        client.delete(f"/marks/{card_id}", headers=PHONE)


def test_public_profile_shows_tagged_cards_only(client: TestClient, fake_prices: FakePrices) -> None:
    set_profile(client, ALICE, "alice", "Alice")
    client.put("/marks/base1-4", json={"tags": ["selling"]}, headers=ALICE)
    client.put("/marks/sv1-1", json={"saved": True}, headers=ALICE)  # вішліст — приватний

    r = client.get("/users/alice")  # дивитися профіль можна без входу
    assert r.status_code == 200
    body = r.json()
    assert body["relation"] == "none"
    assert [c["card_id"] for c in body["tagged_cards"]] == ["base1-4"]
    assert client.get("/users/alice", headers=ALICE).json()["relation"] == "self"
    assert client.get("/users/nobody").status_code == 404


def test_claim_device_moves_marks(client: TestClient, fake_prices: FakePrices) -> None:
    client.put("/marks/base1-4", json={"saved": True}, headers=PHONE)
    client.put("/marks/sv1-1", json={"tags": ["looking"]}, headers=PHONE)
    client.put("/marks/sv1-1", json={"tags": ["trading"]}, headers=ALICE)

    r = client.post("/me/claim-device", headers={**ALICE, **PHONE})
    assert r.status_code == 200
    assert r.json()["moved_marks"] == 2
    marks = {m["card_id"]: m for m in client.get("/marks", headers=ALICE).json()["items"]}
    assert marks["base1-4"]["saved"] is True
    assert marks["sv1-1"]["tags"] == ["trading", "looking"]


LOGO = "https://assets.tcgdex.net/en/sv/sv10.5b/logo"


def test_saved_sets_save_list_and_remove(client: TestClient) -> None:
    r = client.put("/saved-sets/en/sv10.5b", json={"name": "Black Bolt", "logo": LOGO}, headers=PHONE)  # без акаунта
    assert r.status_code == 200, r.text
    assert r.json()["set_id"] == "sv10.5b"
    assert r.json()["lang"] == "en"
    client.put("/saved-sets/ja/SV11B", json={"name": "Black Bolt"}, headers=PHONE)
    # Повторне збереження — не дубль, а оновлення назви.
    client.put("/saved-sets/en/sv10.5b", json={"name": "Black Bolt (EN)", "logo": LOGO}, headers=PHONE)

    items = client.get("/saved-sets", headers=PHONE).json()["items"]
    assert sorted((i["lang"], i["set_id"]) for i in items) == [("en", "sv10.5b"), ("ja", "SV11B")]
    assert next(i for i in items if i["lang"] == "en")["name"] == "Black Bolt (EN)"
    assert client.get("/saved-sets", headers=ALICE).json()["items"] == []  # бачить лише власник

    assert client.delete("/saved-sets/en/sv10.5b", headers=PHONE).status_code == 204
    assert [i["set_id"] for i in client.get("/saved-sets", headers=PHONE).json()["items"]] == ["SV11B"]
    client.delete("/saved-sets/ja/SV11B", headers=PHONE)  # база спільна для тестів файлу — прибираємо за собою


def test_saved_sets_validate_input(client: TestClient) -> None:
    assert client.put("/saved-sets/de/sv1", json={"name": "X"}, headers=ALICE).status_code == 422  # мова
    assert client.put("/saved-sets/en/bad id", json={"name": "X"}, headers=ALICE).status_code == 422
    assert client.put("/saved-sets/en/sv1", json={"name": ""}, headers=ALICE).status_code == 422
    evil = {"name": "X", "logo": "https://evil.example/logo.png"}
    assert client.put("/saved-sets/en/sv1", json=evil, headers=ALICE).status_code == 422
    assert client.put("/saved-sets/en/sv1?category=digimon", json={"name": "X"}, headers=ALICE).status_code == 422


def test_saved_sets_by_category(client: TestClient) -> None:
    """Той самий ID сету в різних категоріях — різні записи (ADR-0014); довгі ID JustTCG проходять."""
    long_id = "one-piece-card-game-" + "x" * 60
    assert client.put("/saved-sets/en/sv1", json={"name": "Scarlet & Violet"}, headers=ALICE).status_code == 200
    r = client.put(f"/saved-sets/en/{long_id}?category=onepiece", json={"name": "Romance Dawn"}, headers=ALICE)
    icon = {"name": "Bloomburrow", "logo": "https://svgs.scryfall.io/sets/blb.svg"}
    assert client.put("/saved-sets/en/blb?category=magic", json=icon, headers=ALICE).status_code == 200
    client.delete("/saved-sets/en/blb?category=magic", headers=ALICE)
    assert (r.status_code, r.json()["category"]) == (200, "onepiece")
    client.put("/saved-sets/en/sv1?category=magic", json={"name": "Magic sv1"}, headers=ALICE)
    items = client.get("/saved-sets", headers=ALICE).json()["items"]
    assert sorted((i["category"], i["set_id"]) for i in items) == [
        ("magic", "sv1"),
        ("onepiece", long_id),
        ("pokemon", "sv1"),
    ]
    assert client.delete("/saved-sets/en/sv1?category=magic", headers=ALICE).status_code == 204
    left = {(i["category"], i["set_id"]) for i in client.get("/saved-sets", headers=ALICE).json()["items"]}
    assert left == {("onepiece", long_id), ("pokemon", "sv1")}  # Pokémon sv1 лишився
    client.delete(f"/saved-sets/en/{long_id}?category=onepiece", headers=ALICE)
    client.delete("/saved-sets/en/sv1", headers=ALICE)


def test_claim_device_moves_saved_sets(client: TestClient) -> None:
    client.put("/saved-sets/en/sv1", json={"name": "Scarlet & Violet"}, headers=PHONE)
    client.put("/saved-sets/en/sv2", json={"name": "Paldea Evolved"}, headers=PHONE)
    client.put("/saved-sets/en/sv2", json={"name": "Paldea Evolved"}, headers=ALICE)

    r = client.post("/me/claim-device", headers={**ALICE, **PHONE})
    assert r.status_code == 200
    assert r.json()["moved_sets"] == 2
    ids = sorted(i["set_id"] for i in client.get("/saved-sets", headers=ALICE).json()["items"])
    assert ids == ["sv1", "sv2"]  # без дубля sv2


def test_account_deletion_removes_social_data(client: TestClient, fake_prices: FakePrices) -> None:
    set_profile(client, ALICE, "alice")
    set_profile(client, BOB, "bob")
    client.post("/friends/requests", json={"handle": "bob"}, headers=ALICE)
    client.put("/marks/base1-4", json={"tags": ["selling"]}, headers=ALICE)

    assert client.delete("/me", headers=ALICE).status_code == 204
    assert client.get("/users/alice").status_code == 404
    assert client.get("/friends", headers=BOB).json()["incoming"] == []
