# Модели процесса и компонентов

[Схема данных, словарь и API](design.md) · [Приёмка](acceptance.md)

## Контекст IDEF0, A-0

Одна функция охватывает путь от сообщения до решения. Вход слева, управление сверху, механизмы снизу, результат справа.

![Контекст A-0](diagrams/context.svg)

## Процесс BPMN

Основной маршрут с повторной сдачей. Альтернативный выход «Отменена» доступен автору до назначения и приведён в таблице переходов.

![Дорожки оператора, диспетчера и техника](diagrams/process.svg)

## Варианты использования UML

![Роли и варианты использования](diagrams/actors.svg)

## Диаграмма деятельности при назначении

```mermaid
flowchart TD
  A((Старт)) --> B{Есть доступ?}
  B -->|Нет| C[Отказать без изменения]
  B -->|Да| D{Техник активен и срок допустим?}
  D -->|Нет| E[Вернуть ошибку поля]
  D -->|Да| F[Начать транзакцию и обновить по версии]
  F --> G{Изменена одна строка?}
  G -->|Нет| H[Откатить и вернуть конфликт]
  G -->|Да| I[Записать событие]
  I --> J{Успех?}
  J -->|Нет| K[Откатить обе записи]
  J -->|Да| L[Подтвердить и сбросить кэш]
  C --> Z((Конец))
  E --> Z
  H --> Z
  K --> Z
  L --> Z
```

## Классы и паттерны

```mermaid
classDiagram
  class RequestService {
    +create(data, key)
    +apply(id, action, data)
  }
  class Ticket {
    +int id
    +int version
    +str status
  }
  class State {
    +apply(action)
  }
  class PostgresRepository {
    +get_visible(id, lock)
    +page(order, filters)
    +save_with_event(current, action, after, data, fields)
    +events(id)
  }
  class Routes {
    +listing()
    +create()
    +command()
  }
  Routes --> RequestService
  Routes --> PostgresRepository
  Routes ..> Ticket : ответ
  RequestService --> PostgresRepository
  RequestService --> State
  State <|-- NewState
  State <|-- AssignedState
  State <|-- WorkingState
  State <|-- ReviewState
  State <|-- TerminalState
  PostgresRepository ..> ByNumber
  PostgresRepository ..> ByDeadline
  PostgresRepository ..> ByPriority
```

Routes обозначает функции HTTP-модуля `backend/tickets.py`. Ticket — схема ответа. Сервис из `backend/request_service.py` проверяет роль, версию и состояние под блокировкой строки. Хранилище из `backend/request_repository.py` использует общую транзакцию зависимости connection. Обработчик списка выбирает одну из трёх стратегий по серверному словарю ORDERS.

| Паттерн | Применение | Проверка реализации |
|---|---|---|
| State | NewState принимает назначение. ReviewState разрешает приёмку и возврат. TerminalState запрещает изменения | Попытка назначить отменённую заявку отклоняется, TC-03 |
| Strategy | ByNumber, ByPriority и ByDeadline задают порядок при отборе номеров и при загрузке страницы | test_sort_across_pages_with_ties проверяет разные и равные сроки, приоритеты и пустые значения |
| Repository | PostgresRepository ограничивает чтение правами и сохраняет изменение с событием в транзакции | Проверить чужую карточку, конкуренцию и откат, TC-06, TC-07, TC-13 |

## Последовательность двух назначений

```mermaid
sequenceDiagram
    participant A as Диспетчер 31
    participant B as Диспетчер 32
    participant S as API
    participant D as PostgreSQL
    A->>S: Назначить 21, версия 1
    B->>S: Назначить 22, версия 1
    S->>D: Обновить 107 при версии 1 и записать событие
    D-->>S: Подтверждено, версия 2
    S-->>A: 200, исполнитель 21
    S->>D: Заблокировать и прочитать 107 для второго запроса
    D-->>S: Текущая версия 2 вместо ожидаемой 1
    S-->>B: 409, обновить карточку
```

Порядок успешного и конфликтующего запроса может быть обратным. При любом порядке итог — одна запись о назначении.
