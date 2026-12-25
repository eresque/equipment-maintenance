import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Boxes,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  CircleDashed,
  ClipboardList,
  Clock3,
  Inbox,
  Layers,
  ListFilter,
  Plus,
  RotateCcw,
  Search,
  Wrench,
  X,
} from 'lucide-react'
import '@fontsource-variable/manrope'
import './style.css'
import {
  actions,
  canRead,
  categories,
  create,
  equipment,
  initial,
  late,
  machine,
  now,
  priorities,
  roles,
  site,
  states,
  technicians,
  transition,
  type Ticket,
  type Action,
  type Role,
} from './model'

function Status({ ticket: t }: { ticket: Ticket }) {
  return (
    <span className={'status ' + t.status}>
      <i />
      {states[t.status]}
    </span>
  )
}
function Deadline({ ticket: t }: { ticket: Ticket }) {
  if (!t.due) return <span className="muted">Без срока</span>
  const [day, time] = t.due.split('T')
  const label = day === now.slice(0, 10) ? 'Сегодня' : day.split('-').reverse().join('.')
  return (
    <span className={late(t) ? 'overdue' : 'deadline'}>
      {late(t) && <Clock3 size={14} />}
      {label}, {time}
    </span>
  )
}
function Avatar({ name }: { name: string }) {
  return (
    <span className={'avatar ' + (name === technicians[1] ? 'lilac' : '')}>
      {name
        .split(' ')
        .map((s) => s[0])
        .join('')}
    </span>
  )
}
function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="inside">
        <div className="line">
          <h2>{title}</h2>
          <button className="icon" aria-label="Закрыть" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
function Choice({ label, name, options }: { label: string; name: string; options: string[] }) {
  return (
    <label>
      {label}
      <select name={name} defaultValue="" required>
        <option disabled value="">
          Выберите
        </option>
        {options.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
    </label>
  )
}
function Details({
  ticket: t,
  role,
  tech,
  save,
}: {
  ticket: Ticket
  role: Role
  tech: string
  save: (next: Ticket) => void
}) {
  const [error, setError] = useState('')
  const keys = (Object.keys(actions) as Action[]).filter(
    (k) => actions[k][0] === role && actions[k][1] === t.status,
  )
  function act(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement
    if (!submitter) return
    try {
      save(transition(t, role, tech, submitter.value as Action, new FormData(e.currentTarget)))
    } catch (ex) {
      setError((ex as Error).message)
    }
  }
  return (
    <>
      <Status ticket={t} />
      <h3>{t.text}</h3>
      <p>
        {machine(t.code).name} {t.code} · {site(machine(t.code).site)}
      </p>
      {t.tech && (
        <dl>
          {[
            ['Исполнитель', t.tech],
            ['Категория', t.category],
            ['Приоритет', priorities[t.priority]],
            ['Срок', <Deadline ticket={t} />],
          ].map(([k, v]) => (
            <div key={String(k)}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {keys.length > 0 && (
        <form onSubmit={act}>
          {keys.includes('assign') && (
            <>
              <h4>Назначение работы</h4>
              <div className="pair">
                <Choice name="category" label="Категория" options={categories} />
                <Choice name="priority" label="Приоритет" options={priorities} />
              </div>
              <Choice name="tech" label="Исполнитель" options={technicians} />
              <label>
                Срок завершения
                <input type="datetime-local" name="due" required min={now} defaultValue="2026-10-26T14:00" />
              </label>
            </>
          )}
          {keys.includes('submit') && (
            <label>
              Результат работы
              <textarea name="note" required maxLength={500} />
            </label>
          )}
          {keys.includes('cancel') && (
            <label>
              Причина отмены
              <textarea name="note" required maxLength={500} />
            </label>
          )}
          {keys.includes('return') && (
            <label>
              Причина возврата (только для доработки)
              <textarea name="note" maxLength={500} />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="buttons">
            {keys.map((k) => (
              <button
                value={k}
                key={k}
                className={['return', 'cancel'].includes(k) ? 'secondary' : 'primary'}
              >
                {actions[k][3]}
              </button>
            ))}
          </div>
        </form>
      )}
      <h4>История заявки</h4>
      <ol>
        {t.history.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
    </>
  )
}
function App() {
  const [rows, setRows] = useState(initial)
  const [person, setPerson] = useState('dispatcher')
  const role: Role = technicians.includes(person) ? 'technician' : (person as Role)
  const [filter, setFilter] = useState('all')
  const [q, setQ] = useState('')
  const [priority, setPriority] = useState('')
  const [view, setView] = useState<'queue' | 'equipment'>('queue')
  const [modal, setModal] = useState<null | 'add' | 'reset' | number>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const visible = rows.filter((t) => canRead(t, role, person))
  const selected = visible.find((t) => t.id === modal)
  const available = equipment.filter(
    (e) =>
      role === 'dispatcher' || (role === 'operator' ? e.site === 1 : visible.some((t) => t.code === e.code)),
  )
  const stats = [
    { key: 'all', name: 'Все заявки', icon: Layers },
    { key: 'new', name: 'Новые', icon: Inbox },
    { key: 'working', name: 'В работе', icon: Wrench },
    { key: 'review', name: 'На проверке', icon: CircleCheck },
    { key: 'late', name: 'Просрочены', icon: AlertTriangle },
  ]
  const matches = (t: Ticket, key: string) => key === 'all' || (key === 'late' ? late(t) : key === t.status)
  const search = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase().replace(/^№/, ''))
  const results = visible.filter(
    (t) =>
      matches(t, filter) &&
      (!priority || priority === priorities[t.priority]) &&
      search([t.id, t.code, t.text, t.tech, machine(t.code).name].join(' ')),
  )
  const resetFilters = () => {
    setQ('')
    setFilter('all')
    setPriority('')
  }
  const go = (target: typeof view) => {
    setView(target)
    resetFilters()
    setMessage('')
  }
  const save = (next: Ticket) => {
    setRows(rows.map((t) => (t.id === next.id ? next : t)))
    setMessage('Заявка №' + next.id + ' · ' + states[next.status])
    setModal(null)
    resetFilters()
  }
  const add = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const text = String(data.get('text')).trim()
    if (!text) {
      setError('Опишите неисправность')
      return
    }
    const next = create(Math.max(...rows.map((t) => t.id)) + 1, String(data.get('code')), text)
    setRows([next, ...rows])
    go('queue')
    setModal(null)
    setMessage('Заявка №' + next.id + ' зарегистрирована')
  }
  return (
    <>
      <header>
        <div className="wrap">
          <div className="brand">
            <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
              <rect width="36" height="36" rx="10" fill="#2852dc" />
              <path d="M7 10h22l-3 5H10zm8 7h6v10h-6z" fill="white" />
            </svg>
            Техпост
          </div>
          <nav>
            <button aria-pressed={view === 'queue'} onClick={() => go('queue')}>
              <ClipboardList />
              Заявки
            </button>
            <button aria-pressed={view === 'equipment'} onClick={() => go('equipment')}>
              <Boxes />
              Оборудование
            </button>
          </nav>
          <div className="account">
            <Avatar name={role === 'technician' ? person : roles[role]} />
            <div>
              <small>Демо-роль</small>
              <b>{role === 'technician' ? person : roles[role]}</b>
            </div>
            <ChevronDown />
            <select
              aria-label="Демо-роль"
              value={person}
              onChange={(e) => {
                setPerson(e.target.value)
                go('queue')
              }}
            >
              <option value="dispatcher">Диспетчер</option>
              <option value="operator">Оператор</option>
              {technicians.map((n) => (
                <option key={n} value={n}>
                  Техник · {n}
                </option>
              ))}
            </select>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="line top">
          <span>
            <CalendarDays />
            26 октября 2026 · 09:00
          </span>
          <button onClick={() => setModal('reset')}>
            <RotateCcw />
            Сбросить демо
          </button>
        </div>
        <div className="line heading">
          <h1>
            {view === 'equipment'
              ? 'Оборудование'
              : role === 'technician'
                ? 'Мои работы'
                : role === 'operator'
                  ? 'Мои заявки'
                  : 'Очередь заявок'}
          </h1>
          {role === 'operator' && (
            <button
              className="primary"
              onClick={() => {
                setError('')
                setModal('add')
              }}
            >
              <Plus />
              Новая заявка
            </button>
          )}
        </div>
        {message && (
          <div className="notice" role="status">
            <Check />
            {message}
            <button className="icon" aria-label="Скрыть" onClick={() => setMessage('')}>
              <X />
            </button>
          </div>
        )}
        {view === 'equipment' ? (
          <div className="machines">
            {available.map((e) => (
              <button
                key={e.code}
                onClick={() => {
                  go('queue')
                  setQ(e.code)
                }}
              >
                <Boxes />
                <b>
                  {e.name} · {e.code}
                </b>
                <span>{site(e.site)}</span>
                <strong>
                  Заявки · {visible.filter((t) => t.code === e.code).length} <ArrowRight />
                </strong>
              </button>
            ))}
          </div>
        ) : (
          <>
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
                  <b>{visible.filter((t) => matches(t, key)).length}</b>
                </button>
              ))}
            </div>
            <section>
              <div className="tools">
                <label className="search">
                  <Search />
                  <input
                    type="search"
                    value={q}
                    aria-label="Поиск заявок"
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Номер, оборудование или описание"
                  />
                </label>
                <div className="filters">
                  <select aria-label="Статус" value={filter} onChange={(e) => setFilter(e.target.value)}>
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
                    onChange={(e) => setPriority(e.target.value)}
                  >
                    <option value="">Все приоритеты</option>
                    {priorities.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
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
                <button className="grid item" key={t.id} onClick={() => setModal(t.id)}>
                  <span className="id">№{t.id}</span>
                  <span className="subject">
                    <b>{t.text}</b>
                    <small>
                      {t.code} · {machine(t.code).name}
                    </small>
                  </span>
                  <Status ticket={t} />
                  <span className="priority">
                    {t.priority < 0 ? (
                      '—'
                    ) : (
                      <>
                        <i className={'p' + t.priority} />
                        {priorities[t.priority]}
                      </>
                    )}
                  </span>
                  <span className="assignee">
                    {t.tech ? (
                      <>
                        <Avatar name={t.tech} />
                        {t.tech}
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
              {!results.length && (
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
                Показано {results.length} из {visible.length}
                <span>Учебные данные</span>
              </footer>
            </section>
          </>
        )}
      </main>
      {selected && (
        <Dialog title={'Заявка №' + selected.id} close={() => setModal(null)}>
          <Details ticket={selected} role={role} tech={person} save={save} />
        </Dialog>
      )}
      {modal === 'add' && (
        <Dialog title="Новая заявка" close={() => setModal(null)}>
          <form onSubmit={add}>
            <label>
              Оборудование
              <select name="code">
                {available.map((e) => (
                  <option key={e.code} value={e.code}>
                    {e.code} · {e.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Описание неисправности
              <textarea
                placeholder="Что произошло и при каких условиях?"
                required
                maxLength={500}
                name="text"
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="primary">Создать заявку</button>
          </form>
        </Dialog>
      )}
      {modal === 'reset' && (
        <Dialog title="Сбросить демо?" close={() => setModal(null)}>
          <p>Все изменения в этой вкладке будут заменены исходными учебными данными.</p>
          <div className="buttons">
            <button className="secondary" onClick={() => setModal(null)}>
              <ArrowLeft />
              Назад
            </button>
            <button
              className="primary"
              onClick={() => {
                setRows(initial)
                setPerson('dispatcher')
                go('queue')
                setModal(null)
              }}
            >
              Сбросить
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
