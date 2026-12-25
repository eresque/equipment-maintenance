import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

let browser, base
const server = createServer(async (req, res) => {
  const path = req.url === '/' ? 'index.html' : req.url.slice(1)
  const mime = { js: 'text/javascript', html: 'text/html', css: 'text/css', woff2: 'font/woff2' }
  if (!/^[\w.-]+$/.test(path) || !mime[path.split('.').pop()]) {
    res.writeHead(404).end()
    return
  }
  try {
    const data = await readFile('dist/' + path)
    res.writeHead(200, { 'Content-Type': mime[path.split('.').pop()] }).end(data)
  } catch {
    res.writeHead(404).end()
  }
})
before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = 'http://127.0.0.1:' + server.address().port
  browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true })
})
after(async () => {
  await browser?.close()
  server.close()
})

async function demo(t, width = 1366) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, locale: 'ru-RU' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  t.after(async () => {
    await page.close()
    assert.deepEqual(errors, [])
  })
  page.setDefaultTimeout(4500)
  await page.goto(base)
  await page.getByText('Очередь заявок').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const change = (value) => page.getByLabel('Демо-роль').selectOption(value)
  const row = (number) => page.getByRole('button', { name: new RegExp('№' + number + '\\b') })
  const open = async (number) => {
    await row(number).click()
    await page.getByRole('dialog').waitFor()
  }
  const dialog = page.getByRole('dialog')
  if (process.env.CAPTURE) await page.screenshot({ path: '/out/queue-' + width + '.png' })
  return { page, click, change, row, open, dialog }
}

test('Диспетчер назначает Н-07, техник сдаёт, диспетчер возвращает и принимает', async (t) => {
  const { page, click, change, row, open, dialog } = await demo(t)
  await open(107)
  await dialog.getByLabel('Категория').selectOption('Механика')
  await dialog.getByLabel('Приоритет').selectOption('Высокий')
  await dialog.getByLabel('Исполнитель').selectOption('Илья Соколов')
  if (process.env.CAPTURE) await page.screenshot({ path: '/out/assign.png' })
  await click('Назначить')
  assert.match(await row(107).innerText(), /Назначена/)
  await change('Анна Орлова')
  assert.equal(await row(107).count(), 0)
  await change('Илья Соколов')
  await open(107)
  await click('Начать работу')
  await open(107)
  await dialog.getByLabel('Результат работы').fill('   ')
  await click('Передать на проверку')
  await dialog.getByRole('alert').waitFor()
  await dialog.getByLabel('Результат работы').fill('Проверено крепление')
  await click('Передать на проверку')
  await change('dispatcher')
  await open(107)
  await click('Вернуть в работу')
  await dialog.getByRole('alert').waitFor()
  await dialog.getByLabel(/Причина возврата/).fill('Добавьте измерение')
  await click('Вернуть в работу')
  await change('Илья Соколов')
  await open(107)
  await dialog.getByLabel('Результат работы').fill('Вибрация измерена')
  await click('Передать на проверку')
  await change('dispatcher')
  await open(107)
  await click('Принять работу')
  await open(107)
  for (const s of ['Закрыта', 'Проверено крепление', 'Добавьте измерение', 'Вибрация измерена']) {
    assert.ok((await dialog.innerText()).includes(s))
  }
})

test('Оператор создаёт и отменяет собственную заявку с мобильного экрана', async (t) => {
  const { page, click, change, open, dialog, row } = await demo(t, 390)
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
  assert.ok(await fits())
  await change('operator')
  assert.equal(await row(107).count(), 1)
  assert.equal(await row(105).count(), 0)
  await click('Новая заявка')
  await dialog.getByLabel('Оборудование').selectOption('Н-08')
  await dialog.getByLabel('Описание неисправности').fill('Стук в корпусе')
  await click('Создать заявку')
  assert.match(await row(108).innerText(), /Стук в корпусе/)
  await open(108)
  assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await dialog.getByLabel('Причина отмены').fill('Повторное обращение')
  await click('Отменить заявку')
  assert.match(await row(108).innerText(), /Отменена/)
  assert.ok(await fits())
})

test('Назначение на ноябрь сохраняет месяц и год, сброс возвращает исходное состояние', async (t) => {
  const { click, open, dialog, row } = await demo(t)
  await open(107)
  await dialog.getByLabel('Категория').selectOption('Механика')
  await dialog.getByLabel('Приоритет').selectOption('Средний')
  await dialog.getByLabel('Исполнитель').selectOption('Анна Орлова')
  await dialog.getByLabel('Срок завершения').fill('2026-11-02T10:00')
  await click('Назначить')
  assert.match(await row(107).innerText(), /02\.11\.2026, 10:00/)
  await click('Сбросить демо')
  await click('Сбросить')
  assert.match(await row(107).innerText(), /Новая/)
})

test('Поиск, просроченные заявки, пустой результат и сброс фильтров', async (t) => {
  const { page, click, row } = await demo(t, 768)
  await page.getByLabel('Статус').selectOption('late')
  assert.equal(await row(106).count(), 1)
  assert.equal(await row(101).count(), 0)
  await page.getByLabel('Поиск заявок').fill('Н-08')
  await click('Сбросить фильтры')
  assert.equal(await row(107).count(), 1)
  await click('Оборудование')
  await page.getByRole('button', { name: /Резервный насос/ }).click()
  await page.getByText('Заявки не найдены').waitFor()
})
