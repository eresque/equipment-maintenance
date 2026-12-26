# Примеры REST API

[Инструкция](api.md) · [Права, поля и переходы](design.md) · [Все параметры OpenAPI](http://127.0.0.1:8080/api/docs)

Примеры получены в Docker через TestClient на PostgreSQL. В каждом примере указана одна допустимая роль. Для входа используйте локальный пароль вместо `<PASSWORD>`, для назначения замените `<ISO-8601>` будущей датой со смещением часового пояса. В ответах метки времени также заменены. Cookie сессии передаётся автоматически и здесь не публикуется.

Порядок соответствует чистому учебному набору. Для каждой роли используется собственный сеанс. В работе с заявкой №107 после возврата техник повторно выполняет submit с версией 6 и результатом «Замер выполнен». При создании нового обращения меняйте Idempotency-Key. При проверке ошибки отправляйте указанный запрос с описанным отличием.

## GET /api/v1/health

Проверить связь с БД. Пример для роли «Гость».

~~~http
GET /api/v1/health
~~~

Успех 200.

~~~json
{"ok": true}
~~~

Ошибка 503 — БД недоступна.

~~~json
{"code": "unavailable", "field": null, "message": "Сервис временно недоступен. Повторите попытку"}
~~~

## POST /api/v1/session

Начать сеанс. Пример для роли «Гость».

~~~http
POST /api/v1/session
X-Requested-With: Techpost
Content-Type: application/json

{"login": "operator11", "password": "<PASSWORD>"}
~~~

Успех 200.

~~~json
{"active": true, "id": 11, "login": "operator11", "name": "Оператор насосов", "role": "operator", "site_id": 1}
~~~

Ошибка 422 — пустой пароль.

~~~json
{"code": "invalid", "field": "password", "message": "Проверьте длину пароля"}
~~~

## GET /api/v1/session

Прочитать свой профиль. Пример для роли «Оператор».

~~~http
GET /api/v1/session
~~~

Успех 200.

~~~json
{"active": true, "id": 11, "login": "operator11", "name": "Оператор насосов", "role": "operator", "site_id": 1}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## POST /api/v1/client-errors

Зарегистрировать обезличенный тип сбоя. Пример для роли «Оператор».

~~~http
POST /api/v1/client-errors
X-Requested-With: Techpost
Content-Type: application/json

{"kind": "render"}
~~~

Успех 204.

Ответ без тела.

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## GET /api/v1/technicians

Выбрать активного исполнителя. Пример для роли «Диспетчер».

~~~http
GET /api/v1/technicians
~~~

Успех 200.

~~~json
[{"id": 21, "name": "Илья Соколов"}, {"id": 22, "name": "Анна Орлова"}]
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## GET /api/v1/requests

Получить страницу очереди. Пример для роли «Диспетчер».

~~~http
GET /api/v1/requests?status=new&limit=1
~~~

Успех 200.

~~~json
{"items": [{"author_id": 11, "category": null, "category_id": null, "created_at": "<ISO-8601>", "description": "Сильная вибрация при пуске", "due_at": null, "equipment_id": 7, "equipment_name": "Насос", "id": 107, "inventory_no": "Н-07", "overdue": false, "priority": null, "site": "Участок насосов", "status": "new", "technician": null, "technician_id": null, "version": 1}], "total": 1}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## GET /api/v1/summary

Сверить счётчики доступных заявок. Пример для роли «Диспетчер».

~~~http
GET /api/v1/summary
~~~

Успех 200.

~~~json
{"assigned": 0, "cancelled": 0, "closed": 0, "new": 1, "overdue": 0, "review": 0, "total": 1, "working": 0}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## GET /api/v1/requests/{id}

Открыть заявку. Пример для роли «Диспетчер».

~~~http
GET /api/v1/requests/107
~~~

Успех 200.

~~~json
{"author_id": 11, "category": null, "category_id": null, "created_at": "<ISO-8601>", "description": "Сильная вибрация при пуске", "due_at": null, "equipment_id": 7, "equipment_name": "Насос", "id": 107, "inventory_no": "Н-07", "overdue": false, "priority": null, "site": "Участок насосов", "status": "new", "technician": null, "technician_id": null, "version": 1}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## POST /api/v1/requests

Зарегистрировать обращение. Пример для роли «Оператор».

~~~http
POST /api/v1/requests
X-Requested-With: Techpost
Idempotency-Key: example-108
Content-Type: application/json

{"description": "Осмотр", "equipment_id": 8}
~~~

Успех 201.

~~~json
{"author_id": 11, "category": null, "category_id": null, "created_at": "<ISO-8601>", "description": "Осмотр", "due_at": null, "equipment_id": 8, "equipment_name": "Резервный насос", "id": 108, "inventory_no": "Н-08", "overdue": false, "priority": null, "site": "Участок насосов", "status": "new", "technician": null, "technician_id": null, "version": 1}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## PATCH /api/v1/requests/{id}

Изменить описание. Пример для роли «Оператор».

~~~http
PATCH /api/v1/requests/108
X-Requested-With: Techpost
Content-Type: application/json

{"description": "Проверить привод", "version": 1}
~~~

Успех 200.

~~~json
{"author_id": 11, "category": null, "category_id": null, "created_at": "<ISO-8601>", "description": "Проверить привод", "due_at": null, "equipment_id": 8, "equipment_name": "Резервный насос", "id": 108, "inventory_no": "Н-08", "overdue": false, "priority": null, "site": "Участок насосов", "status": "new", "technician": null, "technician_id": null, "version": 2}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## POST /api/v1/requests/{id}/cancel

Отменить новую заявку. Пример для роли «Оператор».

~~~http
POST /api/v1/requests/108/cancel
X-Requested-With: Techpost
Content-Type: application/json

{"reason": "Повтор", "version": 2}
~~~

Успех 200.

~~~json
{"author_id": 11, "category": null, "category_id": null, "created_at": "<ISO-8601>", "description": "Проверить привод", "due_at": null, "equipment_id": 8, "equipment_name": "Резервный насос", "id": 108, "inventory_no": "Н-08", "overdue": false, "priority": null, "site": "Участок насосов", "status": "cancelled", "technician": null, "technician_id": null, "version": 3}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## POST /api/v1/requests/{id}/assign

Назначить работу. Пример для роли «Диспетчер».

~~~http
POST /api/v1/requests/107/assign
X-Requested-With: Techpost
Content-Type: application/json

{"category_id": 3, "due_at": "<ISO-8601>", "priority": "high", "technician_id": 21, "version": 1}
~~~

Успех 200.

~~~json
{"author_id": 11, "category": "Механика", "category_id": 3, "created_at": "<ISO-8601>", "description": "Сильная вибрация при пуске", "due_at": "<ISO-8601>", "equipment_id": 7, "equipment_name": "Насос", "id": 107, "inventory_no": "Н-07", "overdue": false, "priority": "high", "site": "Участок насосов", "status": "assigned", "technician": "Илья Соколов", "technician_id": 21, "version": 2}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## POST /api/v1/requests/{id}/start

Начать работу. Пример для роли «Техник».

~~~http
POST /api/v1/requests/107/start
X-Requested-With: Techpost
Content-Type: application/json

{"version": 2}
~~~

Успех 200.

~~~json
{"author_id": 11, "category": "Механика", "category_id": 3, "created_at": "<ISO-8601>", "description": "Сильная вибрация при пуске", "due_at": "<ISO-8601>", "equipment_id": 7, "equipment_name": "Насос", "id": 107, "inventory_no": "Н-07", "overdue": false, "priority": "high", "site": "Участок насосов", "status": "working", "technician": "Илья Соколов", "technician_id": 21, "version": 3}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## POST /api/v1/requests/{id}/comments

Оставить комментарий. Пример для роли «Техник».

~~~http
POST /api/v1/requests/107/comments
X-Requested-With: Techpost
Content-Type: application/json

{"text": "Осмотр", "version": 3}
~~~

Успех 200.

~~~json
{"author_id": 11, "category": "Механика", "category_id": 3, "created_at": "<ISO-8601>", "description": "Сильная вибрация при пуске", "due_at": "<ISO-8601>", "equipment_id": 7, "equipment_name": "Насос", "id": 107, "inventory_no": "Н-07", "overdue": false, "priority": "high", "site": "Участок насосов", "status": "working", "technician": "Илья Соколов", "technician_id": 21, "version": 4}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## POST /api/v1/requests/{id}/submit

Передать результат. Пример для роли «Техник».

~~~http
POST /api/v1/requests/107/submit
X-Requested-With: Techpost
Content-Type: application/json

{"result": "Затянуто крепление", "version": 4}
~~~

Успех 200.

~~~json
{"author_id": 11, "category": "Механика", "category_id": 3, "created_at": "<ISO-8601>", "description": "Сильная вибрация при пуске", "due_at": "<ISO-8601>", "equipment_id": 7, "equipment_name": "Насос", "id": 107, "inventory_no": "Н-07", "overdue": false, "priority": "high", "site": "Участок насосов", "status": "review", "technician": "Илья Соколов", "technician_id": 21, "version": 5}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## POST /api/v1/requests/{id}/return

Вернуть на доработку. Пример для роли «Диспетчер».

~~~http
POST /api/v1/requests/107/return
X-Requested-With: Techpost
Content-Type: application/json

{"reason": "Повторить замер", "version": 5}
~~~

Успех 200.

~~~json
{"author_id": 11, "category": "Механика", "category_id": 3, "created_at": "<ISO-8601>", "description": "Сильная вибрация при пуске", "due_at": "<ISO-8601>", "equipment_id": 7, "equipment_name": "Насос", "id": 107, "inventory_no": "Н-07", "overdue": false, "priority": "high", "site": "Участок насосов", "status": "working", "technician": "Илья Соколов", "technician_id": 21, "version": 6}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## POST /api/v1/requests/{id}/accept

Принять повторный результат. Пример для роли «Диспетчер».

~~~http
POST /api/v1/requests/107/accept
X-Requested-With: Techpost
Content-Type: application/json

{"version": 7}
~~~

Успех 200.

~~~json
{"author_id": 11, "category": "Механика", "category_id": 3, "created_at": "<ISO-8601>", "description": "Сильная вибрация при пуске", "due_at": "<ISO-8601>", "equipment_id": 7, "equipment_name": "Насос", "id": 107, "inventory_no": "Н-07", "overdue": false, "priority": "high", "site": "Участок насосов", "status": "closed", "technician": "Илья Соколов", "technician_id": 21, "version": 8}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## GET /api/v1/requests/{id}/events

Проверить историю. Пример для роли «Диспетчер».

~~~http
GET /api/v1/requests/107/events
~~~

Успех 200.

~~~json
[{"action": "create", "actor": "Оператор насосов", "actor_id": 11, "next_status": "new", "occurred_at": "<ISO-8601>", "previous_status": null, "reason": null, "text": null, "version": 1}, {"action": "assign", "actor": "Диспетчер", "actor_id": 31, "next_status": "assigned", "occurred_at": "<ISO-8601>", "previous_status": "new", "reason": null, "text": null, "version": 2}, {"action": "start", "actor": "Илья Соколов", "actor_id": 21, "next_status": "working", "occurred_at": "<ISO-8601>", "previous_status": "assigned", "reason": null, "text": null, "version": 3}, {"action": "comments", "actor": "Илья Соколов", "actor_id": 21, "next_status": "working", "occurred_at": "<ISO-8601>", "previous_status": "working", "reason": null, "text": "Осмотр", "version": 4}, {"action": "submit", "actor": "Илья Соколов", "actor_id": 21, "next_status": "review", "occurred_at": "<ISO-8601>", "previous_status": "working", "reason": null, "text": "Затянуто крепление", "version": 5}, {"action": "return", "actor": "Диспетчер", "actor_id": 31, "next_status": "working", "occurred_at": "<ISO-8601>", "previous_status": "review", "reason": "Повторить замер", "text": null, "version": 6}, {"action": "submit", "actor": "Илья Соколов", "actor_id": 21, "next_status": "review", "occurred_at": "<ISO-8601>", "previous_status": "working", "reason": null, "text": "Замер выполнен", "version": 7}, {"action": "accept", "actor": "Диспетчер", "actor_id": 31, "next_status": "closed", "occurred_at": "<ISO-8601>", "previous_status": "review", "reason": null, "text": null, "version": 8}]
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## GET /api/v1/audit

Просмотреть журнал действий. Пример для роли «Администратор».

~~~http
GET /api/v1/audit
~~~

Успех 200.

~~~json
[{"action": "accept", "actor_id": 31, "entity": "requests", "entity_id": 107, "id": 10, "login": "dispatcher31", "occurred_at": "<ISO-8601>"}, {"action": "submit", "actor_id": 21, "entity": "requests", "entity_id": 107, "id": 9, "login": "technician21", "occurred_at": "<ISO-8601>"}, {"action": "return", "actor_id": 31, "entity": "requests", "entity_id": 107, "id": 8, "login": "dispatcher31", "occurred_at": "<ISO-8601>"}, {"action": "submit", "actor_id": 21, "entity": "requests", "entity_id": 107, "id": 7, "login": "technician21", "occurred_at": "<ISO-8601>"}, {"action": "comments", "actor_id": 21, "entity": "requests", "entity_id": 107, "id": 6, "login": "technician21", "occurred_at": "<ISO-8601>"}, {"action": "start", "actor_id": 21, "entity": "requests", "entity_id": 107, "id": 5, "login": "technician21", "occurred_at": "<ISO-8601>"}, {"action": "assign", "actor_id": 31, "entity": "requests", "entity_id": 107, "id": 4, "login": "dispatcher31", "occurred_at": "<ISO-8601>"}, {"action": "cancel", "actor_id": 11, "entity": "requests", "entity_id": 108, "id": 3, "login": "operator11", "occurred_at": "<ISO-8601>"}, {"action": "edit", "actor_id": 11, "entity": "requests", "entity_id": 108, "id": 2, "login": "operator11", "occurred_at": "<ISO-8601>"}, {"action": "create", "actor_id": 11, "entity": "requests", "entity_id": 108, "id": 1, "login": "operator11", "occurred_at": "<ISO-8601>"}]
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## GET /api/v1/equipment

Прочитать справочник. Пример для роли «Диспетчер».

~~~http
GET /api/v1/equipment
~~~

Успех 200.

~~~json
[{"active": true, "id": 7, "inventory_no": "Н-07", "model": "", "name": "Насос", "site_id": 1}, {"active": true, "id": 8, "inventory_no": "Н-08", "model": "", "name": "Резервный насос", "site_id": 1}, {"active": true, "id": 9, "inventory_no": "К-01", "model": "", "name": "Компрессор", "site_id": 2}]
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## GET /api/v1/equipment/{id}

Просмотреть оборудование. Пример для роли «Диспетчер».

~~~http
GET /api/v1/equipment/7
~~~

Успех 200.

~~~json
{"active": true, "id": 7, "inventory_no": "Н-07", "model": "", "name": "Насос", "site_id": 1}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## POST /api/v1/equipment

Добавить оборудование. Пример для роли «Диспетчер».

~~~http
POST /api/v1/equipment
X-Requested-With: Techpost
Content-Type: application/json

{"inventory_no": "М-10", "name": "Мотор", "site_id": 1}
~~~

Успех 201.

~~~json
{"active": true, "id": 10, "inventory_no": "М-10", "model": "", "name": "Мотор", "site_id": 1}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## PATCH /api/v1/equipment/{id}

Переименовать запись. Пример для роли «Диспетчер».

~~~http
PATCH /api/v1/equipment/7
X-Requested-With: Techpost
Content-Type: application/json

{"name": "Новое название"}
~~~

Успех 200.

~~~json
{"active": true, "id": 7, "inventory_no": "Н-07", "model": "", "name": "Новое название", "site_id": 1}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## GET /api/v1/accounts

Прочитать справочник. Пример для роли «Администратор».

~~~http
GET /api/v1/accounts
~~~

Успех 200.

~~~json
[{"active": true, "id": 11, "login": "operator11", "name": "Оператор насосов", "role": "operator", "site_id": 1}, {"active": true, "id": 12, "login": "operator12", "name": "Оператор компрессоров", "role": "operator", "site_id": 2}, {"active": true, "id": 21, "login": "technician21", "name": "Илья Соколов", "role": "technician", "site_id": 1}, {"active": true, "id": 22, "login": "technician22", "name": "Анна Орлова", "role": "technician", "site_id": 1}, {"active": false, "id": 23, "login": "technician23", "name": "Резерв", "role": "technician", "site_id": 1}, {"active": true, "id": 31, "login": "dispatcher31", "name": "Диспетчер", "role": "dispatcher", "site_id": 1}, {"active": true, "id": 32, "login": "dispatcher32", "name": "Диспетчер смены", "role": "dispatcher", "site_id": 2}, {"active": true, "id": 41, "login": "admin41", "name": "Администратор", "role": "admin", "site_id": 1}]
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## GET /api/v1/accounts/{id}

Просмотреть пользователя. Пример для роли «Администратор».

~~~http
GET /api/v1/accounts/12
~~~

Успех 200.

~~~json
{"active": true, "id": 12, "login": "operator12", "name": "Оператор компрессоров", "role": "operator", "site_id": 2}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## POST /api/v1/accounts

Добавить пользователя. Пример для роли «Администратор».

~~~http
POST /api/v1/accounts
X-Requested-With: Techpost
Content-Type: application/json

{"login": "shift3", "name": "Оператор", "password": "<PASSWORD>", "role": "operator", "site_id": 1}
~~~

Успех 201.

~~~json
{"active": true, "id": 42, "login": "shift3", "name": "Оператор", "role": "operator", "site_id": 1}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## PATCH /api/v1/accounts/{id}

Переименовать запись. Пример для роли «Администратор».

~~~http
PATCH /api/v1/accounts/12
X-Requested-With: Techpost
Content-Type: application/json

{"name": "Новое название"}
~~~

Успех 200.

~~~json
{"active": true, "id": 12, "login": "operator12", "name": "Новое название", "role": "operator", "site_id": 2}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## GET /api/v1/sites

Прочитать справочник. Пример для роли «Администратор».

~~~http
GET /api/v1/sites
~~~

Успех 200.

~~~json
[{"id": 1, "name": "Участок насосов"}, {"id": 2, "name": "Компрессорный участок"}]
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## GET /api/v1/sites/{id}

Просмотреть участок. Пример для роли «Администратор».

~~~http
GET /api/v1/sites/2
~~~

Успех 200.

~~~json
{"id": 2, "name": "Компрессорный участок"}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## POST /api/v1/sites

Добавить участок. Пример для роли «Администратор».

~~~http
POST /api/v1/sites
X-Requested-With: Techpost
Content-Type: application/json

{"name": "Сборка"}
~~~

Успех 201.

~~~json
{"id": 3, "name": "Сборка"}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## PATCH /api/v1/sites/{id}

Переименовать запись. Пример для роли «Администратор».

~~~http
PATCH /api/v1/sites/2
X-Requested-With: Techpost
Content-Type: application/json

{"name": "Новое название"}
~~~

Успех 200.

~~~json
{"id": 2, "name": "Новое название"}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## GET /api/v1/categories

Прочитать справочник. Пример для роли «Администратор».

~~~http
GET /api/v1/categories
~~~

Успех 200.

~~~json
[{"id": 3, "name": "Механика"}, {"id": 4, "name": "Электрика"}]
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## GET /api/v1/categories/{id}

Просмотреть категорию. Пример для роли «Администратор».

~~~http
GET /api/v1/categories/4
~~~

Успех 200.

~~~json
{"id": 4, "name": "Электрика"}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## POST /api/v1/categories

Добавить категорию. Пример для роли «Администратор».

~~~http
POST /api/v1/categories
X-Requested-With: Techpost
Content-Type: application/json

{"name": "Осмотр"}
~~~

Успех 201.

~~~json
{"id": 5, "name": "Осмотр"}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## PATCH /api/v1/categories/{id}

Переименовать запись. Пример для роли «Администратор».

~~~http
PATCH /api/v1/categories/4
X-Requested-With: Techpost
Content-Type: application/json

{"name": "Новое название"}
~~~

Успех 200.

~~~json
{"id": 4, "name": "Новое название"}
~~~

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## DELETE /api/v1/categories/{id}

Удалить свободную категорию. Пример для роли «Администратор».

~~~http
DELETE /api/v1/categories/4
X-Requested-With: Techpost
~~~

Успех 204.

Ответ без тела.

Ошибка 401 — тот же запрос без сессии.

~~~json
{"code": "unauthorized", "field": null, "message": "Войдите в систему"}
~~~

## DELETE /api/v1/session

Завершить сеанс. Пример для роли «Оператор».

~~~http
DELETE /api/v1/session
X-Requested-With: Techpost
~~~

Успех 204.

Ответ без тела.

Ошибка 403 — нет значения Techpost.

~~~json
{"code": "forbidden", "field": null, "message": "Нужен заголовок X-Requested-With со значением Techpost"}
~~~
