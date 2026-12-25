import { useEffect, useState, type FormEvent } from 'react'
import { Boxes, Plus } from 'lucide-react'
import { api } from './api'
import { roles, type Named, type Profile, type Equipment } from './model'
import { Dialog } from './shared'
import { Choice } from './ticket'

type Entry = Named & Partial<Profile & Equipment>
type Log = {
  id: number
  login: string
  action: string
  entity: string
  entity_id: number
  occurred_at: string
}
const entities: Record<string, string> = {
  accounts: 'Пользователь',
  requests: 'Заявка',
  sites: 'Участок',
  categories: 'Категория',
  equipment: 'Оборудование',
}
const operations: Record<string, string> = {
  create: 'Создание',
  delete: 'Удаление',
  update: 'Изменение',
  assign: 'Назначение',
  edit: 'Правка',
  start: 'Начало работы',
  comments: 'Комментарий',
  submit: 'Сдача',
  accept: 'Приёмка',
  cancel: 'Отмена',
  return: 'Возврат',
}

export function Catalog({
  section,
  user,
  revision,
  refresh,
  show,
}: {
  section: string
  user: Profile
  revision: number
  refresh: () => void
  show: (id: number) => void
}) {
  const [rows, setRows] = useState<Entry[]>([])
  const [logs, setLogs] = useState<Log[]>([])
  const [sites, setSites] = useState<Named[]>([])
  const [edit, setEdit] = useState<Partial<Entry> | null>(null)
  const [error, setError] = useState('')
  const [invalid, setInvalid] = useState('')
  const [pending, setPending] = useState(false)
  const [loading, setLoading] = useState(true)
  const [confirm, setConfirm] = useState(false)
  const accounts = section === 'accounts'
  const machines = section === 'equipment'
  const audit = section === 'audit'
  const writer = user.role !== 'operator' && !audit
  const path = '/' + section
  useEffect(() => {
    let active = true
    setError('')
    setLoading(true)
    async function load() {
      if (audit) {
        const events = await api<Log[]>(path)
        if (active) setLogs(events)
      } else {
        const [items, groups] = await Promise.all([
          api<Entry[]>(path),
          (machines || accounts) && writer ? api<Named[]>('/sites') : [],
        ])
        if (active) {
          setRows(items)
          setSites(groups)
        }
      }
    }
    load()
      .catch((e) => {
        if (active) setError(e.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [section, revision])
  function open(item: Partial<Entry>) {
    setInvalid('')
    setEdit(item)
    setConfirm(false)
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const data: Record<string, unknown> = Object.fromEntries(form)
    if (accounts || machines) {
      data.site_id = Number(data.site_id)
      data.active = form.has('active')
    }
    if (accounts && !data.password) delete data.password
    setPending(true)
    try {
      if (edit?.id) await api(path + '/' + edit.id, confirm ? 'DELETE' : 'PATCH', confirm ? undefined : data)
      else await api(path, 'POST', data)
      setEdit(null)
      refresh()
    } catch (ex) {
      setInvalid((ex as Error).message)
    } finally {
      setPending(false)
    }
  }
  if (error) return <p role="alert">{error}</p>
  if (loading) return <p role="status">Загрузка…</p>
  if (audit)
    return (
      <section className="audit">
        {!logs.length && <p>Пока нет записей</p>}
        {logs.map((l) => (
          <div key={l.id}>
            <b>
              {entities[l.entity]} №{l.entity_id} · {operations[l.action]}
            </b>
            <span>
              {l.login} · {new Date(l.occurred_at).toLocaleString('ru-RU')}
            </span>
          </div>
        ))}
      </section>
    )
  return (
    <>
      {writer && (
        <button className="primary scope" onClick={() => open({})}>
          <Plus />
          Добавить
        </button>
      )}
      <div className="machines">
        {!rows.length && <p>Нет записей</p>}
        {rows.map((o) => (
          <section className="entry" key={o.id}>
            <Boxes />
            <h3>
              {o.inventory_no || o.login}
              {o.inventory_no || o.login ? ' · ' : ''}
              {o.name}
            </h3>
            {o.model && <p>{o.model}</p>}
            {o.role && <p>{roles[o.role]}</p>}
            <small>{sites.find((s) => s.id === o.site_id)?.name}</small>
            {o.active === false && <b>{machines ? 'Архив' : 'Доступ отключён'}</b>}
            <div className="buttons">
              {machines && (
                <button className="secondary" onClick={() => show(o.id)}>
                  Заявки
                </button>
              )}
              {writer && (
                <button className="secondary" onClick={() => open(o)}>
                  Изменить
                </button>
              )}
            </div>
          </section>
        ))}
      </div>
      {edit && (
        <Dialog title={entities[section]} close={() => setEdit(null)}>
          <form onSubmit={save}>
            {confirm ? (
              <p>Удалить категорию «{edit.name}»?</p>
            ) : (
              <>
                <label>
                  {accounts ? 'Имя' : 'Название'}
                  <input name="name" defaultValue={edit.name} required maxLength={100} />
                </label>
                {accounts && (
                  <>
                    <label>
                      Логин
                      <input
                        name="login"
                        autoComplete="off"
                        defaultValue={edit.login}
                        required
                        pattern="[a-zA-Z0-9._\-]{1,50}"
                      />
                    </label>
                    <label>
                      {edit.id ? 'Новый пароль (необязательно)' : 'Пароль от 12 символов'}
                      <input
                        autoComplete="new-password"
                        name="password"
                        type="password"
                        required={!edit.id}
                        minLength={12}
                        maxLength={128}
                      />
                    </label>
                    <label>
                      Роль
                      <select name="role" defaultValue={edit.role || 'operator'}>
                        {Object.entries(roles).map(([v, s]) => (
                          <option key={v} value={v}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
                {machines && (
                  <>
                    <label>
                      Инвентарный номер
                      <input name="inventory_no" required maxLength={50} defaultValue={edit.inventory_no} />
                    </label>
                    <label>
                      Модель
                      <input name="model" defaultValue={edit.model} maxLength={100} />
                    </label>
                  </>
                )}
                {(accounts || machines) && (
                  <>
                    <Choice name="site_id" label="Участок" options={sites} initial={edit.site_id} />
                    <label className="toggle">
                      <input type="checkbox" name="active" defaultChecked={edit.active ?? true} />
                      {machines ? 'Активно (снимите для архивации)' : 'Доступ разрешён'}
                    </label>
                  </>
                )}
              </>
            )}
            {invalid && <p role="alert">{invalid}</p>}
            <div className="buttons">
              <button className="primary" disabled={pending}>
                {confirm ? 'Подтвердить удаление' : 'Сохранить'}
              </button>
              {edit.id && section === 'categories' && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setInvalid('')
                    setConfirm(!confirm)
                  }}
                >
                  {confirm ? 'Назад' : 'Удалить'}
                </button>
              )}
            </div>
          </form>
        </Dialog>
      )}
    </>
  )
}
