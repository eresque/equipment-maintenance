from datetime import datetime, UTC
from typing import Annotated, Literal
from fastapi import APIRouter, Header, Query, Response
from summary_cache import cache, FIELDS, TTL, summary_key
from pydantic import AwareDatetime, BaseModel, Field
from db import one, query
from security import DB, User, Input, Problem, require, audit

router = APIRouter()
Note = Annotated[str, Field(min_length=1, max_length=500)]
Priority = Literal["low", "medium", "high"]
Status = Literal["new", "assigned", "working", "review", "closed", "cancelled"]


class Create(Input):
    equipment_id: int
    description: Note


class Version(Input):
    version: int = Field(ge=1)


class Edit(Version):
    description: Note


class Reason(Version):
    reason: Note


class Result(Version):
    result: Note


class Comment(Version):
    text: Note


class Assignment(Version):
    technician_id: int
    category_id: int
    priority: Priority
    due_at: AwareDatetime


class Ticket(Create):
    id: int
    version: int
    author_id: int
    created_at: datetime
    technician_id: int | None
    category_id: int | None
    priority: Priority | None
    due_at: datetime | None
    status: Status
    equipment_name: str
    inventory_no: str
    technician: str | None
    category: str | None
    site: str
    overdue: bool


class Page(BaseModel):
    items: list[Ticket]
    total: int


class Event(BaseModel):
    actor_id: int
    actor: str
    action: str
    previous_status: Status | None
    next_status: Status
    occurred_at: datetime
    version: int
    reason: str | None
    text: str | None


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


def ticket(db, user, id, lock=False):
    row = one(
        db,
        SELECT
        + " WHERE r.id=:id AND "
        + scope(user)
        + (" FOR UPDATE OF r" if lock else ""),
        uid=user.id,
        id=id,
    )
    if not row:
        raise Problem(404, "Заявка не найдена")
    return row


@router.get("/requests", response_model=Page)
def listing(
    db: DB,
    user: User,
    q: str = Query("", max_length=100),
    status: Status | None = None,
    technician_id: int | None = None,
    equipment_id: int | None = None,
    priority: Priority | None = None,
    overdue: bool | None = None,
    sort: Literal["id", "due_at", "priority"] = "id",
    page: int = Query(1, ge=1, le=1000000),
    limit: int = Query(25, ge=1, le=100),
):
    conditions = [scope(user)]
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
    order = {
        "id": "r.id DESC",
        "due_at": "r.due_at NULLS LAST,r.id DESC",
        "priority": "CASE r.priority WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END,r.id DESC",
    }[sort]
    total = one(db, "SELECT count(*) AS n" + source + where, **params).n
    # Skip only narrow ids. Join the four reference tables for the requested page.
    page_sql = (
        "SELECT r.id"
        + source
        + where
        + " ORDER BY "
        + order
        + " LIMIT :limit OFFSET :offset"
    )
    rows = query(
        db,
        "WITH page_ids AS MATERIALIZED ("
        + page_sql
        + ") "
        + SELECT
        + " JOIN page_ids p ON p.id=r.id ORDER BY "
        + order,
        **params,
    ).all()
    return {"items": rows, "total": total}


@router.get("/summary", response_model=dict[str, int])
def summary(db: DB, user: User, response: Response):
    condition = scope(user)
    key = summary_key(user)
    response.headers["Cache-Control"] = "no-store"
    cached = cache.read(key)
    if cached is not None:
        response.headers["X-Summary-Cache"] = "HIT"
        return cached

    counts = dict.fromkeys(FIELDS, 0)
    expires = user.checked_at + TTL
    for row in query(
        db,
        f"""SELECT status, count(*) AS n, count(*) FILTER (WHERE {LATE}) AS late,
                   min(due_at) FILTER (WHERE due_at >= now()
                     AND status NOT IN ('closed','cancelled')) AS next_deadline
            FROM requests r WHERE {condition} GROUP BY status""",
        uid=user.id,
    ):
        counts[row.status] = row.n
        counts["total"] += row.n
        counts["overdue"] += row.late
        if row.next_deadline:
            expires = min(expires, row.next_deadline)
    stored = cache.write(key, counts, expires)
    response.headers["X-Summary-Cache"] = "MISS" if stored else "BYPASS"
    return counts


@router.get("/requests/{id}", response_model=Ticket)
def detail(id: int, db: DB, user: User):
    return ticket(db, user, id)


@router.get("/requests/{id}/events", response_model=list[Event])
def events(id: int, db: DB, user: User):
    visibility = scope(user)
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


def record(db, user, row, action, before=None, reason=None, work=None):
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
              VALUES (:id,:actor,:version,:kind,:work)""",
            id=row.id,
            actor=user.id,
            version=row.version,
            kind="comment" if action == "comments" else "result",
            work=work,
        )
    audit(db, user, action, "requests", row.id)


@router.post("/requests", status_code=201, response_model=Ticket)
def create(
    data: Create,
    db: DB,
    user: User,
    idempotency_key: Annotated[str, Header(pattern=r"^[a-zA-Z0-9._-]{1,100}$")],
):
    require(user, "operator")
    # Serialize retries for a single author, including a lost response after commit.
    one(db, "SELECT id FROM accounts WHERE id=:id FOR UPDATE", id=user.id)
    previous = one(
        db,
        "SELECT id,equipment_id,initial_description FROM requests WHERE author_id=:uid AND retry_key=:key",
        uid=user.id,
        key=idempotency_key,
    )
    if previous:
        if (
            previous.equipment_id != data.equipment_id
            or previous.initial_description != data.description
        ):
            raise Problem(409, "Этот ключ уже использован для другой заявки")
        return ticket(db, user, previous.id)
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
    record(db, user, row, "create")
    return ticket(db, user, row.id)


def command(action, role, before, after, model):
    path = "/requests/{id}" + ("/" + action if action != "edit" else "")
    method = router.patch if action == "edit" else router.post

    @method(path, response_model=Ticket, name=action + "_request")
    def apply(id: int, data: model, db: DB, user: User):
        require(user, role)
        current = ticket(db, user, id, lock=True)
        if current.version != data.version or current.status != before:
            raise Problem(409, "Заявка изменилась. Обновите карточку")
        fields = {}
        if action == "assign":
            if data.due_at <= datetime.now(UTC):
                raise Problem(422, "Укажите будущий срок", "due_at")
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
            fields = data.model_dump(exclude={"version"})
        if action == "edit":
            fields["description"] = data.description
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
        record(
            db,
            user,
            row,
            action,
            before,
            getattr(data, "reason", None),
            getattr(data, "result", None) or getattr(data, "text", None),
        )
        return ticket(db, user, id)


command("edit", "operator", "new", "new", Edit)
command("cancel", "operator", "new", "cancelled", Reason)
command("assign", "dispatcher", "new", "assigned", Assignment)
command("start", "technician", "assigned", "working", Version)
command("comments", "technician", "working", "working", Comment)
command("submit", "technician", "working", "review", Result)
command("return", "dispatcher", "review", "working", Reason)
command("accept", "dispatcher", "review", "closed", Version)
