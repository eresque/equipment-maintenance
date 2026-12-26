from datetime import datetime
from typing import Annotated, Literal
from fastapi import APIRouter, Header, Query, Response
from summary_cache import cache, FIELDS, TTL, summary_key
from pydantic import AwareDatetime, BaseModel, Field
from request_repository import PostgresRepository, ORDERS
from request_service import RequestService
from security import DB, User
from contracts import RecordId, Input

router = APIRouter()
Note = Annotated[str, Field(min_length=1, max_length=500)]
Priority = Literal["low", "medium", "high"]
Status = Literal["new", "assigned", "working", "review", "closed", "cancelled"]


class Create(Input):
    equipment_id: RecordId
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
    technician_id: RecordId
    category_id: RecordId
    priority: Priority
    due_at: AwareDatetime


class Ticket(Create):
    id: int
    version: int
    author_id: int
    created_at: datetime
    technician_id: RecordId | None
    category_id: RecordId | None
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


@router.get("/requests", response_model=Page)
def listing(
    db: DB,
    user: User,
    q: str = Query("", max_length=100, pattern=r"^[^\x00]*$"),
    status: Status | None = None,
    technician_id: RecordId | None = None,
    equipment_id: RecordId | None = None,
    priority: Priority | None = None,
    overdue: bool | None = None,
    sort: Literal["id", "due_at", "priority"] = "id",
    page: int = Query(1, ge=1, le=1000000),
    limit: int = Query(25, ge=1, le=100),
):
    return PostgresRepository(db, user).page(
        ORDERS[sort],
        q=q,
        status=status,
        technician_id=technician_id,
        equipment_id=equipment_id,
        priority=priority,
        overdue=overdue,
        page=page,
        limit=limit,
    )


@router.get("/summary", response_model=dict[str, int])
def summary(db: DB, user: User, response: Response):
    repository = PostgresRepository(db, user)
    key = summary_key(user)
    response.headers["Cache-Control"] = "no-store"
    cached = cache.read(key)
    if cached is not None:
        response.headers["X-Summary-Cache"] = "HIT"
        return cached

    counts = dict.fromkeys(FIELDS, 0)
    expires = user.checked_at + TTL
    for row in repository.counts():
        counts[row.status] = row.n
        counts["total"] += row.n
        counts["overdue"] += row.late
        if row.next_deadline:
            expires = min(expires, row.next_deadline)
    stored = cache.write(key, counts, expires)
    response.headers["X-Summary-Cache"] = "MISS" if stored else "BYPASS"
    return counts


@router.get("/requests/{id}", response_model=Ticket)
def detail(id: RecordId, db: DB, user: User):
    return PostgresRepository(db, user).get_visible(id)


@router.get("/requests/{id}/events", response_model=list[Event])
def events(id: RecordId, db: DB, user: User):
    return PostgresRepository(db, user).events(id)


@router.post("/requests", status_code=201, response_model=Ticket)
def create(
    data: Create,
    db: DB,
    user: User,
    idempotency_key: Annotated[str, Header(pattern=r"^[a-zA-Z0-9._-]{1,100}$")],
):
    return RequestService(PostgresRepository(db, user)).create(data, idempotency_key)


def command(action, model):
    path = "/requests/{id}" + ("/" + action if action != "edit" else "")
    method = router.patch if action == "edit" else router.post

    @method(path, response_model=Ticket, name=action + "_request")
    def apply(id: RecordId, data: model, db: DB, user: User):
        return RequestService(PostgresRepository(db, user)).apply(id, action, data)


command("edit", Edit)
command("cancel", Reason)
command("assign", Assignment)
command("start", Version)
command("comments", Comment)
command("submit", Result)
command("return", Reason)
command("accept", Version)
