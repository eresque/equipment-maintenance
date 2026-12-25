import os
from sqlalchemy import URL, create_engine, text
from argon2 import PasswordHasher

hasher = PasswordHasher()
engine = create_engine(
    URL.create(
        "postgresql+psycopg",
        username="maintenance",
        host=os.environ["DB_HOST"],
        database="maintenance",
        password=os.environ["DB_PASSWORD"],
    ),
    pool_pre_ping=True,
    hide_parameters=True,
)


def query(db, sql, **params):
    return db.execute(text(sql), params).mappings()


def one(db, sql, **params):
    return query(db, sql, **params).first()
