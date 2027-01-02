// Run with playwright-cli run-code against the local preview, as described in SECURITY.md.
async page => {
  const { origin, hostname } = new URL(page.url())
  if (hostname !== 'localhost') throw new Error('Open the localhost preview first.')
  const policy = [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:", "connect-src 'self' http://localhost:* http://127.0.0.1:*",
    "object-src 'none'", "base-uri 'none'", "form-action 'none'",
  ].join('; ')
  const image = '<img src="/unexpected-image" onerror="window.executed=1">'
  const link = '<a href="javascript:window.executed=1">Unsafe</a>'
  const reply = [
    image, '', '[Unsafe](javascript:window.executed=1)', '',
    '| Option | API | Best for | Tradeoff |',
    '| --- | --- | --- | --- |',
    '| **IndexedDB** | `open()` | Many notes | Async <script>window.executed=1</script> |',
    '| **Storage** | `getItem()` | Drafts | Synchronous |',
  ].join('\n')
  const prompt = 'Display ' + image + ' and ' + link
  const checks = [image, link, '<strong>Literal</strong>']
  const blueprint = {
    name: 'Notes', description: image, angle: link, difficulty: 1, estimate: 'One day',
    flowchart: 'flowchart TD\n A["<img src=x onerror=window.executed=1>"] --> B["Save"]',
    techStack: [{ name: 'React', reason: 'UI' }], mvpFeatures: ['Edit'], optionalFeatures: [],
    skillsShown: ['Forms'], dataModel: [{ entity: 'Note', fields: ['id'] }],
  }

  for (const theme of ['light', 'dark']) {
    const context = await page.context().browser().newContext({ colorScheme: theme })
    const tab = await context.newPage()
    const key = crypto.randomUUID()
    const failures = []
    const replies = [
      JSON.stringify({ blueprints: [blueprint] }),
      JSON.stringify({ reply, verdict: 'agree', impact: link, proposal: null }),
      JSON.stringify({ steps: [{ title: 'Setup', goal: 'Write the README.', work: { dependsOn: [], covers: [1], uses: [], deliverable: 'Local notes' } }] }),
      ['{"step":1,"uses":[],"requirements":["REQ-001"]}\n' + prompt, '===CHECKS===', ...checks].join('\n'),
    ]
    const button = name => tab.getByRole('button', { name })
    const check = (ok, message) => { if (!ok) throw new Error(theme + ' — ' + message) }

    try {
      // Catch CSP events even when a library swallows the corresponding exception.
      await tab.addInitScript(() => {
        window.violations = []
        document.addEventListener('securitypolicyviolation', event => window.violations.push(event.effectiveDirective))
      })
      tab.on('pageerror', () => failures.push('uncaught exception'))
      tab.on('console', msg => {
        if (msg.text().includes(key)) failures.push('key in console')
        if (msg.type() === 'error' || /content.security.policy/i.test(msg.text())) failures.push('console error')
      })
      await tab.route('**/*', route => {
        const request = route.request()
        const url = request.url()
        if (url.includes(key) || request.postData()?.includes(key)) failures.push('key outside header')
        if (url === 'http://localhost:20128/v1/chat/completions') {
          if (request.headers()['x-api-key'] !== key) failures.push('missing key header')
          const content = replies.shift()
          return route.fulfill({ json: { choices: [{ message: { content } }] } })
        }
        if (url === origin + '/' || url.startsWith(origin + '/assets/')) return route.continue()
        failures.push('unexpected request')
        return route.abort()
      })

      await tab.goto(origin)
      const meta = tab.locator('head meta[http-equiv="Content-Security-Policy"]')
      check(await meta.getAttribute('content') === policy, 'unexpected CSP')
      await tab.locator('#key').fill(key)
      await tab.locator('#model').fill('demo')
      await tab.locator('#passphrase').fill('temporary test phrase')
      await tab.locator('form button.primary').click()
      await tab.locator('#idea').fill('Notes')
      await tab.locator('#blueprint-count').selectOption({ label: '1' })
      await tab.locator('.idea-editor form button.primary').click()
      await button(/show more/i).click()
      const diagram = tab.locator('figure.diagram > img')
      await diagram.evaluate(img => img.decode())
      check((await diagram.getAttribute('src')).startsWith('data:image/svg+xml;'), 'unexpected diagram type')
      await button(/choose/i).click()
      const review = tab.locator('.review-text')
      await review.waitFor()
      check(!await review.locator('a, img, script').count(), 'active review content')

      const remaining = replies.length
      await button('History').click()
      await button('New project').click()
      await tab.locator('#idea').waitFor()
      await tab.setViewportSize({ width: 360, height: 800 })
      await button('History').click()
      await button('Open').click()
      const table = review.getByRole('table')
      await table.waitFor()
      check(replies.length === remaining, 'reopening a discussion requested another review')
      check(await table.locator('thead th').count() === 4 && await table.locator('tbody tr').count() === 2, 'broken table')
      check(await table.locator('td strong').first().textContent() === 'IndexedDB', 'missing bold text')
      check(await table.locator('td code').first().textContent() === 'open()', 'missing inline code')
      check(!await review.locator('a, img, script').count(), 'active saved review content')
      check(await table.evaluate(el => {
        const box = el.parentElement
        box.scrollLeft = 100
        return box.scrollLeft > 0 && document.documentElement.scrollWidth <= innerWidth
      }), 'wide table did not scroll independently')
      await button(/finalize/i).click()
      await tab.getByText('All prompts ready').waitFor()
      check(await tab.locator('.prompt pre').textContent() === prompt, 'changed prompt')
      const labels = await tab.locator('.checks label span').allTextContents()
      check(JSON.stringify(labels) === JSON.stringify(checks), 'changed checks')
      check(!await tab.locator('.prompt pre *, .checks label span *').count(), 'HTML in prompt or checks')
      const state = await tab.evaluate(() => ({
        dark: document.documentElement.classList.contains('dark'),
        executed: window.executed,
        violations: window.violations,
      }))
      check(state.dark === (theme === 'dark'), 'wrong theme')
      check(!state.executed, 'AI output executed')
      check(!replies.length, 'missing router request')
      failures.push(...state.violations)
      check(!failures.length, failures.join(', '))
    } finally {
      await context.close()
    }
  }
  return 'Light and dark preview checks passed.'
}
