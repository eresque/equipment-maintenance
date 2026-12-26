import { changeLanguage, locale } from './preferences'
import { report } from './diagnostics'
import { translate as tr } from './preferences'
import { Component, useEffect, useRef, type ReactNode } from 'react'
import { AlertCircle, Languages, X } from 'lucide-react'
export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    const trigger = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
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
          <button className="icon" aria-label={tr('Закрыть')} onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Brand() {
  return (
    <div className="brand">
      <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
        <rect width="36" height="36" rx="10" fill="#2852dc" />
        <path d="M7 10h22l-3 5H10zm8 7h6v10h-6z" fill="white" />
      </svg>
      {tr('Техпост')}
    </div>
  )
}

export function Language({ onChange }: { onChange: () => void }) {
  const target = locale === 'ru' ? 'English' : 'Русский'
  return (
    <button type="button" className="language" aria-label={target} title={target}
      onClick={() => {
        changeLanguage()
        onChange()
      }}>
      <Languages aria-hidden="true" />
      {locale === 'ru' ? 'EN' : 'RU'}
    </button>
  )
}

export function Notice({ message }: { message: string }) {
  return (
    <div role="alert" className="problem">
      <AlertCircle aria-hidden="true" />
      <div>
        <strong>{tr('Ошибка')}</strong>
        <p>{tr(message)}</p>
      </div>
    </div>
  )
}

export class Recovery extends Component<{ children: ReactNode }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch() {
    report('render')
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="gate">
        <section>
          <Brand />
          <h1>{tr('Не удалось показать страницу')}</h1>
          <Notice message="Вернитесь в систему. Несохранённые изменения могут быть потеряны." />
          <button type="button" autoFocus className="primary" onClick={() => {
            history.replaceState(null, '', '/')
            this.setState({ failed: false })
          }}>
            {tr('Повторить')}
          </button>
        </section>
      </main>
    )
  }
}
