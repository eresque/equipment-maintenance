"""Read the actual parameterized list SQL from the API and explain it on the bench DB."""
import sys
sys.path.insert(0, "/app")
from sqlalchemy import event
from db import engine
from tickets import listing

class Dispatcher(dict):
    id = 31
    role = "dispatcher"

with engine.connect() as db:
    db.exec_driver_sql("SET TRANSACTION READ ONLY")
    if db.exec_driver_sql("SELECT count(*) FROM requests").scalar_one() != 10000:
        raise ValueError("Expected 10 000 synthetic requests")
    def capture(conn, cursor, statement, params, context, many):
        if "requests r" in statement:
            statements.append((statement, params))

    event.listen(db, "before_cursor_execute", capture)
    for title, status, sort, page in [
        ("queue", None, "id", 1), ("deep", "working", "due_at", 50)
    ]:
        statements = []
        listing(db, Dispatcher(role="dispatcher"), q="", status=status, sort=sort, page=page, limit=25)
        for sql, params in list(statements):
            print(title, " ".join(sql.split()), params)
            with db.connection.cursor() as cur:
                cur.execute("EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) "+sql, params)
                print("\n".join(row[0] for row in cur))
            print()
