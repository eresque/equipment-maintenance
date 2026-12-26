from fastapi import FastAPI, Depends
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from sqlalchemy.exc import IntegrityError
import security
import catalog
import tickets
from security import DB, User
from contracts import Error, Problem, Health, ClientReport
from access_repository import check_database
from sqlalchemy.exc import OperationalError, TimeoutError as PoolTimeout
import logging

messages = {
    401: "Требуется вход",
    403: "Доступ запрещён",
    404: "Запись не найдена",
    409: "Конфликт данных",
    422: "Проверьте поля",
    503: "База данных недоступна",
}
app = FastAPI(
    title="Техпост",
    version="1.1",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    redoc_url=None,
    description="Выполните POST /session. Для всех изменений укажите X-Requested-With = Techpost. Даты передавайте с часовым поясом.",
    dependencies=[Depends(security.csrf)],
    responses={s: {"model": Error, "description": m} for s, m in messages.items()},
)
for router, tag in [
    (security.router, "Доступ"),
    (catalog.router, "Справочники"),
    (tickets.router, "Заявки"),
]:
    app.include_router(router, prefix="/api/v1", tags=[tag])


@app.get("/api/v1/health", response_model=Health)
def health(db: DB):
    check_database(db)
    return {"ok": True}


@app.exception_handler(Problem)
async def failed(request, exc):
    return JSONResponse(
        status_code=exc.status,
        content={
            "code": {
                401: "unauthorized",
                403: "forbidden",
                404: "not_found",
                409: "conflict",
                422: "invalid",
                503: "unavailable",
            }[exc.status],
            "message": exc.message,
            "field": exc.field,
        },
    )


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    field = str(exc.errors()[0]["loc"][-1])
    message = {
        "result": "Опишите выполненную работу",
        "description": "Введите описание до 500 символов",
        "reason": "Укажите причину",
        "text": "Введите комментарий",
        "password": "Проверьте длину пароля",
    }.get(field, "Проверьте значение поля " + field)
    return await failed(request, Problem(422, message, field))


@app.exception_handler(IntegrityError)
async def conflict(request, exc):
    return await failed(
        request, Problem(409, "Нарушена уникальность или связь с другой записью")
    )


@app.exception_handler(OperationalError)
@app.exception_handler(PoolTimeout)
async def unavailable(request, exc):
    return await failed(
        request, Problem(503, "Сервис временно недоступен. Повторите попытку")
    )


@app.post("/api/v1/client-errors", status_code=204, tags=["Диагностика"])
def report_error(data: ClientReport, user: User):
    # Fixed categories only. No exception messages, URLs or user identifiers.
    logging.getLogger("uvicorn.error").warning("client_error kind=%s", data.kind)
