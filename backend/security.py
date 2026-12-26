import os
from typing import Annotated
from fastapi import APIRouter, Depends, Header, Request, Response
from fastapi.security import APIKeyCookie
from db import engine
from contracts import Login, Profile, Problem, AuditEntry
import access_service


def connection():
    with engine.begin() as db:
        yield db


DB = Annotated[object, Depends(connection)]
cookie = APIKeyCookie(name="session", auto_error=False)
Token = Annotated[str | None, Depends(cookie)]
router = APIRouter()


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
    return access_service.authenticate(db, token)


User = Annotated[dict, Depends(current)]


@router.post("/session", response_model=Profile)
def login(data: Login, response: Response, db: DB, token: Token):
    user, value = access_service.sign_in(db, data, token)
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
    access_service.sign_out(db, token)
    response.delete_cookie("session", path="/api")


@router.get("/audit", response_model=list[AuditEntry])
def journal(db: DB, user: User):
    return access_service.journal(db, user)
