from db import one, query


def check_database(db):
    one(db, "SELECT id FROM accounts LIMIT 1")


def session_user(db, token_hash):
    return one(
        db,
        """SELECT a.id,login,name,role,site_id,active,now() AS checked_at,
        (SELECT revision FROM summary_epoch) AS summary_revision FROM accounts a
        JOIN sessions s ON s.account_id=a.id WHERE s.token_hash=:token AND s.expires_at>now() AND active""",
        token=token_hash,
    )


def account_by_login(db, login):
    return one(db, "SELECT * FROM accounts WHERE login=:login FOR SHARE", login=login)


def issue_session(db, previous_hash, session):
    query(
        db,
        "DELETE FROM sessions WHERE token_hash=:token OR expires_at<=now()",
        token=previous_hash,
    )
    query(
        db,
        """INSERT INTO sessions(token_hash, account_id, expires_at)
        VALUES (:token_hash,:account_id,now()+interval '8 hours')""",
        **session.model_dump(),
    )


def revoke_session(db, token_hash):
    query(db, "DELETE FROM sessions WHERE token_hash=:token", token=token_hash)


def revoke_all(db, account_id):
    query(db, "DELETE FROM sessions WHERE account_id=:id", id=account_id)


def audit(db, user, action, entity, entity_id):
    query(
        db,
        "INSERT INTO audit(actor_id,action,entity,entity_id) VALUES (:actor,:action,:entity,:id)",
        actor=user.id,
        action=action,
        entity=entity,
        id=entity_id,
    )


def recent_entries(db):
    return query(
        db,
        "SELECT a.*,u.login FROM audit a JOIN accounts u ON a.actor_id=u.id ORDER BY a.id DESC LIMIT 200",
    ).all()
