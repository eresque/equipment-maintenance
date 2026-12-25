import { useEffect, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import {
  AlertTriangle,
  Boxes,
  CalendarDays,
  Check,
  ChevronRight,
  CircleCheck,
  CircleDashed,
  ClipboardList,
  Inbox,
  Layers,
  ListFilter,
  LogOut,
  Plus,
  RotateCcw,
  Search,
  Wrench,
  X,
} from 'lucide-react'
import '@fontsource-variable/manrope'
import './style.css'
import {
  roles,
  priorities,
  states,
  queryString,
  type Named,
  type Ticket,
  type Profile,
  type Equipment,
} from './model'
import { api, Failure } from './api'
import { Dialog, Brand } from './shared'
import { Details, NewTicket, Deadline, Status } from './ticket'
import { Catalog } from './catalog'

function Avatar({ name }: { name: string }) {
  return (
    <span className={'avatar ' + (name.length % 2 === 0 ? 'lilac' : '')}>
      {name
        .split(' ')
        .slice(0, 2)
        .map((s) => s[0])
        .join('')}
    </span>
  )
}

function App() {
  const [user, setUser] = useState<Profile | null>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    api<Profile>('/session')
      .then(setUser)
      .catch((e: Failure) => {
        setUser(null)
        if (e.status !== 401) setError(e.message)
      })
    function expire() {
      setUser(null)
      setError('Сеанс истёк. Войдите снова')
    }
    window.addEventListener('session-expired', expire)
    return () => window.removeEventListener('session-expired', expire)
  }, [])
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const form = new FormData(e.currentTarget)
    try {
      setUser(await api<Profile>('/session', 'POST', Object.fromEntries(form)))
    } catch (ex) {
      setError((ex as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function logout() {
    try {
      await api('/session', 'DELETE')
      history.replaceState(null, '', '/')
      setUser(null)
      setError('')
    } catch {
      setError('Не удалось выйти. Проверьте соединение и повторите попытку')
    }
  }
  if (user === undefined)
    return (
      <main className="wrap top" role="status">
        Загрузка профиля…
      </main>
    )
  if (!user)
    return (
      <main className="gate">
        <section>
          <Brand />
          <h1>Вход в систему</h1>
          <p>Заявки на обслуживание оборудования</p>
          <form onSubmit={login}>
            <label>
              Логин
              <input name="login" autoComplete="username" required autoFocus />
            </label>
            <label>
              Пароль
              <input type="password" name="password" autoComplete="current-password" required />
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy}>
              {busy ? 'Входим…' : 'Войти'}
            </button>
          </form>
        </section>
      </main>
    )
  return <Workspace key={user.id} user={user} logout={logout} sessionError={error} />
}

function Workspace({
  user,
  logout,
  sessionError,
}: {
  user: Profile
  logout: () => void
  sessionError: string
}) {
  const role = user.role
  const admin = role === 'admin'
  const [view, setView] = useState(admin ? 'accounts' : 'queue')
  const [filter, setFilter] = useState('all')
  const [q, setQ] = useState('')
  const [priority, setPriority] = useState('')
  const [order, setOrder] = useState('id')
  const [tech, setTech] = useState('')
  const [machine, setMachine] = useState('')
  const [page, setPage] = useState(1)
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [results, setResults] = useState<Ticket[]>([])
  const [queueFailed, setQueueFailed] = useState(false)
  const [total, setTotal] = useState(0)
  const [equipment, setEquipment] = useState<Equipment[]>([])
  const [techs, setTechs] = useState<Named[]>([])
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const refresh = () => setRevision((r) => r + 1)
  const [modal, setModal] = useState<number | 'add' | null>(() =>
    !admin && /^#\d+$/.test(location.hash) ? Number(location.hash.slice(1)) : null,
  )
  const open = (id: number | 'add' | null) => {
    history.replaceState(null, '', typeof id === 'number' ? '#' + id : '/')
    setModal(id)
  }
  const params = queryString(q, filter, priority, tech, machine, page, order)
  const registry = role === 'dispatcher' || role === 'operator'
  useEffect(() => {
    if (admin || view !== 'queue') return
    let active = true
    setLoading(true)
    setQueueFailed(false)
    setError('')
    const timer = setTimeout(() => {
      api<{ items: Ticket[]; total: number }>('/requests?' + params)
        .then((res) => {
          if (active) {
            setResults(res.items)
            setTotal(res.total)
          }
        })
        .catch((err) => {
          if (active) {
            setResults([])
            setTotal(0)
            setQueueFailed(true)
            setError(err.message)
          }
        })
        .finally(() => {
          if (active) setLoading(false)
        })
    }, 150)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [params, revision, view, admin])
  // Counters describe the entire visible queue, independent of filters or page.
  useEffect(() => {
    if (admin || view !== 'queue') return
    let active = true
    api<Record<string, number>>('/summary')
      .then((summary) => {
        if (active) setCounts(summary)
      })
      .catch((err) => {
        if (active) {
          setCounts({})
          setError(err.message)
        }
      })
    return () => {
      active = false
    }
  }, [revision, view, admin])
  useEffect(() => {
    if (!registry || view !== 'queue') return
    let active = true
    Promise.all([api<Equipment[]>('/equipment'), role === 'dispatcher' ? api<Named[]>('/technicians') : []])
      .then(([e, t]) => {
        if (active) {
          setEquipment(e)
          setTechs(t)
        }
      })
      .catch((err) => {
        if (active) setError(err.message)
      })
    return () => {
      active = false
    }
  }, [registry, revision, role, view])
  const stats = [
    { key: 'all', name: 'Все заявки', icon: Layers },
    { key: 'new', name: 'Новые', icon: Inbox },
    { key: 'working', name: 'В работе', icon: Wrench },
    { key: 'review', name: 'На проверке', icon: CircleCheck },
    { key: 'late', name: 'Просрочены', icon: AlertTriangle },
  ]

  function resetFilters() {
    setQ('')
    setFilter('all')
    setPriority('')
    setMachine('')
    setTech('')
    setOrder('id')
    setPage(1)
  }
  function go(target: string) {
    setView(target)
    resetFilters()
    setMessage('')
    setError('')
    refresh()
  }
  function save(t: Ticket) {
    open(null)
    go('queue')
    setMessage('Заявка №' + t.id + ' · ' + states[t.status])
  }
  const tabs: Record<string, string> = admin
    ? { accounts: 'Пользователи', sites: 'Участки', categories: 'Категории', audit: 'Аудит' }
    : {
        queue: role === 'technician' ? 'Мои работы' : role === 'operator' ? 'Мои заявки' : 'Очередь заявок',
        ...(registry ? { equipment: 'Оборудование' } : {}),
      }
  return (
    <>
      <header>
        <div className="wrap">
          <Brand />
          <nav>
            {Object.entries(tabs).map(([key, title]) => (
              <button key={key} aria-pressed={view === key} onClick={() => go(key)}>
                {key === 'queue' ? <ClipboardList /> : key === 'equipment' ? <Boxes /> : null}
                {key === 'queue' ? 'Заявки' : title}
              </button>
            ))}
          </nav>
          <div className="account">
            <Avatar name={user.name} />
            <div>
              <small>{roles[role]}</small>
              <b>{user.login}</b>
            </div>
            <button className="icon" aria-label="Выйти" title="Выйти" onClick={logout}>
              <LogOut />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="line top">
          <span>
            <CalendarDays />
            {new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}
          </span>
          <button onClick={refresh}>
            <RotateCcw />
            Обновить
          </button>
        </div>
        <div className="line heading">
          <h1>{tabs[view]}</h1>
          {role === 'operator' && (
            <button className="primary" onClick={() => open('add')}>
              <Plus />
              Новая заявка
            </button>
          )}
        </div>
        {(error || sessionError) && <p role="alert">{sessionError || error}</p>}
        {message && (
          <div className="notice" role="status">
            <Check />
            {message}
            <button className="icon" aria-label="Скрыть" onClick={() => setMessage('')}>
              <X />
            </button>
          </div>
        )}
        {view !== 'queue' ? (
          <Catalog
            key={view}
            section={view}
            user={user}
            revision={revision}
            refresh={refresh}
            show={(id) => {
              go('queue')
              setMachine(String(id))
            }}
          />
        ) : (
          <>
            {machine && (
              <button className="secondary scope" onClick={resetFilters}>
                {equipment.find((e) => String(e.id) === machine)?.inventory_no || 'Оборудование'} · Все заявки{' '}
                <X />
              </button>
            )}
            <div className="stats">
              {stats.map(({ key, name, icon: Icon }) => (
                <button
                  key={key}
                  className={key}
                  aria-pressed={filter === key}
                  onClick={() => {
                    resetFilters()
                    setFilter(key)
                  }}
                >
                  <span>
                    <Icon />
                    {name}
                  </span>
                  <b>{counts[key === 'all' ? 'total' : key === 'late' ? 'overdue' : key] ?? '–'}</b>
                </button>
              ))}
            </div>
            <section>
              <div className="tools">
                <label className="search">
                  <Search />
                  <input
                    type="search"
                    maxLength={100}
                    value={q}
                    aria-label="Поиск заявок"
                    onChange={(e) => {
                      setPage(1)
                      setQ(e.target.value)
                    }}
                    placeholder="Номер, оборудование или описание"
                  />
                </label>
                <div className="filters">
                  {role === 'dispatcher' && (
                    <select
                      aria-label="Исполнитель"
                      value={tech}
                      onChange={(e) => {
                        setPage(1)
                        setTech(e.target.value)
                      }}
                    >
                      <option value="">Все техники</option>
                      {techs.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <select
                    aria-label="Статус"
                    value={filter}
                    onChange={(e) => {
                      setPage(1)
                      setFilter(e.target.value)
                    }}
                  >
                    <option value="all">Все статусы</option>
                    {Object.entries(states).map(([v, s]) => (
                      <option key={v} value={v}>
                        {s}
                      </option>
                    ))}
                    <option value="late">Просрочены</option>
                  </select>
                  <select
                    aria-label="Приоритет"
                    value={priority}
                    onChange={(e) => {
                      setPage(1)
                      setPriority(e.target.value)
                    }}
                  >
                    <option value="">Все приоритеты</option>
                    {Object.entries(priorities).map(([v, s]) => (
                      <option key={v} value={v}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Сортировка"
                    value={order}
                    onChange={(e) => {
                      setPage(1)
                      setOrder(e.target.value)
                    }}
                  >
                    <option value="id">Сначала новые</option>
                    <option value="due_at">По сроку</option>
                    <option value="priority">По приоритету</option>
                  </select>
                </div>
              </div>
              <div className="grid titles">
                <span>№</span>
                <span>Заявка и оборудование</span>
                <span>Статус</span>
                <span>Приоритет</span>
                <span>Исполнитель</span>
                <span>Срок</span>
              </div>
              {results.map((t) => (
                <button className="grid item" key={t.id} onClick={() => open(t.id)}>
                  <span className="id">№{t.id}</span>
                  <span className="subject">
                    <b>{t.description}</b>
                    <small>
                      {t.inventory_no} · {t.equipment_name}
                    </small>
                  </span>
                  <Status ticket={t} />
                  <span className="priority">
                    {!t.priority ? (
                      '—'
                    ) : (
                      <>
                        <i className={'p' + t.priority} />
                        {priorities[t.priority]}
                      </>
                    )}
                  </span>
                  <span className="assignee">
                    {t.technician ? (
                      <>
                        <Avatar name={t.technician} />
                        {t.technician}
                      </>
                    ) : role === 'dispatcher' && t.status === 'new' ? (
                      <span className="assign">Назначить</span>
                    ) : (
                      <span className="muted">Не назначен</span>
                    )}
                  </span>
                  <Deadline ticket={t} />
                  <ChevronRight className="arrow" />
                </button>
              ))}
              {!loading && !error && !results.length && (
                <div className="empty">
                  <CircleDashed />
                  <h3>Заявки не найдены</h3>
                  <button className="secondary" onClick={resetFilters}>
                    <ListFilter />
                    Сбросить фильтры
                  </button>
                </div>
              )}
              <footer>
                <span>{loading ? 'Загрузка…' : queueFailed ? 'Очередь недоступна' : 'Найдено ' + total}</span>
                {(total > 25 || page > 1) && (
                  <div className="buttons">
                    <button disabled={page === 1} onClick={() => setPage(page - 1)}>
                      Назад
                    </button>
                    {page}
                    <button disabled={page * 25 >= total} onClick={() => setPage(page + 1)}>
                      Далее
                    </button>
                  </div>
                )}
              </footer>
            </section>
          </>
        )}
      </main>
      {typeof modal === 'number' && (
        <Dialog title={'Заявка №' + modal} close={() => open(null)}>
          <Details id={modal} role={role} save={save} refresh={refresh} />
        </Dialog>
      )}
      {modal === 'add' && (
        <Dialog title="Новая заявка" close={() => open(null)}>
          <NewTicket equipment={equipment} save={save} initial={machine ? Number(machine) : undefined} />
        </Dialog>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
