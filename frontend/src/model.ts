export const roles = {
  dispatcher: 'Диспетчер',
  operator: 'Оператор',
  technician: 'Техник',
  admin: 'Администратор',
}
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
export const priorities = { low: 'Низкий', medium: 'Средний', high: 'Высокий' }
export type Named = { id: number; name: string }
export type Profile = Named & { login: string; role: Role; site_id: number; active: boolean }
export type Equipment = Named & { inventory_no: string; site_id: number; model: string; active: boolean }
export type Ticket = {
  id: number
  version: number
  status: Status
  description: string
  inventory_no: string
  equipment_name: string
  priority: keyof typeof priorities | null
  due_at: string | null
  technician: string | null
  category: string | null
  site: string
  overdue: boolean
  created_at: string
}
export type Change = {
  version: number
  actor: string
  action: string
  occurred_at: string
  next_status: Status
  reason: string | null
  text: string | null
}
export const actions = {
  assign: ['dispatcher', 'new', 'Назначить'],
  edit: ['operator', 'new', 'Сохранить описание'],
  cancel: ['operator', 'new', 'Отменить заявку'],
  start: ['technician', 'assigned', 'Начать работу'],
  submit: ['technician', 'working', 'Передать на проверку'],
  comments: ['technician', 'working', 'Добавить комментарий'],
  accept: ['dispatcher', 'review', 'Принять работу'],
  return: ['dispatcher', 'review', 'Вернуть в работу'],
} as const
export type Action = keyof typeof actions
export function allowed(role: Role, status: Status) {
  return (Object.keys(actions) as Action[]).filter((k) => actions[k][0] === role && actions[k][1] === status)
}
export function localTime(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
export function queryString(
  q: string,
  filter: string,
  priority: string,
  technician: string,
  machine: string,
  page: number,
  order = 'id',
) {
  const params = new URLSearchParams({ page: String(page) })
  if (order !== 'id') params.set('sort', order)
  if (q.trim()) params.set('q', q.trim())
  if (filter === 'late') params.set('overdue', 'true')
  else if (filter !== 'all') params.set('status', filter)
  if (priority) params.set('priority', priority)
  if (technician) params.set('technician_id', technician)
  if (machine) params.set('equipment_id', machine)
  return params.toString()
}
export class RetryKey {
  private last = ''
  private key = ''
  forBody(body: object) {
    const next = JSON.stringify(body)
    if (next !== this.last) {
      this.last = next
      this.key = crypto.getRandomValues(new Uint32Array(4)).join('-')
    }
    return this.key
  }
}
