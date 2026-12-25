import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Clock3 } from 'lucide-react'
import {
  actions,
  allowed,
  priorities,
  states,
  localTime,
  RetryKey,
  type Ticket,
  type Action,
  type Role,
  type Change,
  type Equipment,
  type Named,
} from './model'
import { api, Failure } from './api'

export function Status({ ticket: t }: { ticket: Ticket }) {
  return (
    <span className={'status ' + t.status}>
      <i />
      {states[t.status]}
    </span>
  )
}

export function Deadline({ ticket: t }: { ticket: Ticket }) {
  if (!t.due_at) return <span className="muted">Без срока</span>
  const [day, time] = localTime(new Date(t.due_at)).split('T')
  const label = day === localTime(new Date()).slice(0, 10) ? 'Сегодня' : day.split('-').reverse().join('.')
  return (
    <span className={t.overdue ? 'overdue' : 'deadline'}>
      {t.overdue && <Clock3 size={14} />}
      {label}, {time}
    </span>
  )
}
export function Choice({
  label,
  name,
  options,
  initial = '',
}: {
  label: string
  name: string
  options: Named[]
  initial?: number | ''
}) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={initial} required>
        <option disabled value="">
          Выберите
        </option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  )
}

type Saved = (t: Ticket) => void
export function NewTicket({
  equipment,
  save,
  initial,
}: {
  equipment: Equipment[]
  save: Saved
  initial?: number
}) {
  const retry = useRef(new RetryKey())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const body = {
      equipment_id: Number(data.get('equipment_id')),
      description: String(data.get('description')).trim(),
    }
    if (!body.description) return setError('Опишите неисправность')
    setBusy(true)
    setError('')
    try {
      save(await api<Ticket>('/requests', 'POST', body, retry.current.forBody(body)))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={add}>
      <Choice
        name="equipment_id"
        label="Оборудование"
        initial={initial}
        options={equipment.map((e) => ({ ...e, name: e.inventory_no + ' · ' + e.name }))}
      />
      <label>
        Описание неисправности
        <textarea
          placeholder="Что произошло и при каких условиях?"
          required
          maxLength={500}
          name="description"
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy || !equipment.length} className="primary">
        Создать заявку
      </button>
      {!equipment.length && <p>На участке нет активного оборудования</p>}
    </form>
  )
}

const labels: Record<string, string> = {
  create: 'Регистрация',
  assign: 'Назначение',
  edit: 'Изменение описания',
  cancel: 'Отмена',
  start: 'Начало работы',
  comments: 'Комментарий',
  submit: 'Результат',
  return: 'Возврат',
  accept: 'Приёмка',
}

export function Details({
  id,
  role,
  save,
  refresh,
}: {
  id: number
  role: Role
  save: Saved
  refresh: () => void
}) {
  const [ticket, setTicket] = useState<Ticket>()
  const [events, setEvents] = useState<Change[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [revision, reload] = useState(0)
  const [categories, setCategories] = useState<Named[]>([])
  const [technicians, setTechnicians] = useState<Named[]>([])
  const url = '/requests/' + id
  useEffect(() => {
    let active = true
    setError('')
    setConflict(false)
    setTicket(undefined)
    Promise.all([
      api<Ticket>(url),
      api<Change[]>(url + '/events'),
      role === 'dispatcher' ? api<Named[]>('/categories') : [],
      role === 'dispatcher' ? api<Named[]>('/technicians') : [],
    ])
      .then(([t, h, c, u]) => {
        if (active) {
          setTicket(t)
          setEvents(h)
          setCategories(c)
          setTechnicians(u)
        }
      })
      .catch((err) => {
        if (active) setError(err.message)
      })
    return () => {
      active = false
    }
  }, [url, role, revision])
  if (!ticket) return error ? <p role="alert">{error}</p> : <p role="status">Загрузка карточки…</p>
  const t = ticket
  const keys = allowed(role, t.status)
  async function act(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const action = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement)?.value as Action
    if (!keys.includes(action)) return
    const data = new FormData(form)
    const val = (key: string) => String(data.get(key) || '').trim()
    const body: Record<string, unknown> = { version: t.version }
    if (action === 'assign') {
      const due = new Date(val('due_at'))
      if (!Number.isFinite(due.getTime()) || due <= new Date() || due.getFullYear() > 9999) {
        setError('Укажите корректный будущий срок')
        const field = form.elements.namedItem('due_at') as HTMLInputElement
        field.focus()
        return
      }
      Object.assign(body, {
        category_id: +val('category_id'),
        technician_id: +val('technician_id'),
        priority: val('priority'),
        due_at: due.toISOString(),
      })
    }
    if (action === 'edit') body.description = val('description')
    if (action === 'submit') body.result = val('note')
    if (action === 'comments') body.text = val('note')
    if (action === 'return' || action === 'cancel') body.reason = val('reason')
    setBusy(true)
    setError('')
    try {
      save(
        await api<Ticket>(
          action === 'edit' ? url : url + '/' + action,
          action === 'edit' ? 'PATCH' : 'POST',
          body,
        ),
      )
    } catch (err) {
      const ex = err as Failure
      setError(ex.message)
      setConflict(ex.status === 409)
      const key = ['result', 'text'].includes(ex.field || '') ? 'note' : ex.field
      if (key) (form.elements.namedItem(key) as HTMLElement | null)?.focus()
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Status ticket={t} />
      <h3>{t.description}</h3>
      <p>
        {t.equipment_name} {t.inventory_no} · {t.site}
      </p>
      {t.technician && (
        <dl>
          <div>
            <dt>Исполнитель</dt>
            <dd>{t.technician}</dd>
          </div>
          <div>
            <dt>Категория</dt>
            <dd>{t.category}</dd>
          </div>
          <div>
            <dt>Приоритет</dt>
            <dd>{t.priority && priorities[t.priority]}</dd>
          </div>
          <div>
            <dt>Срок</dt>
            <dd>
              <Deadline ticket={t} />
            </dd>
          </div>
        </dl>
      )}
      {!!keys.length && (
        <form onSubmit={act}>
          {keys.includes('assign') && (
            <>
              <h4>Назначение работы</h4>
              <div className="pair">
                <Choice name="category_id" label="Категория" options={categories} />
                <label>
                  Приоритет
                  <select name="priority" defaultValue="medium">
                    {Object.entries(priorities).map(([v, s]) => (
                      <option key={v} value={v}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <Choice name="technician_id" label="Исполнитель" options={technicians} />
              <label>
                Срок завершения
                <input
                  type="datetime-local"
                  name="due_at"
                  required
                  max="9999-12-31T23:59"
                  min={localTime(new Date())}
                  defaultValue={localTime(new Date(Date.now() + 4 * 3600000))}
                />
              </label>
            </>
          )}
          {keys.includes('submit') && (
            <label>
              Результат работы или комментарий
              <textarea name="note" maxLength={500} required />
            </label>
          )}
          {keys.includes('cancel') && (
            <>
              <label>
                Описание неисправности
                <textarea name="description" defaultValue={t.description} maxLength={500} />
              </label>
              <label>
                Причина отмены
                <textarea name="reason" maxLength={500} />
              </label>
            </>
          )}
          {keys.includes('return') && (
            <label>
              Причина возврата (только для доработки)
              <textarea name="reason" maxLength={500} />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          {conflict ? (
            <button
              type="button"
              className="primary"
              onClick={() => {
                reload(revision + 1)
                refresh()
              }}
            >
              Обновить карточку
            </button>
          ) : (
            <div className="buttons">
              {keys.map((k, i) => (
                <button disabled={busy} value={k} key={k} className={i ? 'secondary' : 'primary'}>
                  {actions[k][2]}
                </button>
              ))}
            </div>
          )}
        </form>
      )}
      <h4>История заявки</h4>
      <ol>
        {events.map((e) => (
          <li key={e.version}>
            <b>{labels[e.action]}</b> · {e.actor}
            <small>
              {new Date(e.occurred_at).toLocaleString('ru-RU')} · {states[e.next_status]}
            </small>
            {e.reason || e.text}
          </li>
        ))}
      </ol>
    </>
  )
}
