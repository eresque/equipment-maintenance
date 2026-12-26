import { report } from './diagnostics'
export class Failure extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly field?: string,
  ) {
    super(message)
  }
}
export async function api<T>(path: string, method = 'GET', body?: unknown, key?: string): Promise<T> {
  const headers: Record<string, string> = { 'X-Requested-With': 'Techpost' }
  if (body) headers['Content-Type'] = 'application/json'
  if (key) headers['Idempotency-Key'] = key
  try {
    const response = await fetch('/api/v1' + path, {
      method,
      headers,
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    })
    if (response.status === 204) return undefined as T
    if (response.status === 401 && path !== '/session') window.dispatchEvent(new Event('session-expired'))
    if (response.status === 429) throw new Failure('Слишком много попыток. Попробуйте позже', 429)
    if (response.status >= 500) report('server')
    if (response.status >= 500)
      throw new Failure('Сервис временно недоступен. Повторите попытку', response.status)
    const data = await response.json()
    if (!response.ok) throw new Failure(data.message, response.status, data.field)
    return data
  } catch (err) {
    if (err instanceof Failure) throw err
    report('network')
    throw new Failure('Нет связи с сервером. Повторите попытку', 0)
  }
}
