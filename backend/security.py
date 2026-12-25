import hashlib
import os
import secrets
from typing import Annotated
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, Depends, Header, Request, Response
from fastapi.security import APIKeyCookie
from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator
from db import engine, hasher, one, query


class Problem(Exception):
    def __init__(self, status, message, field=None):
        self.status, self.message, self.field = status, message, field


class Error(BaseModel):
    code: str
    message: str
    field: str | None = None


RecordId = Annotated[int, Field(gt=0, le=2147483647)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    @field_validator("*")
    @classmethod
    def postgres_text(cls, value):
        if isinstance(value, str) and "\x00" in value:
            raise ValueError("Недопустимый символ в тексте")
        return value


class Login(Input):
    login: str = Field(min_length=1, max_length=50)
    password: SecretStr = Field(min_length=1, max_length=128)


class Profile(BaseModel):
    id: int
    login: str
    name: str
    role: str
    site_id: int
    active: bool


def connection():
    with engine.begin() as db:
        yield db


DB = Annotated[object, Depends(connection)]
cookie = APIKeyCookie(name="session", auto_error=False)
Token = Annotated[str | None, Depends(cookie)]
router = APIRouter()
dummy = hasher.hash(secrets.token_hex())


def digest(value):
    return hashlib.sha256((value or "").encode()).hexdigest()


def csrf(
    request: Request,
    x_requested_with: Annotated[
        str | None, Header(description="Для записи передайте Techpost")
    ] = None,
):
    # Cross-origin scripts cannot set this header without a successful CORS preflight.
    if (
        request.method not in {"GET", "HEAD", "OPTIONS"}
        and x_requested_with != "Techpost"
    ):
        raise Problem(403, "Нужен заголовок X-Requested-With со значением Techpost")


def current(db: DB, token: Token):
    user = one(
        db,
        """SELECT a.id,login,name,role,site_id,active,now() AS checked_at,
        (SELECT revision FROM summary_epoch) AS summary_revision FROM accounts a
        JOIN sessions s ON s.account_id=a.id WHERE s.token_hash=:token AND s.expires_at>now() AND active""",
        token=digest(token),
    )
    if not user:
        raise Problem(401, "Войдите в систему")
    return user


User = Annotated[dict, Depends(current)]


def require(user, *roles):
    if user["role"] not in roles:
        raise Problem(403, "Действие недоступно для вашей роли")


@router.post("/session", response_model=Profile)
def login(data: Login, response: Response, db: DB, token: Token):
    user = one(
        db, "SELECT * FROM accounts WHERE login=:login FOR SHARE", login=data.login
    )
    try:
        hasher.verify(
            user.password_hash if user else dummy, data.password.get_secret_value()
        )
    except VerifyMismatchError:
        user = None
    if not user or not user.active:
        raise Problem(401, "Неверный логин или пароль")
    query(
        db,
        "DELETE FROM sessions WHERE token_hash=:token OR expires_at<=now()",
        token=digest(token),
    )
    value = secrets.token_urlsafe(32)
    query(
        db,
        "INSERT INTO sessions VALUES (:token,:id,now()+interval '8 hours')",
        token=digest(value),
        id=user.id,
    )
    response.set_cookie(
        "session",
        value,
        max_age=28800,
        httponly=True,
        samesite="strict",
        secure=os.getenv("COOKIE_SECURE") == "1",
        path="/api",
    )
    return user


@router.get("/session", response_model=Profile)
def profile(user: User):
    return user


@router.delete("/session", status_code=204)
def logout(response: Response, db: DB, token: Token):
    query(db, "DELETE FROM sessions WHERE token_hash=:token", token=digest(token))
    response.delete_cookie("session", path="/api")


def audit(db, user, action, entity, entity_id):
    query(
        db,
        "INSERT INTO audit(actor_id,action,entity,entity_id) VALUES (:actor,:action,:entity,:id)",
        actor=user.id,
        action=action,
        entity=entity,
        id=entity_id,
    )


@router.get("/audit")
def journal(db: DB, user: User):
    require(user, "admin")
    return query(
        db,
        "SELECT a.*,u.login FROM audit a JOIN accounts u ON a.actor_id=u.id ORDER BY a.id DESC LIMIT 200",
    ).all()
