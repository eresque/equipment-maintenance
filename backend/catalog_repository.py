from db import one, query


class CatalogRepository:
    """Table and column names come exclusively from registered schemas."""

    def __init__(self, db, table, output):
        self.db = db
        self.table = table
        self.fields = ",".join(output.model_fields)

    def read(self, record_id=None, site_id=None):
        clauses = []
        if site_id is not None:
            clauses.append("active AND site_id=:site")
        if record_id is not None:
            clauses.append("id=:id")
        where = " WHERE " + " AND ".join(clauses) if clauses else ""
        return query(
            self.db,
            f"SELECT {self.fields} FROM {self.table}{where} ORDER BY id",
            id=record_id,
            site=site_id,
        )

    def insert(self, values):
        cols = ",".join(values)
        params = ",".join(":" + k for k in values)
        return one(
            self.db,
            f"INSERT INTO {self.table} ({cols}) VALUES ({params}) RETURNING {self.fields}",
            **values,
        )

    def update(self, record_id, values):
        assignments = ",".join(k + "=:" + k for k in values)
        return one(
            self.db,
            f"UPDATE {self.table} SET {assignments} WHERE id=:id RETURNING {self.fields}",
            id=record_id,
            **values,
        )


def lock_account(db, record_id):
    return one(db, "SELECT id FROM accounts WHERE id=:id FOR UPDATE", id=record_id)


def has_jobs(db, record_id):
    return one(
        db,
        """SELECT id FROM requests WHERE technician_id=:id
        AND status IN ('assigned','working','review') LIMIT 1""",
        id=record_id,
    )


def delete_category(db, record_id):
    return one(db, "DELETE FROM categories WHERE id=:id RETURNING id", id=record_id)


def active_technicians(db):
    return query(
        db,
        "SELECT id,name FROM accounts WHERE active AND role='technician' ORDER BY id",
    ).all()
