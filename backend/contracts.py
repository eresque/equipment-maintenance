from datetime import datetime
from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator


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


class Site(Item):
    """Производственный участок."""


class Category(Item):
    """Категория работ."""


class Health(BaseModel):
    ok: bool


class ClientReport(Input):
    kind: Literal["render", "network", "server", "runtime"]


class AuditEntry(BaseModel):
    id: int
    actor_id: int
    login: str
    action: str
    entity: str
    entity_id: int
    occurred_at: datetime


class WorkLog(Input):
    request_id: RecordId
    author_id: RecordId
    version: int
    kind: Literal["comment", "result"]
    text: str = Field(min_length=1, max_length=500)


class Session(BaseModel):
    token_hash: str = Field(repr=False)
    account_id: RecordId


class SummaryEpoch(BaseModel):
    revision: str


def require(user, *roles):
    if user["role"] not in roles:
        raise Problem(403, "Действие недоступно для вашей роли")
