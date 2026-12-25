// Use only the isolated Compose project after the browser workflow.
import assert from 'node:assert/strict'

const stage = process.argv[2]
assert.ok(['down', 'up'].includes(stage))
assert.equal(process.env.APP_URL, 'http://web')
const base = 'http://web/api/v1'
const headers = { 'X-Requested-With': 'Techpost', 'Content-Type': 'application/json' }
const login = await fetch(base + '/session', {
  method: 'POST',
  headers,
  body: JSON.stringify({ login: 'operator11', password: process.env.DEMO_PASSWORD }),
})
assert.equal(login.status, 200)
headers.Cookie = login.headers.get('set-cookie').split(';')[0]

async function summary(state) {
  const res = await fetch(base + '/summary', { headers })
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('x-summary-cache'), state)
  return res.json()
}
if (stage === 'down') {
  const first = await summary('BYPASS')
  const result = await fetch(base + '/requests', {
    method: 'POST',
    headers: { ...headers, 'Idempotency-Key': 'outage-check' },
    body: JSON.stringify({ equipment_id: 8, description: 'Проверка работы при отключённом кэше' }),
  })
  assert.equal(result.status, 201)
  const next = await summary('BYPASS')
  assert.equal(next.total, first.total + 1)
  assert.equal(next.new, first.new + 1)
  console.log('Redis остановлен. Сводка и новая заявка доступны через PostgreSQL.')
} else {
  const fresh = await summary('MISS')
  const hit = await summary('HIT')
  assert.deepEqual(fresh, hit)
  const queue = await fetch(base + '/requests?status=new', { headers })
  assert.equal(queue.status, 200)
  const data = await queue.json()
  assert.equal(data.total, hit.new)
  assert.ok(data.items.some((r) => r.description === 'Проверка работы при отключённом кэше'))
  console.log('Redis запущен. Промах и попадание согласованы с очередью.')
}
