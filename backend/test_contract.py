"""Replay the published examples on the disposable PostgreSQL fixture."""

import json
import os
import re
from pathlib import Path
from sqlalchemy.exc import OperationalError
from db import engine, query
from main import app
from test_api import BASE, PASSWORD, R, assign, client, reset  # noqa: F401


def sample(value):
    if isinstance(value, dict):
        return {
            k: "<PASSWORD>" if k == "password" else sample(v) for k, v in value.items()
        }
    if isinstance(value, list):
        return [sample(v) for v in value]
    if isinstance(value, str) and re.match(r"^\d{4}-\d\d-\d\dT", value):
        return "<ISO-8601>"
    return value


def test_examples(monkeypatch):
    with engine.begin() as conn:
        query(conn, "TRUNCATE audit RESTART IDENTITY")
    schema = app.openapi()["paths"]
    sections = {}
    guest = client()
    actors = {
        "Гость": guest,
        "Оператор": client("operator11"),
        "Диспетчер": client("dispatcher31"),
        "Администратор": client("admin41"),
        "Техник": client("technician21"),
    }

    def show(role, method, path, purpose, payload=None, success=200, key=None):
        headers = {"Idempotency-Key": key} if key else {}
        response = actors[role].request(method, path, json=payload, headers=headers)
        assert response.status_code == success, (method, path, response.status_code)
        canonical = BASE + re.sub(r"/\d+(?=/|$)", "/{id}", path.split("?")[0])
        op = schema[canonical][method.lower()]
        ok = op["responses"][str(success)]
        if success != 204:
            assert ok["content"]["application/json"]["schema"]
        else:
            assert not response.content
        if path == "/health":

            def offline(db):
                raise OperationalError("health", {}, Exception())

            with monkeypatch.context() as patch:
                patch.setattr("main.check_database", offline)
                bad = guest.get(path)
            reason = "БД недоступна"
        elif method == "POST" and path == "/session":
            bad = guest.post(path, json={**payload, "password": ""})
            reason = "пустой пароль"
        elif method == "DELETE" and path == "/session":
            bad = guest.delete(path, headers={"X-Requested-With": ""})
            reason = "нет значения Techpost"
        else:
            bad = guest.request(method, path, json=payload, headers=headers)
            reason = "тот же запрос без сессии"
        assert bad.status_code in (401, 403, 422, 503)
        assert str(bad.status_code) in op["responses"]
        lines = [
            f"## {method} {canonical}",
            "",
            f"{purpose}. Пример для роли «{role}».",
            "",
            "~~~http",
            f"{method} {BASE}{path}",
        ]
        if method != "GET":
            lines.append("X-Requested-With: Techpost")
        if key:
            lines.append("Idempotency-Key: " + key)
        if payload:
            lines.extend(["Content-Type: application/json", "", compact(payload)])
        lines.extend(["~~~", "", f"Успех {success}.", ""])
        if success == 204:
            lines.append("Ответ без тела.")
        else:
            lines.extend(["~~~json", compact(response.json()), "~~~"])
        lines.extend(
            [
                "",
                f"Ошибка {bad.status_code} — {reason}.",
                "",
                "~~~json",
                compact(bad.json()),
                "~~~",
            ]
        )
        sections[(method.lower(), canonical)] = "\n".join(lines)

    def compact(data):
        return json.dumps(
            sample(data), ensure_ascii=False, sort_keys=True, separators=(", ", ": ")
        )

    a, d, o, t = "Администратор", "Диспетчер", "Оператор", "Техник"
    show("Гость", "GET", "/health", "Проверить связь с БД")
    # Keep a separate guest for the negative examples after successful login.
    actors["Гость"] = client()
    show(
        "Гость",
        "POST",
        "/session",
        "Начать сеанс",
        dict(login="operator11", password=PASSWORD),
    )
    show(o, "GET", "/session", "Прочитать свой профиль")
    show(
        o,
        "POST",
        "/client-errors",
        "Зарегистрировать обезличенный тип сбоя",
        dict(kind="render"),
        204,
    )
    show(d, "GET", "/technicians", "Выбрать активного исполнителя")
    show(d, "GET", "/requests?status=new&limit=1", "Получить страницу очереди")
    show(d, "GET", "/summary", "Сверить счётчики доступных заявок")
    show(d, "GET", R, "Открыть заявку")
    show(
        o,
        "POST",
        "/requests",
        "Зарегистрировать обращение",
        dict(description="Осмотр", equipment_id=8),
        201,
        "example-108",
    )
    show(
        o,
        "PATCH",
        "/requests/108",
        "Изменить описание",
        dict(version=1, description="Проверить привод"),
    )
    show(
        o,
        "POST",
        "/requests/108/cancel",
        "Отменить новую заявку",
        dict(version=2, reason="Повтор"),
    )
    show(d, "POST", R + "/assign", "Назначить работу", assign())
    show(t, "POST", R + "/start", "Начать работу", dict(version=2))
    show(
        t,
        "POST",
        R + "/comments",
        "Оставить комментарий",
        dict(version=3, text="Осмотр"),
    )
    show(
        t,
        "POST",
        R + "/submit",
        "Передать результат",
        dict(version=4, result="Затянуто крепление"),
    )
    show(
        d,
        "POST",
        R + "/return",
        "Вернуть на доработку",
        dict(version=5, reason="Повторить замер"),
    )
    assert (
        actors[t]
        .post(R + "/submit", json=dict(version=6, result="Замер выполнен"))
        .status_code
        == 200
    )
    show(d, "POST", R + "/accept", "Принять повторный результат", dict(version=7))
    show(d, "GET", R + "/events", "Проверить историю")
    show(a, "GET", "/audit", "Просмотреть журнал действий")
    for role, name, first, title, values in [
        (
            d,
            "equipment",
            7,
            "оборудование",
            dict(name="Мотор", inventory_no="М-10", site_id=1),
        ),
        (
            a,
            "accounts",
            12,
            "пользователя",
            dict(
                name="Оператор",
                site_id=1,
                role="operator",
                login="shift3",
                password=PASSWORD,
            ),
        ),
        (a, "sites", 2, "участок", dict(name="Сборка")),
        (a, "categories", 4, "категорию", dict(name="Осмотр")),
    ]:
        root = "/" + name
        item = root + "/" + str(first)
        show(role, "GET", root, "Прочитать справочник")
        show(role, "GET", item, "Просмотреть " + title)
        show(role, "POST", root, "Добавить " + title, values, 201)
        show(role, "PATCH", item, "Переименовать запись", dict(name="Новое название"))
    show(a, "DELETE", "/categories/4", "Удалить свободную категорию", success=204)
    show(o, "DELETE", "/session", "Завершить сеанс", success=204)

    assert set(sections) == {(m, p) for p, methods in schema.items() for m in methods}
    intro = """# Примеры REST API

[Инструкция](api.md) · [Права, поля и переходы](design.md) · [Все параметры OpenAPI](http://127.0.0.1:8080/api/docs)

Примеры получены в Docker через TestClient на PostgreSQL. В каждом примере указана одна допустимая роль. Для входа используйте локальный пароль вместо `<PASSWORD>`, для назначения замените `<ISO-8601>` будущей датой со смещением часового пояса. В ответах метки времени также заменены. Cookie сессии передаётся автоматически и здесь не публикуется.

Порядок соответствует чистому учебному набору. Для каждой роли используется собственный сеанс. В работе с заявкой №107 после возврата техник повторно выполняет submit с версией 6 и результатом «Замер выполнен». При создании нового обращения меняйте Idempotency-Key. При проверке ошибки отправляйте указанный запрос с описанным отличием.

"""
    document = intro + "\n\n".join(sections.values()) + "\n"
    assert PASSWORD not in document and "password_hash" not in document
    if os.getenv("EXPORT_EXAMPLES") == "1":
        Path("/out/rest.md").write_text(document)
    else:
        assert Path("rest.md").read_text() == document


def test_access_and_diagnostics(caplog):
    c = client("admin41")
    assert c.patch("/accounts/41", json={"active": False}).status_code == 409
    assert c.patch("/accounts/41", json={"role": "operator"}).status_code == 409
    assert c.get("/session").status_code == 200
    assert c.patch("/accounts/12", json={}).status_code == 422
    assert c.patch("/accounts/12", json={"password": None}).status_code == 422
    assert (
        c.post(
            "/client-errors", json={"kind": "render", "message": "private-value"}
        ).status_code
        == 422
    )
    assert c.post("/client-errors", json={"kind": "private-value"}).status_code == 422
    assert c.post("/client-errors", json={"kind": "network"}).status_code == 204
    assert "private-value" not in caplog.text
    assert "client_error kind=network" in caplog.text
    assert c.get("/audit").json() == []


def test_routes_have_no_sql():
    for name in (
        "catalog",
        "security",
        "main",
        "tickets",
        "request_service",
        "catalog_service",
        "access_service",
    ):
        source = Path(name + ".py").read_text()
        assert not re.search(
            r"\b(SELECT|INSERT INTO|UPDATE [a-z]+ SET|DELETE FROM)\b", source
        ), name
