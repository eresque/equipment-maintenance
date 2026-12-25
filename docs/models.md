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
    +assign(id, version, actor)
    +queue(actor, sort)
  }
  class Ticket {
    +int id
    +int version
    +apply(command)
  }
  class State {
    <<interface>>
    +apply(command)
  }
  class QueueOrder {
    <<interface>>
    +order(query)
  }
  class RequestRepository {
    <<interface>>
    +getVisible(id, actor)
    +saveWithEvent(ticket, version)
  }
  RequestService --> RequestRepository
  RequestService --> QueueOrder
  RequestService --> Ticket
  Ticket --> State
  State <|.. NewState
  State <|.. AssignedState
  State <|.. WorkingState
  State <|.. ReviewState
  State <|.. TerminalState
  QueueOrder <|.. ByPriority
  QueueOrder <|.. ByDeadline
  RequestRepository <|.. PostgresRepository
```

| Паттерн | Применение | Проверка реализации |
|---|---|---|
| State | NewState принимает назначение. ReviewState разрешает приёмку и возврат. TerminalState запрещает изменения | Попытка назначить отменённую заявку отклоняется, TC-03 |
| Strategy | Сервис выбирает ByPriority или ByDeadline и применяет порядок до разбиения на страницы | Сопоставить результаты для пары заявок с разными сроками и приоритетами, повторить при равенстве значений |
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
    S->>D: Повторить обновление при версии 1
    D-->>S: Нет подходящей строки
    S-->>B: 409, обновить карточку
```

Порядок успешного и конфликтующего запроса может быть обратным. При любом порядке итог — одна запись о назначении.
