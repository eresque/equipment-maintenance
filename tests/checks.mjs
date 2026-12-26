import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync, readFileSync, readdirSync} from 'node:fs'
import {dirname, resolve} from 'node:path'

const read = path => readFileSync(path, 'utf8')
const fixture = JSON.parse(read('tests/fixtures/maintenance.json'))
const byId = (rows, id) => rows.find(row => row.id === id)

test('Учебные данные: уникальные номера и корректные связи', () => {
  for (const rows of Object.values(fixture).filter(Array.isArray)) {
    assert.equal(rows.length, new Set(rows.map(r => r.id)).size)
  }
  for (const record of [...fixture.equipment, ...fixture.accounts]) {
    assert.ok(byId(fixture.sites, record.site_id))
  }
  for (const request of fixture.requests) {
    const author = byId(fixture.accounts, request.author_id)
    assert.equal(author.role, 'operator')
    assert.equal(author.site_id, byId(fixture.equipment, request.equipment_id).site_id)
    const events = fixture.request_events.filter(e => e.request_id === request.id)
    assert.equal(events.at(-1).next_status, request.status)
  }
  for (const event of fixture.request_events) {
    assert.ok(byId(fixture.accounts, event.actor_id))
    assert.ok(byId(fixture.requests, event.request_id))
  }
})

test('Пример назначения соответствует заявке 107 и активному технику', () => {
  const example = JSON.parse(read('docs/design.md').split('\x60\x60\x60json')[1].split('\x60\x60\x60')[0])
  const request = byId(fixture.requests, 107)
  assert.equal(request.status, 'new')
  assert.equal(request.version, example.version)
  assert.equal(byId(fixture.equipment, request.equipment_id).inventory_no, 'Н-07')
  const tech = byId(fixture.accounts, example.technician_id)
  assert.equal(tech.role, 'technician')
  assert.equal(tech.active, true)
  assert.ok(byId(fixture.categories, example.category_id))
  assert.ok(Date.parse(example.due_at) > Date.parse(fixture.reference_time))
})

test('У каждого требования есть сценарий и запись в протоколе', () => {
  const req = new Set(read('docs/requirements.md').match(/(?:FR|NF)-\d+/g))
  const cases = read('docs/acceptance.md').split('\n').filter(l => l.startsWith('| TC-'))
  const ids = cases.map(line => line.split('|')[1].trim())
  assert.equal(ids.length, new Set(ids).size)
  assert.ok(ids.length >= 13 && req.size >= 15)
  const covered = new Set(cases.flatMap(l => l.split('|')[2].match(/(?:FR|NF)-\d+/g)))
  assert.deepEqual(covered, req)
  const protocol = read('tests/protocol.csv').trim().split('\n').slice(1)
  assert.deepEqual(protocol.map(l => l.split(',')[0]), ids)
})

test('Внутренние ссылки документации открывают файлы и разделы', () => {
  const docs = readdirSync('docs').filter(f => f.endsWith('.md')).map(f => 'docs/' + f)
  for (const file of ['README.md', 'CONTRIBUTING.md', ...docs]) {
    for (const [,url] of read(file).matchAll(/\]\(([^)]+)\)/g)) {
      if (/^https?:/.test(url)) continue
      const [path, anchor] = url.split('#')
      const target = path ? resolve(dirname(file), path) : file
      assert.ok(existsSync(target), file + ': ' + url)
      if (anchor) assert.ok(read(target).toLowerCase().replaceAll(' ', '-').includes(anchor), url)
    }
  }
})

test('План: даты идут по порядку, продолжительность равна 44 рабочим дням', () => {
  let total = 0, last = 0
  const toDate = s => Date.UTC(2026, +s.slice(3) - 1, +s.slice(0, 2))
  for (const [,a,b,n] of read('docs/calendar.md').matchAll(/(\d\d\.\d\d)–(\d\d\.\d\d) \| (\d+) \|/g)) {
    assert.ok(toDate(a) > last)
    last = toDate(b)
    let days = 0
    for (let t = toDate(a); t <= last; t += 86400000) {
      if (![0,6].includes(new Date(t).getUTCDay()) && t !== toDate('04.11')) days++
    }
    assert.equal(days, +n, a)
    total += days
  }
  assert.equal(total, 44)
})

test('Аудит охватывает все критерии курсовой и четыре блока практик', () => {
  const audit = read('docs/defense-audit.md')
  const rows = [...audit.matchAll(/^\| (\d+) \| ([^|]+) \| ([^|]+) \| (.+) \|$/gm)]
  assert.deepEqual(rows.map(row => +row[1]), Array.from({length: 30}, (_, i) => i + 1))
  for (const [, id, , status, evidence] of rows) {
    assert.ok(['Есть', 'Частично', 'Открыто', 'Дополнительно'].includes(status), id)
    if (status === 'Есть') assert.match(evidence, /\]\(|`git /, id)
  }
  const counts = ['Есть', 'Частично', 'Открыто', 'Дополнительно'].map(
    status => rows.filter(row => row[3] === status).length,
  )
  const summary = audit.match(/По (\d+) критериям.*?, (\d+) закрыты частично, (\d+) остаются открытыми и (\d+) относится/)
  assert.ok(summary, 'Итог по статусам')
  assert.deepEqual(counts, summary.slice(1).map(Number))
  const blocks = [...audit.matchAll(/^\| (\d+–\d+) \|/gm)]
  assert.deepEqual(blocks.map(row => row[1]), ['1–2', '3–5', '6–8', '9–16'])
})

test('Числа из протокола защиты воспроизводятся без прогрева и отдельных залпов', () => {
  const audit = read('docs/defense-audit.md')
  function windows(file) {
    const data = JSON.parse(read('bench/results/' + file + '.json'))
    return Object.keys(data).filter(key => /^run\d+$/.test(key)).map(key => data[key].routes)
  }
  const before = windows('before')
  const after = windows('after')
  const control = ['before-1', 'after-1', 'after-2', 'before-2'].flatMap(id => windows('control-' + id))
  assert.deepEqual([before.length, after.length, control.length], [3, 3, 4])
  const number = n => n.toLocaleString('ru-RU').replaceAll('\u00a0', ' ')
  for (const series of [before, after, control]) {
    const routes = series.flatMap(run => Object.values(run))
    assert.ok(routes.every(route => route.errors === 0 && route.n > 0))
    const count = routes.reduce((sum, route) => sum + route.n, 0)
    assert.ok(audit.includes(number(count)), 'Число запросов ' + count)
  }
  const median = series => series.map(run => run.queue.p95).sort((a, b) => a - b)[1]
  assert.ok(audit.includes('с ' + number(median(before)) + ' до ' + number(median(after)) + ' мс'))
  const bytes = series => [...new Set(series.map(run => run.queue.bytes))]
  const previous = bytes([...before, control[0], control[3]])
  const current = bytes([...after, control[1], control[2]])
  assert.equal(previous.length, 1)
  assert.equal(current.length, 1)
  assert.ok(audit.includes('с ' + number(previous[0]) + ' до ' + number(current[0]) + ' байт'))
})

test('Протокол 9.2 совпадает с четырьмя измерительными окнами', () => {
  const data = JSON.parse(read('bench/results/ramp.json'))
  const report = read('docs/technical-review.md')
  let total = 0
  for (const clients of [1, 5, 10, 20]) {
    const { seconds, routes } = data['clients' + clients]
    const results = ['queue', 'summary', 'deep', 'history'].map(name => routes[name])
    assert.ok(seconds >= 20 && data['warm' + clients].seconds >= 5)
    assert.ok(results.every(route => route.n > 0 && route.errors === 0 && route.p95 < 500))
    const count = results.reduce((sum, route) => sum + route.n, 0)
    total += count
    const row = [clients, count, (count / seconds).toFixed(2), ...results.map(route => route.p95), 0]
    assert.ok(report.includes('| ' + row.join(' | ') + ' |'))
  }
  assert.ok(report.includes(total.toLocaleString('ru-RU').replaceAll('\u00a0', ' ') + ' запроса'))
})
