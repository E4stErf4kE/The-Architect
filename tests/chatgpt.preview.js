// Run with Playwright CLI against npm start. Intercept every request except local built assets.
async page => {
  const { origin, hostname } = new URL(page.url())
  if (hostname !== 'localhost') throw Error('Open the localhost app first.')
  const context = await page.context().browser().newContext()
  const tab = await context.newPage()
  tab.setDefaultTimeout(5000)
  const first = crypto.randomUUID()
  const second = crypto.randomUUID()
  const accounts = [first, second].map((id, i) => ({ id, label: 'Workspace ' + i, signedIn: true, enabled: true }))
  const blueprint = {
    name: 'Notes', description: 'Take notes', angle: 'Local', difficulty: 1, estimate: 'One day',
    techStack: [{ name: 'React', reason: 'UI' }], mvpFeatures: ['Save'], optionalFeatures: [],
    flowchart: 'flowchart TD\n A["Write"] --> B["Save"]',
    skillsShown: ['Forms'], dataModel: [{ entity: 'Note', fields: ['text'] }],
  }
  const critique = { reply: 'Do you need search?', impact: 'Scope', verdict: 'agree', proposal: null }
  const answers = [
    JSON.stringify({ blueprints: [blueprint] }), JSON.stringify(critique),
    JSON.stringify({ ...critique, reply: 'Keep search.' }),
    JSON.stringify({ steps: [{ title: 'Setup', goal: 'Install dependencies.', work: { dependsOn: [], covers: [1], uses: [], deliverable: 'Local notes' } }] }),
    '{"step":1,"uses":[],"requirements":["REQ-001"]}\nBuild notes.\n===CHECKS===\nStart\nRead\nClick',
  ]
  const requests = []
  const catalogs = []
  const failures = []
  const button = name => tab.getByRole('button', { name })
  const check = (value, message) => { if (!value) throw Error(message) }

  try {
    tab.on('pageerror', () => failures.push('Page error'))
    await tab.route('**/*', route => {
      const request = route.request()
      const url = request.url()
      if (url === origin + '/' || url.startsWith(origin + '/assets/')) return route.continue()
      const id = request.headers()['x-architect-account']
      const path = url.slice(origin.length)
      if (url.startsWith(origin + '/api/chatgpt/') && request.headers()['x-architect'] === '1') {
        if (path.endsWith('/accounts')) return route.fulfill({ json: { accounts } })
        if (path.endsWith('/models')) {
          catalogs.push(id)
          const models = id === first ? [{ slug: 'old', display_name: 'Old' }] :
            [{ slug: 'z', display_name: 'Zulu' }, { slug: 'a', display_name: 'Alpha' }]
          return route.fulfill({ json: { models } })
        }
        if (path.endsWith('/chat')) {
          requests.push(request.postDataJSON())
          if (id !== second) failures.push('Wrong registration')
          if (requests.length === 1) return route.fulfill({ status: 429, json: { error: 'usage_limit' } })
          if (requests.length === 2) return route.fulfill({ status: 401, json: { error: 'signed_out' } })
          return route.fulfill({ json: { text: answers.shift() } })
        }
        if (path.endsWith('/sign-out')) {
          const account = accounts.find(item => item.id === request.postDataJSON().id)
          if (!account?.signedIn) return route.fulfill({ status: 401, json: { error: 'signed_out' } })
          account.signedIn = false
          account.enabled = false
          return route.fulfill({ json: { revoked: true } })
        }
      }
      failures.push('Unexpected request')
      return route.abort()
    })

    await tab.goto(origin + '/#chatgpt=' + first + '&welcome=1')
    await button('Got it').click()
    await tab.locator('#plan-model').waitFor()
    await tab.locator('#account').selectOption(second)
    await tab.locator('#plan-model').selectOption('a')
    check(catalogs.join(',') === [first, second].join(','), 'Stale catalog')
    check((await tab.locator('#plan-model option').allTextContents()).join() === 'Zulu,Alpha', 'Model names/order')
    await tab.setViewportSize({ width: 320, height: 720 })
    check(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Mobile overflow')
    await button(/Save & continue/).click()
    await tab.locator('#idea').fill('Notes')
    await tab.locator('#blueprint-count').selectOption('1')
    const generate = button(/Generate blueprints/i)
    await generate.click()
    const alert = tab.getByRole('alert')
    await alert.getByText('Manage usage').waitFor()
    check(await alert.locator('a').getAttribute('href') === 'https://chatgpt.com/settings/usage', 'Usage link')
    check(requests.length === 1, 'Unexpected retry')
    await generate.click()
    await button('Sign in again').waitFor()
    await generate.click()
    await button(/Choose/).click()
    await tab.getByText(critique.reply).waitFor()
    await tab.locator('#feedback').fill('Yes')
    await button('Send').click()
    await tab.getByText('Keep search.').waitFor()
    await button('Finalize').click()
    await tab.getByText('All prompts ready').waitFor()
    const notes = await tab.locator('.prompt-review').innerText()
    check(notes.includes('AGENTS.md') && notes.includes('README'), 'Missing single-step review')
    check(await tab.locator('.prompt pre').textContent() === 'Build notes.', 'Review changed the prompt')
    check(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Mobile prompt overflow')
    check(requests.length === 7 && requests.every(r => r.model === 'a'), 'Wrong request count/slug')
    check(requests[4].messages[1].content === critique.reply, 'Missing review history')
    await button(/Settings/).click()
    await button('Sign out').click()
    await tab.getByText('Signed out of ChatGPT.').waitFor()
    const picker = tab.locator('#account')
    const checkRemaining = async () => {
      await button('Continue with ChatGPT').waitFor()
      check(await picker.inputValue() === '', 'Signed-out account still selected')
      const values = await picker.locator('option').evaluateAll(options => options.map(option => option.value))
      check(values.length === 2 && values[0] === '' && values[1] === first, 'Unexpected account options')
    }
    await checkRemaining()
    await tab.reload()
    await tab.getByRole('button', { name: 'ChatGPT', exact: true }).click()
    await checkRemaining()
    await picker.selectOption(first)
    await button('Sign out').click()
    await tab.getByText('Signed out of ChatGPT.').waitFor()
    check(await picker.count() === 0, 'Account picker still visible after last sign-out')
    await button('Continue with ChatGPT').waitFor()
    check(failures.length === 0, failures.join(', '))
    return 'ChatGPT account, model, errors, blueprint, review, follow-up, plan, writer and sign-out checks passed.'
  } finally {
    await context.close()
  }
}
