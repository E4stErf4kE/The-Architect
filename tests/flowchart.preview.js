// Run with playwright-cli run-code on the localhost preview or dev server.
async page => {
  const { origin, hostname } = new URL(page.url())
  if (hostname !== 'localhost') throw Error('Open the localhost app first.')
  const context = await page.context().browser().newContext({ colorScheme: 'light' })
  const tab = await context.newPage()
  tab.setDefaultTimeout(8000)
  const check = (ok, message) => { if (!ok) throw Error(message) }
  const button = (name, root = tab) => root.getByRole('button', { name, exact: true })
  const cards = tab.locator('.blueprint')
  const valid = 'flowchart TD\n A["Write"] --> B["Save"]'
  const edge = 'flowchart TD\n A["Write"] -->|Yes (ready)| B["Save"]'
  const fixed = 'flowchart TD\n A["Write"] -->|"Yes (ready)"| B["Save"]'
  const keyword = 'flowchart TD\n A["Write"] --> end["Save"]'
  const card = (name, flowchart) => ({
    name, flowchart, description: 'Local notes', angle: 'Offline', difficulty: 1, estimate: 'One day',
    techStack: [{ name: 'React', reason: 'UI' }], mvpFeatures: ['Save'], optionalFeatures: [],
    skillsShown: ['Forms'], dataModel: [{ entity: 'Note', fields: ['text'] }],
  })
  const blueprints = [card('Valid', valid), card('Automatic', edge), card('Manual', keyword)]
  const requests = []
  const errors = []
  const image = root => root.locator('.diagram > img')
  async function drawn(root) {
    return image(root).evaluate(async img => {
      await img.decode()
      return decodeURIComponent(img.src)
    })
  }

  try {
    tab.on('pageerror', error => errors.push(error.message))
    await tab.route('**/*', route => {
      const request = route.request()
      const url = request.url()
      if (url.startsWith(origin + '/')) return route.continue()
      if (url !== 'http://localhost:20128/v1/chat/completions') return route.abort()
      const { messages } = request.postDataJSON()
      const data = JSON.parse(messages[1].content.split('\n').at(-1))
      let result
      if (messages[0].content.startsWith('You are The Architect')) result = { blueprints }
      else if (messages[0].content.startsWith('You are a critical technical reviewer')) {
        result = { reply: 'Try an edge label.', verdict: 'agree', impact: 'Adds a label', proposal: card('Applied', edge) }
      } else {
        if (messages.length !== 2 || Object.keys(data).sort().join() !== 'error,flowchart' ||
          !data.error.includes('line 2')) errors.push('Unexpected repair payload')
        requests.push(data.flowchart)
        const firstFailure = requests.filter(source => source === keyword).length === 1
        result = { flowchart: data.flowchart === edge ? fixed : firstFailure ? keyword : valid }
      }
      return route.fulfill({ json: { choices: [{ message: { content: JSON.stringify(result) } }] } })
    })

    await tab.goto(origin)
    await tab.locator('#key').fill(crypto.randomUUID())
    await tab.locator('#model').fill('demo')
    await tab.locator('#passphrase').fill('temporary test phrase')
    await tab.locator('form button.primary').click()
    await tab.locator('#idea').fill('Notes')
    await tab.locator('#blueprint-count').selectOption('3')
    await tab.locator('.idea-editor form button.primary').click()
    await cards.nth(2).waitFor()
    check(requests.length === 2 && requests.includes(edge) && requests.includes(keyword), 'Wrong automatic repairs')
    check(!await tab.locator('.diagram').count(), 'Drew a closed card')

    await tab.evaluate(() => {
      window.failures = 0
      window.observer = new MutationObserver(() => {
        if (document.querySelector('.diagram-failure')) window.failures++
      })
      window.observer.observe(document.body, { childList: true, subtree: true })
      Object.defineProperty(document.fonts, 'ready', {
        configurable: true, value: new Promise(resolve => { window.releaseFonts = resolve }),
      })
    })
    const first = cards.first()
    const second = cards.nth(1)
    await button('Show more', first).click()
    await button('Show less', first).click()
    await button('Show more', first).click()
    const style = await tab.addStyleTag({ content: '@keyframes expand { from { opacity: .8 } } .blueprint:nth-of-type(2) .blueprint-body { animation: expand 30s }' })
    await button('Show more', second).click()
    await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    check(!await image(tab).count(), 'Rendered before fonts were ready')
    await tab.evaluate(() => { window.releaseFonts(); delete document.fonts.ready })
    await drawn(first)
    check(!await image(second).count(), 'Rendered during expansion')
    await style.evaluate(node => node.remove())
    check((await drawn(second)).includes('Yes (ready)'), 'Missing repaired edge')
    for (let i = 0; i < 4; i++) {
      const previous = await image(first).getAttribute('src')
      await button('Dark mode').click()
      await tab.waitForFunction(src => document.querySelector('.diagram > img')?.src !== src, previous)
      await drawn(first)
      await button('Show less', second).click()
      await button('Show more', second).click()
      await drawn(second)
    }
    check(await tab.evaluate(() => { window.observer.disconnect(); return !window.failures }), 'Transient fallback')

    const last = cards.nth(2)
    await button('Show more', last).click()
    const details = last.locator('.diagram details')
    await details.waitFor()
    check(!await details.evaluate(el => el.open), 'Details started open')
    await details.locator('summary').click()
    const error = await details.locator('pre').innerText()
    check(error.includes('keyword'), 'No Mermaid error')
    await tab.evaluate(() => { navigator.clipboard.writeText = async text => { window.copied = text } })
    await button('Copy source and error').click()
    check(await tab.evaluate(() => window.copied) === keyword + '\n\n' + error, 'Incomplete diagnostic copy')
    await button(/^Choose/, last).click()
    await button('Apply').waitFor()
    await button('History').click()
    await button('Open').click()
    await button('Show more').click()
    await button('Fix flowchart').waitFor()
    check(requests.length === 2, 'Repaired on display or review')
    await button('Fix flowchart').click()
    await drawn(first)
    await button('Apply').click()
    await tab.getByRole('heading', { name: 'Applied', exact: true }).waitFor()
    check((await drawn(first)).includes('Yes (ready)'), 'Applied flowchart did not render')
    check(requests.length === 4 && requests[2] === keyword && requests[3] === edge, 'Repeated or missing repair')
    await button('History').click()
    await button('Open').click()
    await button('Undo').click()
    await drawn(first)
    check(requests.length === 4 && !errors.length, errors.join(', ') || 'Repaired during Undo')
    return 'Generation, fonts, expansion, theme, diagnostic copy, saved repair, Apply and Undo passed.'
  } finally {
    await context.close()
  }
}
