import { translate as tr } from './preferences'
import { Notice } from './shared'
import { locale, applyLanguage, queuePreferences, rememberQueue } from './preferences'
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
import { Dialog, Brand, Language, Recovery } from './shared'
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
  const [, updateLanguage] = useState(locale)
  const language = <Language onChange={() => updateLanguage(locale)} />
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
      setError(tr('Сеанс истёк. Войдите снова'))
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
      setError(tr('Не удалось выйти. Проверьте соединение и повторите попытку'))
    }
  }
  if (user === undefined)
    return (
      <main className="wrap top" role="status">
        {tr('Загрузка профиля…')}
      </main>
    )
  if (!user)
    return (
      <main className="gate">
        <section>
          <div className="line"><Brand />{language}</div>
          <h1>{tr('Вход в систему')}</h1>
          <p>{tr('Заявки на обслуживание оборудования')}</p>
          <form onSubmit={login}>
            <label>
              {tr('Логин')}
              <input name="login" autoComplete="username" required autoFocus />
            </label>
            <label>
              {tr('Пароль')}
              <input type="password" name="password" autoComplete="current-password" required />
            </label>
            {error && <Notice message={error} />}
            <button className="primary" disabled={busy}>
              {busy ? tr('Входим…') : tr('Войти')}
            </button>
          </form>
        </section>
      </main>
    )
  return <Workspace key={user.id} user={user} logout={logout} sessionError={error} language={language} />
}

function Workspace({
  user,
  logout,
  sessionError,
  language,
}: {
  user: Profile
  logout: () => void
  sessionError: string
  language: React.ReactNode
}) {
  const role = user.role
  const admin = role === 'admin'
  const [view, setView] = useState(admin ? 'accounts' : 'queue')
  const preferenceKey = 'queue.' + role + '.' + user.id
  const [initial] = useState(() => queuePreferences(preferenceKey))
  const [filter, setFilter] = useState(initial.filter)
  const [q, setQ] = useState('')
  const [priority, setPriority] = useState(initial.priority)
  const [order, setOrder] = useState(initial.order)
  useEffect(() => {
    if (!admin) rememberQueue(preferenceKey, filter, priority, order)
  }, [admin, preferenceKey, filter, priority, order])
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
    if (typeof id === 'number') history.pushState({ ticket: id }, '', '#' + id)
    else if (history.state?.ticket) history.back()
    else if (location.hash) history.replaceState(null, '', '/')
    setModal(id)
  }
  useEffect(() => {
    function restore() {
      if (!admin) setModal(/^#\d+$/.test(location.hash) ? Number(location.hash.slice(1)) : null)
    }
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [admin])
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
    { key: 'all', name: tr('Все заявки'), icon: Layers },
    { key: 'new', name: tr('Новые'), icon: Inbox },
    { key: 'working', name: tr('В работе'), icon: Wrench },
    { key: 'review', name: tr('На проверке'), icon: CircleCheck },
    { key: 'late', name: tr('Просрочены'), icon: AlertTriangle },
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
    setMessage(tr('Заявка №') + t.id + ' · ' + tr(states[t.status]))
  }
  const tabs: Record<string, string> = admin
    ? { accounts: tr('Пользователи'), sites: tr('Участки'), categories: tr('Категории'), audit: tr('Аудит') }
    : {
        queue: role === 'technician' ? tr('Мои работы') : role === 'operator' ? tr('Мои заявки') : tr('Очередь заявок'),
        ...(registry ? { equipment: tr('Оборудование') } : {}),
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
                {key === 'queue' ? tr('Заявки') : title}
              </button>
            ))}
          </nav>
          <div className="account">
            {language}
            <Avatar name={user.name} />
            <div>
              <small>{tr(roles[role])}</small>
              <b>{user.login}</b>
            </div>
            <button className="icon" aria-label={tr('Выйти')} title={tr('Выйти')} onClick={logout}>
              <LogOut />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="line top">
          <span>
            <CalendarDays />
            {new Date().toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })}
          </span>
          <button onClick={refresh}>
            <RotateCcw />
            {tr('Обновить')}
          </button>
        </div>
        <div className="line heading">
          <h1>{tabs[view]}</h1>
          {role === 'operator' && (
            <button className="primary" onClick={() => open('add')}>
              <Plus />
              {tr('Новая заявка')}
            </button>
          )}
        </div>
        {(error || sessionError) && <Notice message={sessionError || error} />}
        {message && (
          <div className="notice" role="status">
            <Check aria-hidden="true" />
            <strong>{tr('Сохранено')}</strong>
            {message}
            <button className="icon" aria-label={tr('Скрыть')} onClick={() => setMessage('')}>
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
                {equipment.find((e) => String(e.id) === machine)?.inventory_no || tr('Оборудование')} · {tr('Все заявки')}{' '}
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
                    aria-label={tr('Поиск заявок')}
                    onChange={(e) => {
                      setPage(1)
                      setQ(e.target.value)
                    }}
                    placeholder={tr('Номер, оборудование или описание')}
                  />
                </label>
                <div className="filters">
                  {role === 'dispatcher' && (
                    <select
                      aria-label={tr('Исполнитель')}
                      value={tech}
                      onChange={(e) => {
                        setPage(1)
                        setTech(e.target.value)
                      }}
                    >
                      <option value="">{tr('Все техники')}</option>
                      {techs.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <select
                    aria-label={tr('Статус')}
                    value={filter}
                    onChange={(e) => {
                      setPage(1)
                      setFilter(e.target.value)
                    }}
                  >
                    <option value="all">{tr('Все статусы')}</option>
                    {Object.entries(states).map(([v, s]) => (
                      <option key={v} value={v}>
                        {tr(s)}
                      </option>
                    ))}
                    <option value="late">{tr('Просрочены')}</option>
                  </select>
                  <select
                    aria-label={tr('Приоритет')}
                    value={priority}
                    onChange={(e) => {
                      setPage(1)
                      setPriority(e.target.value)
                    }}
                  >
                    <option value="">{tr('Все приоритеты')}</option>
                    {Object.entries(priorities).map(([v, s]) => (
                      <option key={v} value={v}>
                        {tr(s)}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={tr('Сортировка')}
                    value={order}
                    onChange={(e) => {
                      setPage(1)
                      setOrder(e.target.value)
                    }}
                  >
                    <option value="id">{tr('Сначала новые')}</option>
                    <option value="due_at">{tr('По сроку')}</option>
                    <option value="priority">{tr('По приоритету')}</option>
                  </select>
                </div>
              </div>
              <div className="grid titles">
                <span>№</span>
                <span>{tr('Заявка и оборудование')}</span>
                <span>{tr('Статус')}</span>
                <span>{tr('Приоритет')}</span>
                <span>{tr('Исполнитель')}</span>
                <span>{tr('Срок')}</span>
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
                        {tr(priorities[t.priority])}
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
                      <span className="assign">{tr('Назначить')}</span>
                    ) : (
                      <span className="muted">{tr('Не назначен')}</span>
                    )}
                  </span>
                  <Deadline ticket={t} />
                  <ChevronRight className="arrow" />
                </button>
              ))}
              {!loading && !error && !results.length && (
                <div className="empty" role="status">
                  <CircleDashed />
                  <h2>{tr('Заявки не найдены')}</h2>
                  <button className="secondary" onClick={resetFilters}>
                    <ListFilter />
                    {tr('Сбросить фильтры')}
                  </button>
                </div>
              )}
              <footer>
                <span>{loading ? tr('Загрузка…') : queueFailed ? tr('Очередь недоступна') : tr('Найдено ') + total}</span>
                {(total > 25 || page > 1) && (
                  <div className="buttons">
                    <button disabled={page === 1} onClick={() => setPage(page - 1)}>
                      {tr('Назад')}
                    </button>
                    {page}
                    <button disabled={page * 25 >= total} onClick={() => setPage(page + 1)}>
                      {tr('Далее')}
                    </button>
                  </div>
                )}
              </footer>
            </section>
          </>
        )}
      </main>
      {typeof modal === 'number' && (
        <Dialog title={tr('Заявка №') + modal} close={() => open(null)}>
          <Details id={modal} role={role} save={save} refresh={refresh} />
        </Dialog>
      )}
      {modal === 'add' && (
        <Dialog title={tr('Новая заявка')} close={() => open(null)}>
          <NewTicket equipment={equipment} save={save} initial={machine ? Number(machine) : undefined} />
        </Dialog>
      )}
    </>
  )
}
applyLanguage()
createRoot(document.getElementById('root')!).render(<Recovery><App /></Recovery>)
