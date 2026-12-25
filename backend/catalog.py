from typing import Annotated, Literal
from fastapi import APIRouter
from pydantic import Field, SecretStr, create_model
from db import hasher, one, query
from security import DB, User, RecordId, Input, Profile, Problem, audit, require

router = APIRouter()
Name = Annotated[str, Field(min_length=1, max_length=100)]


class Named(Input):
    name: Name


class Item(Named):
    id: int


class Equipment(Named):
    inventory_no: str = Field(min_length=1, max_length=50)
    model: str = Field(default="", max_length=100)
    site_id: RecordId
    active: bool = True


class Machine(Equipment):
    id: int


class Account(Named):
    login: str = Field(pattern=r"^[a-zA-Z0-9._-]{1,50}$")
    password: SecretStr = Field(min_length=12, max_length=128)
    site_id: RecordId
    role: Literal["admin", "operator", "dispatcher", "technician"]
    active: bool = True


# Only these server-defined tables, columns and projections enter SQL identifiers.
def routes(table, form, output, writer):
    path = "/" + table
    patch = create_model(
        table.title() + "Patch",
        __base__=Input,
        **{k: (v.rebuild_annotation(), None) for k, v in form.model_fields.items()},
    )
    fields = ",".join(output.model_fields)

    def scope(user):
        if table == "equipment" and user.role == "operator":
            return "active AND site_id=:site"
        require(user, "admin", *(["dispatcher"] if table != "accounts" else []))
        return "true"

    @router.get(path, response_model=list[output], name="list_" + table)
    def listing(db: DB, user: User):
        return query(
            db,
            f"SELECT {fields} FROM {table} WHERE {scope(user)} ORDER BY id",
            site=user.site_id,
        ).all()

    @router.get(path + "/{id}", response_model=output, name="read_" + table)
    def read(id: RecordId, db: DB, user: User):
        row = one(
            db,
            f"SELECT {fields} FROM {table} WHERE id=:id AND {scope(user)}",
            id=id,
            site=user.site_id,
        )
        if not row:
            raise Problem(404, "Запись не найдена")
        return row

    def save(db, user, data, id=None):
        require(user, writer)
        values = data.model_dump(exclude_unset=id is not None)
        if not values:
            raise Problem(422, "Укажите поля для изменения")
        if "password" in values:
            values["password_hash"] = hasher.hash(
                values.pop("password").get_secret_value()
            )
        if id is None:
            cols = ",".join(values)
            params = ",".join(":" + k for k in values)
            row = one(
                db,
                f"INSERT INTO {table} ({cols}) VALUES ({params}) RETURNING {fields}",
                **values,
            )
        else:
            if table == "accounts":
                if id == user.id and (
                    "role" in values
                    and values["role"] != "admin"
                    or values.get("active") is False
                ):
                    raise Problem(
                        409, "Нельзя отключить свою учётную запись или снять свою роль"
                    )
                one(db, "SELECT id FROM accounts WHERE id=:id FOR UPDATE", id=id)
                if (
                    values.get("active") is False
                    or values.get("role", "technician") != "technician"
                ) and one(
                    db,
                    "SELECT id FROM requests WHERE technician_id=:id AND status IN ('assigned','working','review')",
                    id=id,
                ):
                    raise Problem(409, "У техника есть незавершённые работы")
                query(db, "DELETE FROM sessions WHERE account_id=:id", id=id)
            assignments = ",".join(k + "=:" + k for k in values)
            row = one(
                db,
                f"UPDATE {table} SET {assignments} WHERE id=:id RETURNING {fields}",
                id=id,
                **values,
            )
            if not row:
                raise Problem(404, "Запись не найдена")
        audit(db, user, "update" if id is not None else "create", table, row.id)
        return row

    @router.post(path, status_code=201, response_model=output, name="add_" + table)
    def add(data: form, db: DB, user: User):
        return save(db, user, data)

    @router.patch(path + "/{id}", response_model=output, name="edit_" + table)
    def edit(id: RecordId, data: patch, db: DB, user: User):
        return save(db, user, data, id)


routes("equipment", Equipment, Machine, "dispatcher")
routes("accounts", Account, Profile, "admin")
routes("sites", Named, Item, "admin")
routes("categories", Named, Item, "admin")


@router.delete("/categories/{id}", status_code=204)
def delete_category(id: RecordId, db: DB, user: User):
    require(user, "admin")
    if not one(db, "DELETE FROM categories WHERE id=:id RETURNING id", id=id):
        raise Problem(404, "Категория не найдена")
    audit(db, user, "delete", "categories", id)


@router.get("/technicians", response_model=list[Item])
def technicians(db: DB, user: User):
    require(user, "dispatcher")
    return query(
        db,
        "SELECT id,name FROM accounts WHERE active AND role='technician' ORDER BY id",
    ).all()
