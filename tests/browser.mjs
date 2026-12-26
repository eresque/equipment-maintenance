import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

let browser
const base = process.env.APP_URL
const password = process.env.DEMO_PASSWORD
if (base !== 'http://web' || !password) throw Error('Use a dedicated compose.test.yaml project')
before(async () => {
  browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true })
  console.log('Chromium', browser.version())
})
after(async () => {
  await browser?.close()
})

async function login(t, user, width = 1366) {
  const page = await browser.newPage({
    viewport: { width, height: 900 },
    locale: 'ru-RU',
    timezoneId: 'Europe/Moscow',
  })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  t.after(async () => {
    await page.close()
    assert.deepEqual(errors, [])
  })
  page.setDefaultTimeout(7500)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const row = (id) => page.getByRole('button', { name: new RegExp('№' + id + '\\b') })
  const dialog = page.getByRole('dialog')
  const open = async (id) => {
    await row(id).click()
    await dialog.getByText('История заявки').waitFor()
  }
  const save = async (name) => {
    const refreshed = page.waitForResponse(r => r.url().includes('/api/v1/requests?') && r.ok())
    await click(name)
    await dialog.waitFor({ state: 'hidden' })
    await refreshed
    await page.getByText(/^Найдено /).waitFor()
  }
  await page.goto(base)
  if (process.env.CAPTURE && user === 'dispatcher31' && width === 1366) {
    await page.getByLabel('Логин').waitFor()
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: '/out/login.png' })
  }
  await page.getByLabel('Логин').fill(user)
  await page.getByLabel('Пароль').fill(password)
  await page.getByLabel('Пароль').press('Enter')
  await button('Выйти').waitFor()
  await page.evaluate(() => document.fonts.ready)
  if (!user.startsWith('admin')) await page.getByText(/^Найдено /).waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  if (process.env.CAPTURE) await page.screenshot({ path: '/out/' + user + '-' + width + '.png' })
  return { page, button, click, row, dialog, open, save }
}
const prepare = async (dialog, id = '21') => {
  await dialog.getByLabel('Категория').selectOption('3')
  await dialog.getByLabel('Приоритет').selectOption('high')
  await dialog.getByLabel('Исполнитель').selectOption(id)
  await dialog.getByLabel('Срок завершения').fill('2037-11-02T10:00')
}

if (process.env.AFTER_RESTART) {
  test('После перезапуска БД и API сохранены приёмка и оба результата', async (t) => {
    const d = await login(t, 'dispatcher31')
    await d.open(107)
    const text = await d.dialog.innerText()
    for (const s of ['Закрыта', 'Первый результат', 'Повторный замер', 'Второй результат', 'Приёмка'])
      assert.ok(text.includes(s))
  })
} else {
  test('Статика версионируется и повторно используется, профиль не кэшируется', async (t) => {
    const page = await browser.newPage()
    t.after(() => page.close())
    const first = await page.goto(base)
    assert.equal(first.headers()['cache-control'], 'no-cache')
    await page.getByLabel('Логин').waitFor()
    await page.evaluate(() => document.fonts.ready)
    const assets = await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .map((e) => e.name)
        .filter((url) => url.includes('/assets/')),
    )
    for (const ext of ['.js', '.css', '.woff2']) {
      const file = assets.find((url) => url.endsWith(ext))
      assert.match(file, /\/assets\/.+-[A-Z0-9]{8}\./)
      const response = await page.request.get(file)
      assert.equal(response.status(), 200)
      assert.match(response.headers()['cache-control'], /public, max-age=31536000, immutable/)
    }
    const session = await page.request.get(base + '/api/v1/session')
    assert.equal(session.status(), 401)
    assert.equal(session.headers()['cache-control'], 'no-store')
    assert.equal((await page.request.get(base + '/assets/absent.js')).status(), 404)
    await page.goto(base + '/?second')
    await page.getByLabel('Логин').waitFor()
    const transfers = await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .filter((e) => e.name.includes('/assets/') && /\.(js|css)$/.test(e.name))
        .map((e) => e.transferSize),
    )
    assert.deepEqual(transfers, [0, 0])
  })

  test('Н-07 · два диспетчера, контроль прав, возврат, повторная сдача и приёмка', async (t) => {
    const d = await login(t, 'dispatcher31')
    const other = await login(t, 'dispatcher32', 768)
    await d.open(107)
    await other.open(107)
    await prepare(d.dialog)
    if (process.env.CAPTURE) await d.page.screenshot({ path: '/out/assign.png' })
    await prepare(other.dialog, '22')
    await d.save('Назначить')
    assert.match(await d.row(107).innerText(), /02\.11\.2037, 10:00/)
    await other.click('Назначить')
    await other.click('Обновить карточку')
    await other.dialog.getByText('Илья Соколов', { exact: true }).waitFor()
    const hidden = await login(t, 'technician22', 390)
    assert.equal(await hidden.row(107).count(), 0)
    await hidden.page.goto(base + '/#107')
    await hidden.page.reload()
    await hidden.dialog.getByText('Заявка не найдена').waitFor()
    const tech = await login(t, 'technician21', 390)
    await tech.open(107)
    await tech.save('Начать работу')
    await tech.open(107)
    const note = tech.dialog.getByLabel('Результат работы или комментарий')
    await note.fill('Осмотр насоса')
    await tech.save('Добавить комментарий')
    await tech.open(107)
    await note.fill('  ')
    await tech.click('Передать на проверку')
    await tech.dialog.getByText('Опишите выполненную работу').waitFor()
    await note.fill('Первый результат')
    await tech.save('Передать на проверку')
    await d.open(107)
    await d.dialog.getByLabel(/Причина возврата/).fill('Повторный замер')
    await d.save('Вернуть в работу')
    await tech.open(107)
    await note.fill('Второй результат')
    await tech.save('Передать на проверку')
    await d.open(107)
    await d.save('Принять работу')
    assert.match(await d.row(107).innerText(), /Закрыта/)
    await d.click('Выйти')
    await d.button('Войти').waitFor()
    await d.page.reload()
    await d.button('Войти').waitFor()
  })

  test('Оператор · потеря ответа после фиксации, повтор, правка и отмена с телефона', async (t) => {
    const o = await login(t, 'operator11', 390)
    await o.button('Новая заявка').focus()
    await o.page.keyboard.press('Enter')
    await o.dialog.getByLabel('Оборудование').selectOption('8')
    const input = o.dialog.getByLabel('Описание неисправности')
    await input.fill('Шум подшипника')
    let stored
    await o.page.route(
      '**/api/v1/requests',
      async (route) => {
        const recorded = await route.fetch()
        stored = (await recorded.json()).id
        await route.abort()
      },
      { times: 1 },
    )
    await o.click('Создать заявку')
    await o.dialog.getByText(/Нет связи/).waitFor()
    assert.equal(await input.inputValue(), 'Шум подшипника')
    assert.ok(stored > 107)
    await o.save('Создать заявку')
    await o.row(stored).waitFor()
    assert.equal(await o.row(stored).count(), 1)
    assert.equal(await o.page.locator('.grid.item').count(), 2)
    await o.open(stored)
    await input.fill('Уточнение по насосу')
    await o.save('Сохранить описание')
    await o.open(stored)
    await o.dialog.getByLabel('Причина отмены').fill('Повтор')
    await o.save('Отменить заявку')
    await o.row(stored).getByText('Отменена').waitFor()
    assert.match(await o.row(stored).innerText(), /Отменена/)
  })

  test('Планшет · поиск, пустой результат и фильтры', async (t) => {
    const d = await login(t, 'dispatcher31', 768)
    const search = d.page.getByLabel('Поиск заявок')
    await search.fill('Н-07')
    await d.page.getByText('Найдено 1').waitFor()
    assert.equal(await d.row(107).count(), 1)
    await d.page.getByLabel('Статус').selectOption('late')
    await d.page.getByText('Заявки не найдены').waitFor()
    await d.click('Сбросить фильтры')
    await d.page.getByLabel('Исполнитель').selectOption('21')
    await d.row(107).waitFor()
  })

  test('Узкий экран · сортировка, сбой очереди и повтор без потери фильтра', async (t) => {
    const d = await login(t, 'dispatcher31', 360)
    const search = d.page.getByLabel('Поиск заявок')
    assert.equal(await search.getAttribute('maxlength'), '100')
    await search.fill('Н-07')
    await d.page.getByText('Найдено 1').waitFor()
    await d.page.route('**/requests?*sort=due_at*', (route) => route.fulfill({ status: 503 }), { times: 1 })
    await d.page.getByLabel('Сортировка').selectOption('due_at')
    await d.page.getByText('Очередь недоступна').waitFor()
    assert.equal(await d.page.getByText(/^Найдено /).count(), 0)
    await d.click('Обновить')
    await d.page.getByText('Найдено 1').waitFor()
    assert.equal(await search.inputValue(), 'Н-07')
    assert.equal(await d.page.getByLabel('Сортировка').inputValue(), 'due_at')
    await d.open(107)
    assert.equal(await d.dialog.evaluate((el) => el.scrollWidth <= el.clientWidth), true)
    await d.page.keyboard.press('Escape')
    await d.dialog.waitFor({ state: 'hidden' })
  })

  test('Реестр · архивирование сохраняет историю, оборудование исчезает у оператора', async (t) => {
    const d = await login(t, 'dispatcher31')
    await d.click('Оборудование')
    const pump = d.page.locator('.entry').filter({ hasText: 'Н-07' })
    await pump.getByText('Изменить').click()
    await d.dialog.getByRole('checkbox').uncheck()
    await d.click('Сохранить')
    await pump.getByText('Архив').waitFor()
    await pump.getByText('Заявки').click()
    await d.open(107)
    assert.match(await d.dialog.innerText(), /Приёмка/)
    const o = await login(t, 'operator11', 390)
    await o.click('Оборудование')
    await o.page.getByText(/Н-08/).waitFor()
    assert.equal(await o.page.getByText(/Н-07/).count(), 0)
  })

  test('Администратор · добавление, правка и подтверждение удаления категории', async (t) => {
    const a = await login(t, 'admin41')
    await a.click('Категории')
    await a.click('Добавить')
    await a.dialog.getByLabel('Название').fill('Проверки')
    await a.click('Сохранить')
    const card = (name) => a.page.locator('.entry').filter({ hasText: name }).getByRole('button')
    await card('Проверки').click()
    await a.dialog.getByLabel('Название').fill('Проверки ТО')
    await a.click('Сохранить')
    await card('Проверки ТО').click()
    await a.click('Удалить')
    await a.click('Подтвердить удаление')
    await a.dialog.waitFor({ state: 'hidden' })
    await card('Механика').click()
    await a.click('Удалить')
    await a.click('Подтвердить удаление')
    await a.dialog.getByRole('alert').waitFor()
    await a.click('Закрыть')
    await a.click('Аудит')
    await a.page
      .getByText(/Категория №.*Удаление/)
      .first()
      .waitFor()
  })

  test('Порядок Tab на экране входа, в очереди и в форме оператора', async t => {
    const page = await browser.newPage({ viewport: { width: 320, height: 900 } })
    t.after(() => page.close())
    page.setDefaultTimeout(10000)
    async function tabOrder(scope) {
      const controls = await scope.locator('button:enabled:visible, input:enabled:visible, select:enabled:visible, textarea:enabled:visible').all()
      assert.ok(controls.length >= 4)
      await controls[0].focus()
      for (const control of controls.slice(1)) {
        await page.keyboard.press('Tab')
        assert.ok(await control.evaluate(el => el === document.activeElement), await control.evaluate(el => el.outerHTML.slice(0, 100)))
      }
    }
    await page.goto(base)
    await page.getByLabel('Логин').waitFor()
    await tabOrder(page)
    await page.getByLabel('Логин').fill('operator11')
    await page.getByLabel('Пароль').fill(password)
    await page.keyboard.press('Enter')
    await page.getByText(/^Найдено /).waitFor()
    await tabOrder(page)
    const create = page.getByRole('button', { name: 'Новая заявка' })
    await create.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Создать заявку' }).waitFor()
    await tabOrder(page.getByRole('dialog'))
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    assert.ok(await create.evaluate(el => el === document.activeElement))
  })

  test('Язык, персональные настройки, клавиатура и возврат из карточки', async t => {
    const d = await login(t, 'dispatcher31', 360)
    const page = d.page
    const focused = locator => locator.evaluate(el => el === document.activeElement)
    await d.click('English')
    await page.getByText('Request queue').waitFor()
    await page.getByLabel('Sort', { exact: true }).selectOption('priority')
    await page.getByLabel('Search requests').fill('частный поиск')
    await page.reload()
    await page.getByText('Request queue').waitFor()
    assert.equal(await page.getByLabel('Sort', { exact: true }).inputValue(), 'priority')
    assert.equal(await page.getByLabel('Search requests').inputValue(), '')
    assert.deepEqual(await page.evaluate(() => Object.values(localStorage).sort()), ['all//priority', 'en'])
    await d.click('Русский')
    const search = page.getByLabel('Поиск заявок')
    await search.focus()
    for (const label of ['Исполнитель', 'Статус', 'Приоритет', 'Сортировка']) {
      await page.keyboard.press('Tab')
      assert.ok(await focused(page.getByLabel(label, { exact: true })), label)
    }
    await d.row(107).focus()
    await page.keyboard.press('Enter')
    await d.dialog.getByText('История заявки').waitFor()
    assert.ok(await focused(d.button('Закрыть')))
    await page.goBack()
    await d.dialog.waitFor({ state: 'hidden' })
    assert.ok(await focused(d.row(107)))
    await page.goForward()
    await d.dialog.waitFor()
    await page.keyboard.press('Escape')
    await d.dialog.waitFor({ state: 'hidden' })
    await d.click('Выйти')
    await page.getByLabel('Логин').fill('operator11')
    await page.getByLabel('Пароль').fill(password)
    await d.click('Войти')
    await d.button('Выйти').waitFor()
    assert.equal(await page.getByLabel('Сортировка').inputValue(), 'id')
  })

  test('Восстановление экрана без передачи описания ошибки и данных заявки', async t => {
    const page = await browser.newPage()
    t.after(() => page.close())
    page.setDefaultTimeout(10000)
    await page.goto(base)
    await page.getByLabel('Логин').fill('dispatcher31')
    await page.getByLabel('Пароль').fill(password)
    await page.getByRole('button', { name: 'Войти' }).click()
    await page.getByText(/^Найдено /).waitFor()
    const event = page.waitForRequest(r => r.url().endsWith('/client-errors') && r.postDataJSON().kind === 'render')
    await page.route('**/requests?*', route => route.fulfill({ json: { items: [null], total: 1 } }), { times: 1 })
    await page.getByRole('button', { name: 'Обновить', exact: true }).click()
    await page.getByText('Не удалось показать страницу').waitFor()
    assert.deepEqual((await event).postDataJSON(), { kind: 'render' })
    await page.getByRole('button', { name: 'Повторить' }).click()
    await page.getByText(/^Найдено /).waitFor()
  })
}
