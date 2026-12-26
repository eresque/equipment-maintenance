import hashlib
import secrets
from argon2.exceptions import VerifyMismatchError
from contracts import Problem, Session, require
from db import hasher
import access_repository as store


dummy = hasher.hash(secrets.token_hex())


def digest(value):
    return hashlib.sha256((value or "").encode()).hexdigest()


def authenticate(db, token):
    user = store.session_user(db, digest(token))
    if not user:
        raise Problem(401, "Войдите в систему")
    return user


def sign_in(db, data, token):
    user = store.account_by_login(db, data.login)
    try:
        hasher.verify(
            user.password_hash if user else dummy, data.password.get_secret_value()
        )
    except VerifyMismatchError:
        user = None
    if not user or not user.active:
        raise Problem(401, "Неверный логин или пароль")
    value = secrets.token_urlsafe(32)
    store.issue_session(
        db, digest(token), Session(token_hash=digest(value), account_id=user.id)
    )
    return user, value


def sign_out(db, token):
    store.revoke_session(db, digest(token))


def journal(db, user):
    require(user, "admin")
    return store.recent_entries(db)
