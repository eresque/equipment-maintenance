"""Persistence for the request queue. All calls share the request transaction."""

from db import one, query
from contracts import Problem, require, WorkLog
from access_repository import audit


class ByNumber:
    sql = "r.id DESC"


class ByDeadline:
    sql = "r.due_at NULLS LAST,r.id DESC"


class ByPriority:
    sql = "CASE r.priority WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END,r.id DESC"


ORDERS = {"id": ByNumber, "priority": ByPriority, "due_at": ByDeadline}


LATE = "(r.due_at IS NOT NULL AND r.due_at<now() AND r.status NOT IN ('closed','cancelled'))"
JOIN = """ FROM requests r JOIN equipment e ON e.id=r.equipment_id
    JOIN sites s ON s.id=e.site_id LEFT JOIN accounts a ON a.id=r.technician_id
    LEFT JOIN categories c ON c.id=r.category_id """
SELECT = f"""SELECT r.id,r.version,r.author_id,r.equipment_id,r.description,r.created_at,r.status,
    r.technician_id,r.category_id,r.priority,r.due_at,e.name AS equipment_name,e.inventory_no,
    a.name AS technician,c.name AS category,s.name AS site,{LATE} AS overdue {JOIN}"""


def scope(user):
    require(user, "operator", "technician", "dispatcher")
    return {
        "operator": "r.author_id=:uid",
        "technician": "r.technician_id=:uid",
        "dispatcher": "true",
    }[user.role]


class PostgresRepository:
    def __init__(self, db, user):
        self.db = db
        self.user = user
        self.visibility = scope(user)

    def get_visible(self, id, lock=False):
        row = one(
            self.db,
            SELECT
            + " WHERE r.id=:id AND "
            + self.visibility
            + (" FOR UPDATE OF r" if lock else ""),
            uid=self.user.id,
            id=id,
        )
        if not row:
            raise Problem(404, "Заявка не найдена")
        return row

    def page(
        self,
        order,
        *,
        q,
        status,
        technician_id,
        equipment_id,
        priority,
        overdue,
        page,
        limit,
    ):
        db, user = self.db, self.user
        conditions = [self.visibility]
        params = {"uid": user.id, "limit": limit, "offset": (page - 1) * limit}
        for key, value in dict(
            status=status,
            technician_id=technician_id,
            equipment_id=equipment_id,
            priority=priority,
        ).items():
            if value is not None:
                conditions.append(f"r.{key}=:{key}")
                params[key] = value
        if overdue is not None:
            conditions.append(LATE if overdue else "NOT " + LATE)
        source = " FROM requests r"
        if q.strip():
            source += " JOIN equipment e ON e.id=r.equipment_id"
            conditions.append(
                "strpos(lower(concat_ws(' ',r.id,e.inventory_no,e.name,r.description)),lower(:q))>0"
            )
            params["q"] = q.strip().removeprefix("№")
        where = " WHERE " + " AND ".join(conditions)
        total = one(db, "SELECT count(*) AS n" + source + where, **params).n
        # Skip only narrow ids. Join the four reference tables for the requested page.
        page_sql = (
            "SELECT r.id"
            + source
            + where
            + " ORDER BY "
            + order.sql
            + " LIMIT :limit OFFSET :offset"
        )
        rows = query(
            db,
            "WITH page_ids AS MATERIALIZED ("
            + page_sql
            + ") "
            + SELECT
            + " JOIN page_ids p ON p.id=r.id ORDER BY "
            + order.sql,
            **params,
        ).all()
        return {"items": rows, "total": total}

    def counts(self):
        condition = self.visibility
        return query(
            self.db,
            f"""SELECT status, count(*) AS n, count(*) FILTER (WHERE {LATE}) AS late,
                   min(due_at) FILTER (WHERE due_at >= now()
                     AND status NOT IN ('closed','cancelled')) AS next_deadline
            FROM requests r WHERE {condition} GROUP BY status""",
            uid=self.user.id,
        )

    def events(self, id):
        db, user = self.db, self.user
        visibility = self.visibility
        rows = query(
            db,
            f"""SELECT e.actor_id,a.name AS actor,e.action,e.previous_status,e.next_status,e.occurred_at,
            e.version,e.reason,w.text FROM requests r
            JOIN request_events e ON e.request_id=r.id
            JOIN accounts a ON a.id=e.actor_id
            LEFT JOIN work_log w ON w.request_id=e.request_id AND w.version=e.version
            WHERE r.id=:id AND {visibility} ORDER BY e.version""",
            id=id,
            uid=user.id,
        ).all()
        # Creation always inserts the first event in the same transaction.
        if not rows:
            raise Problem(404, "Заявка не найдена")
        return rows

    def _record(self, row, action, before=None, reason=None, work=None):
        db, user = self.db, self.user
        query(
            db,
            """INSERT INTO request_events(request_id,actor_id,action,previous_status,next_status,version,reason)
              VALUES (:id,:actor,:action,:before,:after,:version,:reason)""",
            id=row.id,
            actor=user.id,
            action=action,
            before=before,
            after=row.status,
            version=row.version,
            reason=reason,
        )
        if work:
            query(
                db,
                """INSERT INTO work_log(request_id,author_id,version,kind,text)
                  VALUES (:request_id,:author_id,:version,:kind,:text)""",
                **WorkLog(
                    request_id=row.id,
                    author_id=user.id,
                    version=row.version,
                    kind="comment" if action == "comments" else "result",
                    text=work,
                ).model_dump(),
            )
        audit(db, user, action, "requests", row.id)

    def previous(self, key):
        db, user = self.db, self.user
        # Serialize retries for a single author, including a lost response after commit.
        one(db, "SELECT id FROM accounts WHERE id=:id FOR UPDATE", id=user.id)
        return one(
            db,
            "SELECT id,equipment_id,initial_description FROM requests WHERE author_id=:uid AND retry_key=:key",
            uid=user.id,
            key=key,
        )

    def create(self, data, idempotency_key):
        db, user = self.db, self.user
        if not one(
            db,
            "SELECT id FROM equipment WHERE id=:id AND site_id=:site AND active FOR SHARE",
            id=data.equipment_id,
            site=user.site_id,
        ):
            raise Problem(404, "Оборудование недоступно", "equipment_id")
        row = one(
            db,
            """INSERT INTO requests(equipment_id,author_id,description,retry_key,initial_description)
            VALUES (:equipment_id,:uid,:description,:key,:description) RETURNING id,status,version""",
            uid=user.id,
            key=idempotency_key,
            **data.model_dump(),
        )
        self._record(row, "create")
        return self.get_visible(row.id)

    def check_assignment(self, data):
        db = self.db
        if not one(
            db,
            "SELECT id FROM accounts WHERE id=:id AND role='technician' AND active FOR SHARE",
            id=data.technician_id,
        ):
            raise Problem(422, "Выберите активного техника", "technician_id")
        if not one(
            db,
            "SELECT id FROM categories WHERE id=:id FOR SHARE",
            id=data.category_id,
        ):
            raise Problem(422, "Выберите категорию", "category_id")

    def save_with_event(self, current, action, after, data, fields):
        db = self.db
        id = current.id
        updates = "".join(f",{field}=:{field}" for field in fields)
        row = one(
            db,
            "UPDATE requests SET status=:after, version=version+1"
            + updates
            + " WHERE id=:id RETURNING id,status,version",
            id=id,
            after=after,
            **fields,
        )
        self._record(
            row,
            action,
            current.status,
            getattr(data, "reason", None),
            getattr(data, "result", None) or getattr(data, "text", None),
        )
        return self.get_visible(id)
