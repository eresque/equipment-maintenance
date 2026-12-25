"""Populate only an empty installation. Never reset an existing password."""

from datetime import datetime, UTC
import json
import os
from pathlib import Path
from db import engine, hasher, query, one

names = {
    11: "Оператор насосов",
    12: "Оператор компрессоров",
    21: "Илья Соколов",
    22: "Анна Орлова",
    23: "Резерв",
    31: "Диспетчер",
    32: "Диспетчер смены",
    41: "Администратор",
}


def seed(db):
    query(db, "LOCK TABLE accounts IN EXCLUSIVE MODE")
    if one(db, "SELECT id FROM accounts LIMIT 1"):
        return
    password = os.environ["DEMO_PASSWORD"]
    if len(password) < 12:
        raise ValueError("DEMO_PASSWORD must have at least 12 characters")
    data = json.loads(Path("maintenance.json").read_text())
    for user in data["accounts"]:
        i = user["id"]
        user.update(
            name=names[i],
            login=user["role"] + str(i),
            password_hash=hasher.hash(password),
        )
    data["request_events"][0].update(version=1, occurred_at=datetime.now(UTC))
    for table in (
        "sites",
        "accounts",
        "equipment",
        "categories",
        "requests",
        "request_events",
    ):
        for record in data[table]:
            keys = ",".join(record)
            values = ",".join(":" + k for k in record)
            query(db, f"INSERT INTO {table} ({keys}) VALUES ({values})", **record)
        query(
            db,
            f"SELECT setval(pg_get_serial_sequence('{table}','id'),max(id)) FROM {table}",
        )


if __name__ == "__main__":
    with engine.begin() as conn:
        seed(conn)
