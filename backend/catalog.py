from fastapi import APIRouter
from pydantic import create_model
from contracts import Input, Item, RecordId
from security import DB, User
import catalog_service as service

router = APIRouter()


def routes(table, form, output):
    path = "/" + table
    patch = create_model(
        table.title() + "Patch",
        __base__=Input,
        **{k: (v.rebuild_annotation(), None) for k, v in form.model_fields.items()},
    )

    @router.get(path, response_model=list[output], name="list_" + table)
    def listing(db: DB, user: User):
        return service.read(db, user, table)

    @router.get(path + "/{id}", response_model=output, name="read_" + table)
    def read(id: RecordId, db: DB, user: User):
        return service.read(db, user, table, id)

    @router.post(path, status_code=201, response_model=output, name="add_" + table)
    def add(data: form, db: DB, user: User):
        return service.save(db, user, table, data)

    @router.patch(path + "/{id}", response_model=output, name="edit_" + table)
    def edit(id: RecordId, data: patch, db: DB, user: User):
        return service.save(db, user, table, data, id)


for table, (form, output, _) in service.CATALOGS.items():
    routes(table, form, output)


@router.delete("/categories/{id}", status_code=204)
def delete_category(id: RecordId, db: DB, user: User):
    service.delete_category(db, user, id)


@router.get("/technicians", response_model=list[Item])
def technicians(db: DB, user: User):
    return service.technicians(db, user)
