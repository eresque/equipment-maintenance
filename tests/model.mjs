import test from 'node:test'
import assert from 'node:assert/strict'
import { allowed, queryString, RetryKey, localTime } from '../src/model.ts'

test('Действия роли зависят от состояния', () => {
  assert.deepEqual(allowed('technician', 'new'), [])
  assert.deepEqual(allowed('dispatcher', 'review'), ['accept', 'return'])
  assert.deepEqual(allowed('operator', 'new'), ['edit', 'cancel'])
  assert.deepEqual(allowed('technician', 'working'), ['submit', 'comments'])
  assert.deepEqual(allowed('operator', 'closed'), [])
})

test('Поиск и просрочка передаются разными параметрами', () => {
  const params = new URLSearchParams(queryString(' Н-07 ', 'late', 'high', '21', '7', 2))
  assert.deepEqual(Object.fromEntries(params), {
    page: '2',
    q: 'Н-07',
    overdue: 'true',
    priority: 'high',
    technician_id: '21',
    equipment_id: '7',
  })
  assert.equal(queryString('', 'all', '', '', '', 1), 'page=1')
})

test('Повтор исходных данных сохраняет ключ', () => {
  const keys = new RetryKey()
  const first = keys.forBody({ description: 'Осмотр' })
  assert.equal(keys.forBody({ description: 'Осмотр' }), first)
  assert.notEqual(keys.forBody({ description: 'Ремонт' }), first)
})

test('Срок сохраняет локальную дату при смене месяца', () => {
  assert.equal(localTime(new Date(2027, 10, 2, 10, 0)), '2027-11-02T10:00')
})
