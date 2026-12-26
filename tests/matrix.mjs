import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium, firefox, webkit } from 'playwright-core'
import axe from 'axe-core'

const base = process.env.APP_URL
const password = process.env.DEMO_PASSWORD
if (base !== 'http://127.0.0.1' || !password) throw Error('Disposable Compose project required')

async function audit(page) {
  await page.addScriptTag({ content: axe.source })
  const errors = await page.evaluate(async () => {
    await document.fonts.ready
    const result = await window.axe.run({
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    })
    return result.violations.map(v => [v.id, v.nodes.slice(0, 3).map(n => [n.target, n.failureSummary])])
  })
  assert.deepEqual(errors, [])
}

async function fits(page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Page overflow')
  for (const modal of await page.locator('dialog[open]').all()) {
    assert.ok(await modal.evaluate(el => el.scrollWidth <= el.clientWidth), 'Dialog overflow')
  }
}

async function workflow(browser, width, checkAccessibility) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, locale: 'ru-RU',
    timezoneId: 'Europe/Moscow', reducedMotion: 'reduce' })
  page.setDefaultTimeout(10000)
  const button = name => page.getByRole('button', { name, exact: true })
  const click = name => button(name).click()
  const modal = page.getByRole('dialog')
  const field = name => modal.getByLabel(name)
  const row = () => page.getByRole('button').filter({ hasText: description })
  const description = 'Н-07 <b>Осмотр</b> ' + browser.browserType().name() + ' ' + width + ' ' + Date.now()
  const unexpected = []
  page.on('pageerror', e => unexpected.push(e.message))
  async function login(user) {
    await page.getByLabel('Логин').fill(user)
    await page.getByLabel('Пароль').fill(password)
    await click('Войти')
    await page.getByText(/^Найдено /).waitFor()
    await fits(page)
  }
  async function open() {
    await row().click()
    await modal.getByText('История заявки').waitFor()
    await fits(page)
  }
  async function save(title) {
    await click(title)
    await modal.waitFor({ state: 'hidden' })
    await page.getByText(/^Найдено /).waitFor()
  }
  try {
    await page.goto(base)
    await button('Войти').waitFor()
    await fits(page)
    if (checkAccessibility) await audit(page)
    await login('operator11')
    await click('Новая заявка')
    await field('Оборудование').selectOption('7')
    await field('Описание неисправности').fill(description)
    await fits(page)
    if (checkAccessibility) await audit(page)
    await save('Создать заявку')
    await row().waitFor()
    assert.equal(await row().locator('.subject b b').count(), 0)
    await click('Выйти')
    await login('dispatcher31')
    if (checkAccessibility) await audit(page)
    await open()
    await field('Категория').selectOption('3')
    await field('Исполнитель').selectOption('21')
    if (checkAccessibility) await audit(page)
    await save('Назначить')
    await click('Выйти')
    await login('technician21')
    await open()
    await save('Начать работу')
    await open()
    await field('Результат работы или комментарий').fill('Осмотр завершён')
    await save('Передать на проверку')
    await click('Выйти')
    await login('dispatcher31')
    await open()
    await save('Принять работу')
    await row().getByText('Закрыта').waitFor()
    await open()
    await modal.getByText('Осмотр завершён').waitFor()
    assert.deepEqual(unexpected, [])
  } finally {
    await page.close()
  }
}

for (const engine of [chromium, firefox, webkit]) {
  test(engine.name() + ' · полный путь Н-07', async t => {
    const browser = await engine.launch()
    console.log(engine.name(), browser.version())
    try {
      for (const width of [320, 768, 1366]) {
        await t.test(String(width), () => workflow(browser, width, engine === chromium))
      }
    } finally {
      await browser.close()
    }
  })
}
