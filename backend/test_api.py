import os
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, UTC, timedelta
from threading import Barrier

import pytest
from fastapi.testclient import TestClient
from main import app
from db import engine, query
from seed import seed
from summary_cache import cache

BASE = "/api/v1"
PASSWORD = os.environ["DEMO_PASSWORD"]
HEADERS = {"X-Requested-With": "Techpost"}
R = "/requests/107"


@pytest.fixture(autouse=True)
def reset():
    if engine.url.host != "test-db":
        pytest.fail("Test database required")
    with engine.begin() as conn:
        query(conn, "TRUNCATE sites,categories CASCADE")
        seed(conn)


def client(login=None):
    c = TestClient(app, base_url="http://testserver" + BASE, headers=HEADERS)
    if login:
        response = c.post("/session", json=dict(login=login, password=PASSWORD))
        assert response.status_code == 200
        assert "HttpOnly" in response.headers["set-cookie"]
        assert "password" not in response.text
    return c


def assign(tech=21):
    return dict(
        version=1,
        category_id=3,
        technician_id=tech,
        priority="high",
        due_at=(datetime.now(UTC) + timedelta(days=2)).isoformat(),
    )


def create(c, key="demo", description="Нужен осмотр", equipment=8):
    return c.post(
        "/requests",
        headers={"Idempotency-Key": key},
        json=dict(equipment_id=equipment, description=description),
    )


def test_session_and_contract():
    c = client()
    assert c.get("/requests").status_code == 401
    assert (
        c.post(
            "/session", json={"login": "technician23", "password": PASSWORD}
        ).status_code
        == 401
    )
    assert (
        c.post("/session", json={"login": "admin41", "password": "wrong"}).status_code
        == 401
    )
    c = client("operator11")
    assert c.get("/accounts").status_code == 403
    assert c.post(R + "/assign", json=assign()).status_code == 403
    c.headers.pop("X-Requested-With")
    assert create(c).status_code == 403
    c.headers.update(HEADERS)
    assert c.delete("/session").status_code == 204
    assert c.get("/session").status_code == 401
    schema = TestClient(app).get("/api/openapi.json").json()
    assert (
        "409"
        in schema["paths"][BASE + R.replace("107", "{id}") + "/assign"]["post"][
            "responses"
        ]
    )


def test_create_edit_cancel_retry():
    c = client("operator11")
    first = create(c)
    assert first.status_code == 201
    url = "/requests/" + str(first.json()["id"])
    assert (
        c.patch(url, json=dict(version=1, description="Подшипник")).json()["version"]
        == 2
    )
    assert create(c).json()["id"] == first.json()["id"]
    assert create(c, description="Повтор").status_code == 409
    assert c.get("/requests").json()["total"] == 2
    assert [e["action"] for e in c.get(url + "/events").json()] == ["create", "edit"]
    assert (
        c.post(R + "/cancel", json=dict(version=1, reason="Дубль")).json()["status"]
        == "cancelled"
    )
    assert (
        client("dispatcher31")
        .post(R + "/assign", json={**assign(), "version": 2})
        .status_code
        == 409
    )
    assert c.get(R + "/events").json()[-1]["reason"] == "Дубль"


def test_workflow():
    d = client("dispatcher31")
    t = client("technician21")
    assert d.post(R + "/assign", json=assign(23)).json()["field"] == "technician_id"
    assert (
        d.post(
            R + "/assign", json={**assign(), "due_at": "2020-01-01T00:00:00Z"}
        ).status_code
        == 422
    )
    assert d.post(R + "/assign", json=assign()).json()["version"] == 2
    assert t.post(R + "/start", json=dict(version=2)).json()["status"] == "working"
    assert (
        t.post(R + "/comments", json=dict(version=3, text="Осмотр")).json()["version"]
        == 4
    )
    assert t.post(R + "/submit", json=dict(version=4, result="  ")).status_code == 422
    assert (
        t.post(R + "/submit", json=dict(version=4, result="Очистка")).status_code == 200
    )
    assert (
        d.post(R + "/return", json=dict(version=5, reason="Замер")).status_code == 200
    )
    assert (
        t.post(R + "/submit", json=dict(version=6, result="Проверено")).status_code
        == 200
    )
    assert d.post(R + "/accept", json=dict(version=7)).json()["status"] == "closed"
    history = d.get(R + "/events").json()
    assert [e["version"] for e in history] == list(range(1, 9))
    assert [e["text"] for e in history if e["text"]] == [
        "Осмотр",
        "Очистка",
        "Проверено",
    ]
    assert d.get("/summary").json()["closed"] == 1


def test_scope_and_search():
    d = client("dispatcher31")
    assert d.post(R + "/assign", json=assign()).status_code == 200
    for name in ("technician22", "operator12"):
        c = client(name)
        assert c.get(R).status_code == 404
        assert c.get(R + "/events").status_code == 404
        assert c.get("/summary").json()["total"] == 0
        assert c.get("/requests?q=107").json()["total"] == 0
    assert create(c, equipment=7).status_code == 404
    assert (
        d.get(
            "/requests",
            params=dict(q="Н-07", priority="high", sort="due_at", technician_id=21),
        ).json()["total"]
        == 1
    )
    assert d.get("/requests?limit=101").status_code == 422
    assert d.get("/requests?page=2").json()["items"] == []


def test_concurrent_dispatch():
    gate = Barrier(2)

    def attempt(number):
        c = client("dispatcher" + str(number))
        gate.wait(10)
        return c.post(R + "/assign", json=assign(number - 10)).status_code

    with ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(attempt, [31, 32])) == [200, 409]
    c = client("dispatcher31")
    assert c.get(R).json()["version"] == 2
    assert len(c.get(R + "/events").json()) == 2


def test_rollback():
    d = client("dispatcher31")
    check_summary(d, "MISS", 1)
    with engine.begin() as db:
        query(
            db,
            "ALTER TABLE request_events ADD CONSTRAINT test_failure CHECK (version<2)",
        )
    try:
        assert d.post(R + "/assign", json=assign()).status_code == 409
        assert d.get(R).json()["version"] == 1
        assert len(d.get(R + "/events").json()) == 1
        assert check_summary(d, "HIT", 1)["new"] == 1
    finally:
        with engine.begin() as db:
            query(db, "ALTER TABLE request_events DROP CONSTRAINT test_failure")


def test_catalogs():
    a = client("admin41")
    d = client("dispatcher31")
    assert "password" not in a.get("/accounts").text
    site = a.post("/sites", json=dict(name="Цех")).json()["id"]
    new = a.post(
        "/accounts",
        json=dict(
            name="Мастер",
            login="master",
            password=PASSWORD,
            role="operator",
            site_id=site,
        ),
    )
    assert new.status_code == 201
    c = client("master")
    assert (
        a.patch(
            "/accounts/" + str(new.json()["id"]), json=dict(active=False)
        ).status_code
        == 200
    )
    assert c.get("/requests").status_code == 401
    assert (
        d.post(
            "/equipment", json=dict(name="Насос", inventory_no="Н-07", site_id=site)
        ).status_code
        == 409
    )
    assert d.post(R + "/assign", json=assign()).status_code == 200
    assert d.patch("/equipment/7", json={"active": False}).status_code == 200
    assert create(client("operator11"), equipment=7).status_code == 404
    assert d.get("/requests?equipment_id=7").json()["total"] == 1
    assert a.delete("/categories/3").status_code == 409
    assert a.delete("/categories/4").status_code == 204
    assert "password" not in a.get("/audit").text
    assert a.get("/audit").json()[0]["action"] == "delete"


def check_summary(c, expected, total):
    response = c.get("/summary")
    assert response.status_code == 200
    assert response.headers["X-Summary-Cache"] == expected
    assert response.headers["Cache-Control"] == "no-store"
    assert response.json()["total"] == total
    return response.json()


def test_cache_scope_and_commit():
    dispatcher = client("dispatcher31")
    operator = client("operator11")
    tech = client("technician21")
    other = client("technician22")
    for c, total in [(dispatcher, 1), (operator, 1), (tech, 0), (other, 0)]:
        check_summary(c, "MISS", total)
        check_summary(c, "HIT", total)
    assert dispatcher.post(R + "/assign", json=assign()).status_code == 200
    for c in [dispatcher, operator, tech]:
        assert check_summary(c, "MISS", 1)["assigned"] == 1
    assert check_summary(other, "MISS", 0)["assigned"] == 0
    assert create(operator).status_code == 201
    assert check_summary(operator, "MISS", 2)["new"] == 1
    check_summary(other, "MISS", 0)
    assert client("admin41").get("/summary").status_code == 403
    assert client().get("/summary").status_code == 401
    assert tech.delete("/session").status_code == 204
    assert tech.get("/summary").status_code == 401


def test_cache_deadline_and_bad_value():
    dispatcher = client("dispatcher31")
    check_summary(dispatcher, "MISS", 1)
    with engine.begin() as conn:
        rev = query(conn, "SELECT revision FROM summary_epoch").one().revision
    key = f"summary:v1:all:dispatcher:1:31:{rev}"
    assert 0 < cache.client.pttl(key) <= 30_000
    cache.client.set(key, "{}", ex=30)
    assert check_summary(dispatcher, "MISS", 1)["new"] == 1
    data = assign()
    data["due_at"] = (datetime.now(UTC) + timedelta(seconds=2)).isoformat()
    assert dispatcher.post(R + "/assign", json=data).status_code == 200
    assert check_summary(dispatcher, "MISS", 1)["overdue"] == 0
    with engine.begin() as conn:
        rev = query(conn, "SELECT revision FROM summary_epoch").one().revision
    assert 0 < cache.client.pttl(f"summary:v1:all:dispatcher:1:31:{rev}") <= 2000
    time.sleep(2.05)
    assert check_summary(dispatcher, "MISS", 1)["overdue"] == 1
    assert dispatcher.get("/requests?overdue=true").json()["total"] == 1


def test_cache_recovery_without_losing_writes(monkeypatch):
    from redis.exceptions import TimeoutError

    d = client("dispatcher31")
    check_summary(d, "MISS", 1)
    with monkeypatch.context() as patch:

        def timeout(*args, **kwargs):
            raise TimeoutError("test")

        patch.setattr(cache.client, "get", timeout)
        patch.setattr(cache, "retry_after", 0)
        check_summary(d, "BYPASS", 1)
        assert d.post(R + "/assign", json=assign()).status_code == 200
        assert check_summary(d, "BYPASS", 1)["assigned"] == 1
    # The old key is still present in Redis when connectivity recovers.
    assert check_summary(d, "MISS", 1)["assigned"] == 1
    assert check_summary(d, "HIT", 1)["assigned"] == 1


def test_page_boundaries_and_visibility():
    op = client("operator11")
    for i in range(5):
        create(op, key=str(i))
    other = client("operator12")
    assert create(other, equipment=9).status_code == 201
    for sort in ["id", "priority", "due_at"]:
        parts = [
            op.get(f"/requests?sort={sort}&page={page}&limit=2").json()
            for page in range(1, 5)
        ]
        assert all(p["total"] == 6 for p in parts)
        ids = [t["id"] for p in parts for t in p["items"]]
        assert len(set(ids)) == len(ids) == 6
        assert ids == sorted(ids, reverse=True)
        assert parts[-1]["items"] == []
    assert (
        op.get(
            "/requests", params={"q": "Резервный насос", "page": 2, "limit": 2}
        ).json()["total"]
        == 5
    )
    assert op.get("/requests?equipment_id=9").json()["total"] == 0
    assert other.get(R + "/events").status_code == 404


def test_sort_across_pages_with_ties():
    op = client("operator11")
    dispatcher = client("dispatcher31")
    ids = [create(op, key=str(i)).json()["id"] for i in range(3)]
    early = datetime.now(UTC) + timedelta(days=1)
    for id, priority, days in zip(ids, ["high", "low", "low"], [1, 0, 0]):
        fields = dict(
            assign(),
            priority=priority,
            due_at=(early + timedelta(days=days)).isoformat(),
        )
        assert dispatcher.post(f"/requests/{id}/assign", json=fields).status_code == 200

    for sort, expected in [
        ("due_at", [ids[2], ids[1], ids[0], 107]),
        ("priority", [ids[0], ids[2], ids[1], 107]),
    ]:
        rows = [
            dispatcher.get(f"/requests?sort={sort}&page={p}&limit=1").json()["items"][0]
            for p in range(1, 5)
        ]
        assert [row["id"] for row in rows] == expected
    assert dispatcher.get("/requests?sort=name").status_code == 422


def test_rejected_transition_preserves_version_and_history():
    dispatcher = client("dispatcher31")
    op = client("operator11")
    assert dispatcher.post(R + "/accept", json={"version": 1}).status_code == 409
    assert op.patch(R, json={"version": 1, "description": "   "}).status_code == 422
    assert (
        op.post(R + "/cancel", json={"version": 1, "reason": "Ошибка"}).status_code
        == 200
    )
    assert op.patch(R, json={"version": 2, "description": "Правка"}).status_code == 409
    assert op.get(R).json()["version"] == 2
    assert [row["action"] for row in op.get(R + "/events").json()] == [
        "create",
        "cancel",
    ]


def test_invalid_database_values_are_rejected_before_write():
    op = client("operator11")
    assert create(op, description="Насос\x00").status_code == 422
    assert op.get("/requests", params={"q": "\x00"}).status_code == 422
    assert op.get("/requests/999999999999999999999").status_code == 422
    assert op.get("/requests").json()["total"] == 1
    admin = client("admin41")
    assert admin.patch("/sites/1", json={"name": "Цех\x00"}).status_code == 422
    assert admin.patch("/accounts/11", json={"site_id": 2**40}).status_code == 422
