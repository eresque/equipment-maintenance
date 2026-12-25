import fixture from '../fixtures/maintenance.json'

export const roles = { dispatcher: 'Диспетчер', operator: 'Оператор', technician: 'Техник' }
export type Role = keyof typeof roles
export const states = {
  new: 'Новая',
  assigned: 'Назначена',
  working: 'В работе',
  review: 'На проверке',
  closed: 'Закрыта',
  cancelled: 'Отменена',
}
export type Status = keyof typeof states
export const priorities = ['Низкий', 'Средний', 'Высокий']
export const technicians = ['Илья Соколов', 'Анна Орлова']
export const categories = fixture.categories.map((c) => c.name)
export const equipment = [
  ...fixture.equipment.map((e) => ({ code: e.inventory_no, name: e.name, site: e.site_id })),
  { code: 'Н-12', name: 'Циркуляционный насос', site: 1 },
  { code: 'К-04', name: 'Винтовой компрессор', site: 2 },
  { code: 'Н-15', name: 'Дренажный насос', site: 1 },
  { code: 'К-06', name: 'Поршневой компрессор', site: 2 },
]
export const site = (id: number) => fixture.sites.find((s) => s.id === id)!.name
export const machine = (code: string) => equipment.find((e) => e.code === code)!
export const now = '2026-10-26T09:00'
export type Ticket = {
  id: number
  author: number
  code: string
  text: string
  status: Status
  priority: number
  due: string
  tech: string
  category: string
  history: string[]
}
export const late = (t: Ticket) =>
  Boolean(t.due && t.due < now && !['closed', 'cancelled'].includes(t.status))
export const canRead = (t: Ticket, role: Role, tech: string) =>
  role === 'dispatcher' || (role === 'technician' ? t.tech === tech : t.author === 11)

export function create(id: number, code: string, text: string): Ticket {
  return {
    id,
    author: 11,
    code,
    text,
    status: 'new',
    priority: -1,
    tech: '',
    due: '',
    category: '',
    history: ['Оператор зарегистрировал заявку'],
  }
}
function sample(
  id: number,
  code: string,
  text: string,
  status: Status,
  priority: number,
  due: string,
  who = 0,
): Ticket {
  const t = { ...create(id, code, text), author: machine(code).site === 2 ? 12 : 13 }
  if (status === 'new') return t
  const tech = technicians[who]
  const history = [...t.history, 'Диспетчер назначил исполнителя · ' + tech]
  if (status !== 'assigned') history.push('Работа начата · ' + tech)
  if (['review', 'closed'].includes(status)) history.push('Результат · Выполнена проверка узла')
  if (status === 'closed') history.push('Диспетчер принял работу')
  return { ...t, status, priority, due: '2026-10-' + due, tech, category: categories[who], history }
}
export const initial: Ticket[] = [
  create(fixture.requests[0].id, 'Н-07', fixture.requests[0].description),
  sample(106, 'К-04', 'Падение давления на выходе', 'working', 2, '26T08:30', 1),
  sample(105, 'Н-12', 'Подтекание уплотнения вала', 'assigned', 1, '26T12:00'),
  sample(104, 'К-01', 'Перегрев электродвигателя', 'review', 2, '26T14:00', 1),
  sample(103, 'Н-15', 'Посторонний шум под нагрузкой', 'working', 1, '26T16:30'),
  sample(102, 'К-06', 'Не включается панель управления', 'new', -1, ''),
  sample(101, 'Н-12', 'Проверка крепления корпуса', 'closed', 0, '25T16:00'),
  sample(100, 'К-01', 'Рывки при запуске', 'assigned', 1, '27T11:00', 1),
]
export const actions = {
  assign: ['dispatcher', 'new', 'assigned', 'Назначить'],
  cancel: ['operator', 'new', 'cancelled', 'Отменить заявку'],
  start: ['technician', 'assigned', 'working', 'Начать работу'],
  submit: ['technician', 'working', 'review', 'Передать на проверку'],
  accept: ['dispatcher', 'review', 'closed', 'Принять работу'],
  return: ['dispatcher', 'review', 'working', 'Вернуть в работу'],
} as const
export type Action = keyof typeof actions
export function transition(t: Ticket, role: Role, tech: string, key: Action, form: FormData): Ticket {
  const [actor, from, status] = actions[key]
  if (actor !== role || t.status !== from || !canRead(t, role, tech)) throw Error('Действие недоступно')
  const get = (k: string) => String(form.get(k) || '').trim()
  const note = get('note')
  if (['submit', 'return', 'cancel'].includes(key) && !note)
    throw Error('Заполните описание результата или причину')
  const next = { ...t, status }
  if (key === 'assign') {
    next.tech = get('tech')
    next.category = get('category')
    next.priority = priorities.indexOf(get('priority'))
    next.due = get('due')
    if (
      !technicians.includes(next.tech) ||
      !categories.includes(next.category) ||
      next.priority < 0 ||
      next.due <= now
    )
      throw Error('Укажите категорию, приоритет, техника и срок позже начала смены')
  }
  const event = [
    role === 'technician' ? tech : roles[role],
    states[status],
    key === 'assign' ? next.tech : note,
  ]
    .filter(Boolean)
    .join(' · ')
  next.history = [...t.history, event]
  return next
}
