# Проверка локальной сборки

Актуальные дополнения к протоколам приведены в [результатах 9.2](technical-review.md). Номера версий и подсчёты в предыдущих прогонах оставлены для воспроизводимости.

[Инструкция запуска](../README.md) · [План приёмки](acceptance.md) · [Протокол по сценариям](../tests/protocol.csv) · [Журнал GitHub Actions](https://github.com/eresque/equipment-maintenance/actions/workflows/checks.yml)

Самопроверка роли В. Версия 89a69d6, клиент 3b77ce3, сервер из PR #12. Дата технического прогона 25.12.2026. Сроки [учебного плана](calendar.md) ведутся отдельно. Docker Compose 2.40.3, PostgreSQL 17.12, Python 3.13, Node.js 22, исходный набор maintenance.json с одной заявкой Н-07.

## Аудит приложения #15

На версии 8a26abb повторены 13 тестов, прошедших до разделения обработчиков. Набор дополнен проверкой предельных значений в fd67f0e. В Docker прошли 14 тестов API. Прогон клиента a18223f дал 16 успешных проверок, включая 7 сценариев Chromium 159. Схема БД осталась на версии 002.

| Риск | Что проверили |
|---|---|
| Переход запрещён или версия устарела | При 409 нет дополнительного события и изменения версии. Два диспетчера не назначают одну работу дважды |
| Одинаковые сроки, разные приоритеты | Страницы по одной записи совпадают с ожидаемой последовательностью. При равенстве первым идёт больший номер |
| Нулевой символ в тексте или слишком большой номер для PostgreSQL | Ответ 422, новая запись не появляется |
| После ошибки поиска остался старый счётчик | При имитации 503 на ширине 360 px видна ошибка. После «Обновить» сохранены поиск и сортировка. Карточка помещается по ширине и закрывается по Escape |

Проверки в Chromium охватили ширины 360, 390, 768 и 1366 px. Матрица реальных устройств и других движков ниже сохраняет свои ограничения. [Правила переходов и диаграмма](models.md) · [Интерфейс](interface.md).

## Результат интеграции #4–6

| Проверка | Результат |
|---|---|
| Alembic и семь тестов API на отдельной PostgreSQL | 7 из 7. Два диспетчера получили 200 и 409. Вставка с нарушением временного ограничения не оставила частичных изменений |
| Сборка TypeScript и клиентская логика | Типы проверены, 4 из 4 модульных тестов |
| Учебные данные, документация и календарь | 5 из 5 |
| Браузер через Nginx и FastAPI | 5 из 5. Проверены четыре роли, конфликт двух карточек, возврат, потеря ответа после фиксации, реестр, фильтры, удаление категории и аудит |
| Повторный вход после остановки и запуска web, api и db | 1 из 1. В закрытой заявке №107 сохранились оба результата и причина возврата |

Всего 22 автоматические проверки. В pytest есть предупреждение об устаревшем импорте BlockingPortal внутри Starlette TestClient. Оно не влияет на результат. Вручную дополнительно проверен перенос данных из первого пробного проекта Compose через pg_dump -Fc и pg_restore --exit-on-error в отдельную базу verification. Сопоставлены номера, статусы и версии двух заявок, все 11 пар «действие и автор» по версиям и количество записей работ (3). Различий нет. Последующие проверки вынесены в [протокол обновления и отката](recovery.md) и [отчёт о нагрузке и кэше](performance.md).

## Повторная проверка #7

Ветка feature/7-performance, код c0e4ce2. Локально прошли 11 проверок API с тестовыми PostgreSQL и Redis, 15 проверок данных, клиентской логики и Chromium, а также проверка истории после перезапуска. Два дополнительных запуска проверили запись во время отказа Redis и чтение после его возвращения. [Показатели и границы измерения](performance.md).

TC-10 проверяется в test_cache_deadline_and_bad_value, test_cache_scope_and_commit и test_cache_recovery_without_losing_writes. В первом тесте наступает срок активной заявки без дальнейших правок. При следующем запросе сводка и фильтр просрочек показывают одну запись. В отдельном тесте отката версия кэша не изменяется. Сценарий redis-outage.mjs останавливает зависимость с помощью Compose между запусками клиента.

## Матрица экранов

| Среда | Размер в CSS-пикселях | Наблюдение |
|---|---|---|
| Chromium 159.0.8154.58, Linux в Docker | 1366 × 900 | [Очередь](screens/queue-1366.png), назначение, возврат, приёмка, справочники и журнал |
| Тот же браузер | 768 × 900 | [Планшет](screens/queue-768.png), изменение устаревшей версии, фильтры и пустая выдача |
| Тот же браузер | 390 × 900 | [Телефон](screens/queue-390.png), открытие формы с клавиатуры, создание, повтор, правка, отмена и действия техника |
| Chromium 159, Linux в Docker | 360 × 900 | [Узкая очередь](screens/queue-360.png), порядок фильтров, возврат к заявке и сохранение настроек |
| Chromium 161.0.8219.4, Firefox 162.0.1, WebKit 27.2 в Playwright для Linux | 320, 768 и 1366 × 900 для каждого движка | Девять маршрутов от создания до приёмки. В Chromium дополнительно axe-core на четырёх экранах при каждой ширине |
| Chrome, Edge, Safari и физические мобильные устройства | — | Полный маршрут в этих средах отдельно не выполнялся. Размер окна не проверяет сенсорную клавиатуру и поведение устройства |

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
docker compose -p techpost-check01 -f compose.yaml -f compose.test.yaml stop redis
docker compose -p techpost-check01 -f compose.yaml -f compose.test.yaml run --rm --no-deps checks node tests/redis-outage.mjs down
docker compose -p techpost-check01 -f compose.yaml -f compose.test.yaml up -d --wait redis
docker compose -p techpost-check01 -f compose.yaml -f compose.test.yaml run --rm --no-deps checks node tests/redis-outage.mjs up
docker compose -p techpost-check01 -f compose.yaml -f compose.test.yaml --profile test down
```

Для матрицы нужен ещё один чистый проект. Контейнер браузеров использует сетевое пространство nginx. Адрес 127.0.0.1 остаётся внутри него.

```sh
docker compose -p techpost-matrix01 -f compose.yaml -f compose.test.yaml build api web matrix
docker compose -p techpost-matrix01 -f compose.yaml -f compose.test.yaml up -d --wait web
docker compose -p techpost-matrix01 -f compose.yaml -f compose.test.yaml run --rm --no-deps matrix
docker compose -p techpost-matrix01 -f compose.yaml -f compose.test.yaml --profile test down
```

Команда down оставляет именованный том для разбора. GitHub Actions выполняет проверки в отдельном проекте на чистом runner. Логи и снимки экрана не должны содержать начальный пароль или значения cookie.
