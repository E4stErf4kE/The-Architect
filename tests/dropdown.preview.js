// Run with playwright-cli run-code --filename=tests/dropdown.preview.js on the local Vite preview.
async page => {
  const { origin, hostname } = new URL(page.url())
  if (hostname !== 'localhost') throw Error('Open the localhost preview first.')
  const context = await page.context().browser().newContext({
    viewport: { width: 320, height: 680 }, colorScheme: 'dark', reducedMotion: 'reduce',
  })
  const tab = await context.newPage()
  tab.setDefaultTimeout(5000)
  const check = (ok, message) => { if (!ok) throw Error(message) }
  const data = Array.from({ length: 71 }, (_, i) => ({ id: 'sample/model-' + i }))
  const model = tab.getByRole('combobox', { name: 'Model' })
  const list = tab.getByRole('listbox')
  const toggle = tab.getByRole('button', { name: /model list/i })
  try {
    await tab.route('**/*', route => {
      const url = route.request().url()
      if (url === origin + '/' || url.startsWith(origin + '/assets/')) return route.continue()
      if (url === 'http://localhost:20128/v1/models') return route.fulfill({ json: { data } })
      return route.abort()
    })
    await tab.goto(origin)
    await toggle.click()
    await list.getByText(/API key/).waitFor()
    await toggle.click()
    check(!await list.count(), 'Toggle did not dismiss menu')
    await tab.locator('#key').fill(crypto.randomUUID())
    await tab.getByRole('button', { name: 'Load models' }).click()
    await list.getByText(data[0].id, { exact: true }).click()
    await toggle.click()
    await model.press('ArrowDown')
    check(await list.getByRole('option', { selected: true }).innerText() === data[0].id, 'Arrow changed selection')
    await model.press('Enter')
    check(await model.inputValue() === data[1].id, 'Enter did not apply active option')
    await model.fill('custom/id')
    await list.getByText(/No matches/).waitFor()
    await model.press('Escape')
    check(!await list.count() && await model.inputValue() === 'custom/id', 'Lost custom model ID')
    await model.fill('MODEL-70')
    await list.getByRole('option').click()
    await toggle.click()
    await list.getByRole('option', { selected: true }).waitFor()
    check(await list.evaluate(el => el.scrollTop > 0 && el.scrollWidth === el.clientWidth), 'Late selection not in view')
    await model.press('Tab')
    check(await tab.locator('#passphrase').evaluate(el => el.matches(':focus')), 'Tab lost focus')
    await tab.locator('#passphrase').fill('temporary test phrase')
    await tab.locator('form button.primary').click()

    const count = tab.getByRole('combobox', { name: 'Blueprints' })
    const width = (await count.boundingBox()).width
    if (await tab.evaluate(() => CSS.supports('appearance: base-select') && CSS.supports('selector(::picker(select))'))) {
      await count.click()
      await tab.keyboard.press('End')
      await tab.keyboard.press('Enter')
      check(await count.inputValue() === '5', 'Keyboard count selection failed')
      check((await count.boundingBox()).width === width, 'Selector resized after choosing a number')
      await count.click()
      check(await count.evaluate(el => el.options[0].offsetHeight === el.options[1].offsetHeight), 'Auto label wrapped')
      await tab.keyboard.press('Escape')
      check(await count.inputValue() === '5', 'Escape changed count')
    }
    check(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Mobile overflow')
    return 'Dropdown checks passed.'
  } finally {
    await context.close()
  }
}
