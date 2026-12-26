import catalog_repository as store
from access_repository import audit, revoke_all
from contracts import (
    Account,
    Category,
    Equipment,
    Machine,
    Named,
    Profile,
    Site,
    Problem,
    require,
)
from db import hasher

CATALOGS = {
    "equipment": (Equipment, Machine, "dispatcher"),
    "accounts": (Account, Profile, "admin"),
    "sites": (Named, Site, "admin"),
    "categories": (Named, Category, "admin"),
}


def read(db, user, table, record_id=None):
    site = None
    if table == "equipment" and user.role == "operator":
        site = user.site_id
    else:
        require(user, "admin", *(["dispatcher"] if table != "accounts" else []))
    result = store.CatalogRepository(db, table, CATALOGS[table][1]).read(
        record_id, site
    )
    if record_id is None:
        return result.all()
    return existing(result.first())


def existing(row):
    if not row:
        raise Problem(404, "Запись не найдена")
    return row


def prepare_account(db, user, record_id, values):
    disabling = values.get("active") is False
    if record_id == user.id and (values.get("role", "admin") != "admin" or disabling):
        raise Problem(409, "Нельзя отключить свою учётную запись или снять свою роль")
    existing(store.lock_account(db, record_id))
    if disabling or values.get("role", "technician") != "technician":
        if store.has_jobs(db, record_id):
            raise Problem(409, "У техника есть незавершённые работы")
    revoke_all(db, record_id)


def save(db, user, table, data, record_id=None):
    _, output, writer = CATALOGS[table]
    require(user, writer)
    values = data.model_dump(exclude_unset=record_id is not None)
    if not values:
        raise Problem(422, "Укажите поля для изменения")
    if "password" in values:
        values["password_hash"] = hasher.hash(values.pop("password").get_secret_value())
    repo = store.CatalogRepository(db, table, output)
    if record_id is None:
        row = repo.insert(values)
    else:
        if table == "accounts":
            prepare_account(db, user, record_id, values)
        row = existing(repo.update(record_id, values))
    audit(db, user, "update" if record_id is not None else "create", table, row.id)
    return row


def delete_category(db, user, record_id):
    require(user, "admin")
    existing(store.delete_category(db, record_id))
    audit(db, user, "delete", "categories", record_id)


def technicians(db, user):
    require(user, "dispatcher")
    return store.active_technicians(db)
