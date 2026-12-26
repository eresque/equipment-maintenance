const english: Record<string, string> = {
  'Техпост': 'Techpost',
  'Сеанс истёк. Войдите снова': 'Session expired. Sign in again',
  'Не удалось выйти. Проверьте соединение и повторите попытку': 'Could not sign out. Check your connection and try again',
  'Загрузка профиля…': 'Loading profile…',
  'Вход в систему': 'Sign in',
  'Заявки на обслуживание оборудования': 'Equipment maintenance requests',
  'Логин': 'Username', 'Пароль': 'Password', 'Входим…': 'Signing in…', 'Войти': 'Sign in', 'Выйти': 'Sign out',
  'Все заявки': 'All requests', 'Новые': 'New', 'В работе': 'In progress', 'На проверке': 'In review',
  'Просрочены': 'Overdue', 'Заявка №': 'Request #', 'Пользователи': 'Users', 'Участки': 'Sites',
  'Категории': 'Categories', 'Аудит': 'Audit log', 'Мои работы': 'My jobs', 'Мои заявки': 'My requests',
  'Очередь заявок': 'Request queue', 'Оборудование': 'Equipment', 'Заявки': 'Requests', 'Обновить': 'Refresh',
  'Новая заявка': 'New request', 'Скрыть': 'Dismiss', 'Поиск заявок': 'Search requests',
  'Номер, оборудование или описание': 'ID, equipment or description', 'Исполнитель': 'Technician',
  'Все техники': 'All technicians', 'Статус': 'Status', 'Все статусы': 'All statuses', 'Приоритет': 'Priority',
  'Все приоритеты': 'All priorities', 'Сортировка': 'Sort', 'Сначала новые': 'Newest first',
  'По сроку': 'By deadline', 'По приоритету': 'By priority', 'Заявка и оборудование': 'Request and equipment',
  'Срок': 'Deadline', 'Назначить': 'Assign', 'Не назначен': 'Unassigned', 'Заявки не найдены': 'No matching requests',
  'Сбросить фильтры': 'Reset filters', 'Загрузка…': 'Loading…', 'Очередь недоступна': 'Queue unavailable',
  'Найдено ': 'Results: ', 'Назад': 'Back', 'Далее': 'Next', 'Закрыть': 'Close',
  'Диспетчер': 'Dispatcher', 'Оператор': 'Operator', 'Техник': 'Technician', 'Администратор': 'Administrator',
  'Новая': 'New', 'Назначена': 'Assigned', 'Закрыта': 'Closed', 'Отменена': 'Cancelled',
  'Низкий': 'Low', 'Средний': 'Medium', 'Высокий': 'High', 'Сохранить описание': 'Save description',
  'Отменить заявку': 'Cancel request', 'Начать работу': 'Start work', 'Передать на проверку': 'Submit for review',
  'Добавить комментарий': 'Add comment', 'Принять работу': 'Accept work', 'Вернуть в работу': 'Return to work',
  'Без срока': 'No deadline', 'Сегодня': 'Today', 'Выберите': 'Select', 'Опишите неисправность': 'Describe the issue',
  'Описание неисправности': 'Issue description', 'Что произошло и при каких условиях?': 'What happened and under what conditions?',
  'Создать заявку': 'Create request', 'На участке нет активного оборудования': 'No active equipment at this site',
  'Регистрация': 'Created', 'Назначение': 'Assigned', 'Изменение описания': 'Description changed', 'Отмена': 'Cancelled',
  'Начало работы': 'Started', 'Комментарий': 'Comment', 'Результат': 'Result', 'Возврат': 'Returned', 'Приёмка': 'Accepted',
  'Загрузка карточки…': 'Loading request…', 'Укажите корректный будущий срок': 'Choose a valid future deadline',
  'Категория': 'Category', 'Назначение работы': 'Assign work', 'Срок завершения': 'Completion deadline',
  'Результат работы или комментарий': 'Result or comment', 'Причина отмены': 'Reason for cancellation',
  'Причина возврата (только для доработки)': 'Reason for return (only for rework)',
  'Обновить карточку': 'Refresh request', 'История заявки': 'Request history',
  'Пользователь': 'User', 'Заявка': 'Request', 'Участок': 'Site', 'Создание': 'Created',
  'Удаление': 'Deleted', 'Изменение': 'Updated', 'Правка': 'Edited', 'Сдача': 'Submitted',
  'Пока нет записей': 'No entries yet', 'Добавить': 'Add', 'Нет записей': 'No entries',
  'Архив': 'Archived', 'Доступ отключён': 'Access disabled', 'Изменить': 'Edit', 'Имя': 'Name', 'Название': 'Name',
  'Новый пароль (необязательно)': 'New password (optional)', 'Пароль от 12 символов': 'Password (12+ characters)',
  'Роль': 'Role', 'Инвентарный номер': 'Asset ID', 'Модель': 'Model', 'Активно (снимите для архивации)': 'Active (clear to archive)',
  'Доступ разрешён': 'Access enabled', 'Подтвердить удаление': 'Confirm deletion', 'Сохранить': 'Save', 'Удалить': 'Delete',
  'Ошибка': 'Error', 'Сохранено': 'Saved', 'Подтверждение удаления': 'Confirm deletion',
  'Удалить категорию': 'Delete category', 'Это действие нельзя отменить.': 'This cannot be undone.',
  'Не удалось показать страницу': 'Unable to display this page', 'Повторить': 'Try again',
  'Вернитесь в систему. Несохранённые изменения могут быть потеряны.': 'Open the app again. Unsaved changes may be lost.',
  'Неверный логин или пароль': 'Incorrect username or password', 'Войдите в систему': 'Sign in to continue',
  'Действие недоступно для вашей роли': 'Your role cannot perform this action',
  'Нужен заголовок X-Requested-With со значением Techpost': 'Missing required request header',
  'Запись не найдена': 'Record not found', 'Заявка не найдена': 'Request not found',
  'Оборудование недоступно': 'Equipment unavailable', 'Заявка изменилась. Обновите карточку': 'Request changed. Refresh the request',
  'Нельзя отключить свою учётную запись или снять свою роль': 'You cannot disable your account or remove your own role',
  'У техника есть незавершённые работы': 'The technician has unfinished work',
  'Этот ключ уже использован для другой заявки': 'This key was used for a different request',
  'Выберите активного техника': 'Choose an active technician', 'Выберите категорию': 'Choose a category',
  'Укажите будущий срок': 'Choose a future deadline', 'Укажите поля для изменения': 'Choose fields to change',
  'Нарушена уникальность или связь с другой записью': 'Duplicate value or a reference to another record',
  'Сервис временно недоступен. Повторите попытку': 'Service unavailable. Try again',
  'Нет связи с сервером. Повторите попытку': 'Connection lost. Try again',
  'Опишите выполненную работу': 'Describe the completed work', 'Введите описание до 500 символов': 'Enter up to 500 characters',
  'Укажите причину': 'Provide a reason', 'Введите комментарий': 'Enter a comment',
  'Проверьте длину пароля': 'Check password length', 'Проверьте значение поля ': 'Check field ',
  'Слишком много попыток. Попробуйте позже': 'Too many attempts. Try again later',
}

function load(key: string) {
  try {
    return localStorage.getItem('techpost.' + key)
  } catch {
    return null
  }
}

function persist(key: string, value: string) {
  try {
    localStorage.setItem('techpost.' + key, value)
  } catch {
    // Private browsing may disable storage. Controls still work for this session.
  }
}

export let locale = load('locale') === 'en' ? 'en' : 'ru'

export function translate(text: string) {
  if (locale === 'ru') return text
  const prefix = 'Проверьте значение поля '
  if (text.startsWith(prefix)) return english[prefix] + text.slice(prefix.length)
  return english[text] ?? text
}

export function changeLanguage() {
  locale = locale === 'ru' ? 'en' : 'ru'
  persist('locale', locale)
  applyLanguage()
}

export function applyLanguage() {
  document.documentElement.lang = locale
  document.title = translate('Техпост') + ' · ' + translate('Заявки на обслуживание оборудования')
}

export function queuePreferences(key: string) {
  const values = load(key)?.split('/') ?? []
  const pick = (index: number, choices: string[]) => choices.includes(values[index]) ? values[index] : choices[0]
  return {
    filter: pick(0, ['all', 'new', 'assigned', 'working', 'review', 'closed', 'cancelled', 'late']),
    priority: pick(1, ['', 'low', 'medium', 'high']),
    order: pick(2, ['id', 'due_at', 'priority']),
  }
}

export function rememberQueue(key: string, filter: string, priority: string, order: string) {
  persist(key, [filter, priority, order].join('/'))
}
