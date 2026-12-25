"""Exercise HTTPS from a separate container. Only the disposable drill may mutate tickets."""

from datetime import UTC, datetime, timedelta
from http.cookiejar import CookieJar
import json
import os
import ssl
import sys
from urllib.error import HTTPError
from urllib.request import build_opener, HTTPCookieProcessor, HTTPSHandler, Request

BASE = "https://web/api/v1"
tls = ssl.create_default_context(cafile="/trust/server.crt")


def client(login):
    jar = CookieJar()
    browser = build_opener(HTTPSHandler(context=tls), HTTPCookieProcessor(jar))

    def call(path, data=None, **headers):
        request = Request(
            BASE + path,
            data=None if data is None else json.dumps(data).encode(),
            headers={
                "Content-Type": "application/json",
                "X-Requested-With": "Techpost",
                **headers,
            },
        )
        with browser.open(request, timeout=10) as response:
            assert response.headers["Cache-Control"] == "no-store"
            return json.load(response)

    profile = call(
        "/session", {"login": login, "password": os.environ["DEMO_PASSWORD"]}
    )
    assert profile["login"] == login
    assert any(
        cookie.name == "session"
        and cookie.secure
        and cookie.has_nonstandard_attr("HttpOnly")
        for cookie in jar
    )
    assert call("/session")["login"] == login
    return call


def check(mode):
    public = build_opener(HTTPSHandler(context=tls))
    with public.open("https://web/", timeout=10) as page:
        assert page.status == 200 and b"/assets/" in page.read()
    try:
        public.open(BASE + "/requests", timeout=10)
        raise AssertionError("Queue requires a session")
    except HTTPError as error:
        assert error.code == 401
    dispatch = client("dispatcher31")
    assert dispatch("/health") == {"ok": True}
    if mode == "read":
        assert "items" in dispatch("/requests")
        print("https=ok secure_cookie=ok queue=ok")
        return
    assert os.environ.get("DRILL") == "1"
    if mode == "create":
        assert dispatch("/requests")["total"] == 1
        operator = client("operator11")
        ticket = operator(
            "/requests",
            {"equipment_id": 8, "description": "Проверка стенда"},
            **{"Idempotency-Key": "drill"},
        )
        assert ticket["id"] == 108
        fields = {
            "version": 1,
            "technician_id": 21,
            "category_id": 3,
            "priority": "high",
            "due_at": (datetime.now(UTC) + timedelta(days=1)).isoformat(),
        }
        assert dispatch("/requests/108/assign", fields)["version"] == 2
        tech = client("technician21")
        assert tech("/requests/108/start", {"version": 2})["version"] == 3
        assert (
            tech("/requests/108/submit", {"version": 3, "result": "Осмотр выполнен"})[
                "version"
            ]
            == 4
        )
        assert dispatch("/requests/108/accept", {"version": 4})["status"] == "closed"
    if mode == "upgrade":
        assert (
            dispatch(
                "/requests/107/assign",
                {
                    "version": 1,
                    "technician_id": 21,
                    "category_id": 3,
                    "priority": "medium",
                    "due_at": (datetime.now(UTC) + timedelta(days=2)).isoformat(),
                },
            )["version"]
            == 2
        )
    assert dispatch("/requests")["total"] == 2
    assert dispatch("/requests/108")["status"] == "closed"
    events = dispatch("/requests/108/events")
    assert [row["action"] for row in events] == [
        "create",
        "assign",
        "start",
        "submit",
        "accept",
    ]
    assert events[3]["text"] == "Осмотр выполнен"
    audit = client("admin41")("/audit")
    assert len(audit) == (5 if mode == "create" else 6)
    if mode != "create":
        assert dispatch("/requests/107")["status"] == "assigned"
        assert dispatch("/requests/107/events")[-1]["version"] == 2
    print(f"{mode} https=ok secure_cookie=ok queue=2 closed=108 audit={len(audit)}")


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Enable assertions")
    check(sys.argv[1] if len(sys.argv) > 1 else "read")
