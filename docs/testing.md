# Проверка локальной сборки

[Инструкция запуска](../README.md) · [План приёмки](acceptance.md) · [Протокол по сценариям](../tests/protocol.csv) · [Журнал GitHub Actions](https://github.com/eresque/equipment-maintenance/actions/workflows/checks.yml)

Самопроверка роли В. Версия 89a69d6, клиент 3b77ce3, сервер из PR #12. Дата технического прогона 25.12.2026. Сроки [учебного плана](calendar.md) ведутся отдельно. Docker Compose 2.40.3, PostgreSQL 17.12, Python 3.13, Node.js 22, исходный набор maintenance.json с одной заявкой Н-07.

## Результат

| Проверка | Результат |
|---|---|
| Alembic и семь тестов API на отдельной PostgreSQL | 7 из 7. Два диспетчера получили 200 и 409. Вставка с нарушением временного ограничения не оставила частичных изменений |
| Сборка TypeScript и клиентская логика | Типы проверены, 4 из 4 модульных тестов |
| Учебные данные, документация и календарь | 5 из 5 |
| Браузер через Nginx и FastAPI | 5 из 5. Проверены четыре роли, конфликт двух карточек, возврат, потеря ответа после фиксации, реестр, фильтры, удаление категории и аудит |
| Повторный вход после остановки и запуска web, api и db | 1 из 1. В закрытой заявке №107 сохранились оба результата и причина возврата |

Всего 22 автоматические проверки. В pytest есть предупреждение об устаревшем импорте BlockingPortal внутри Starlette TestClient. Оно не влияет на результат. Вручную дополнительно проверен перенос данных из первого пробного проекта Compose через pg_dump -Fc и pg_restore --exit-on-error в отдельную базу verification. Сопоставлены номера, статусы и версии двух заявок, все 11 пар «действие и автор» по версиям и количество записей работ (3). Различий нет. Откат релиза на стенде остаётся в #8, отказ кэша и замеры в #7.

## Матрица экранов

| Среда | Размер в CSS-пикселях | Наблюдение |
|---|---|---|
| Chromium 159.0.8154.58, Linux в Docker | 1366 × 900 | [Очередь](screens/queue-1366.png), назначение, возврат, приёмка, справочники и журнал |
| Тот же браузер | 768 × 900 | [Планшет](screens/queue-768.png), изменение устаревшей версии, фильтры и пустая выдача |
| Тот же браузер | 390 × 900 | [Телефон](screens/queue-390.png), открытие формы с клавиатуры, создание, повтор, правка, отмена и действия техника |
| Chrome, Edge, Firefox, Safari и физические мобильные устройства | — | Полный маршрут в этих средах не выполнялся. Изменение размера окна Chromium проверяет адаптивность |

Самопроверка выявила ошибку формирования схем PATCH при первом старте API. После исправления в ee73608 схема OpenAPI открылась, частичная правка и все серверные проверки прошли. При подключении API обновлены CSS-селекторы приоритета под строковые значения. Повторный прогон включал назначение с высоким приоритетом. Учебный срок в тесте специально вынесен за текущий год.

## Повторный прогон

Сначала создать .env по README. Использовать новое имя проекта Compose для каждого чистого прогона. Ниже имя techpost-check01. Подмена портов через compose.test.yaml требует актуальной версии Compose с поддержкой !reset. Тестовые контейнеры не публикуют веб-порт. Проверки браузера изменяют учебную БД своего проекта. API-тесты используют отдельный test-db в оперативной памяти.

```sh
docker compose -p techpost-check01 -f compose.yaml -f compose.test.yaml build web api checks api-tests
docker compose -p techpost-check01 -f compose.yaml -f compose.test.yaml run --rm api-tests
docker compose -p techpost-check01 -f compose.yaml -f compose.test.yaml up -d --wait web
docker compose -p techpost-check01 -f compose.yaml -f compose.test.yaml run --rm checks
docker compose -p techpost-check01 -f compose.yaml -f compose.test.yaml stop web api db
docker compose -p techpost-check01 -f compose.yaml -f compose.test.yaml up -d --wait web
docker compose -p techpost-check01 -f compose.yaml -f compose.test.yaml run --rm --no-deps -e AFTER_RESTART=1 checks node --test tests/browser.mjs
docker compose -p techpost-check01 -f compose.yaml -f compose.test.yaml down
```

Команда down оставляет именованный том для разбора. GitHub Actions выполняет проверки в отдельном проекте на чистом runner. Логи и снимки экрана не должны содержать начальный пароль или значения cookie.
