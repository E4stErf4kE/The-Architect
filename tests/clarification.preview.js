// Run against the localhost build. Only the local static assets leave this fresh browser context.
async page => {
  const { origin, hostname } = new URL(page.url())
  if (hostname !== 'localhost') throw Error('Open the localhost preview first.')
  const context = await page.context().browser().newContext()
  const tab = await context.newPage()
  tab.setDefaultTimeout(8000)
  const key = crypto.randomUUID()
  const phrase = 'synthetic passphrase'
  const idea = 'A personal task manager'
  const base = { essential: true, delegable: false }
  const questions = [
    { ...base, id: 'users', type: 'single', text: 'Who will use it?', options: ['My team', 'Only me'] },
    { ...base, id: 'roles', type: 'multiple', text: 'Who can edit tasks?', options: ['Owners', 'Guests', 'Members'] },
    { ...base, id: 'offline', type: 'boolean', text: 'Must it work offline?', why: 'This affects how edits are saved.' },
    { ...base, id: 'device', type: 'text', text: 'Which devices?', delegable: true },
    { ...base, id: 'limits', type: 'text', text: 'Any limits?', essential: false, delegable: true, why: '<img src=x onerror=alert(1)>' },
  ]
  const card = {
    name: 'Tasks', description: 'Manage shared tasks', angle: 'Local first', estimate: 'One week', difficulty: 2,
    techStack: [{ name: 'SQLite', reason: 'Local data' }], flowchart: 'flowchart TD\n A["Write"] --> B["Save"]',
    dataModel: [{ entity: 'Task', fields: ['id'] }], mvpFeatures: ['Save tasks'], optionalFeatures: [], skillsShown: ['SQL'],
  }
  const result = { blueprints: [{ ...card, assumptions: [{ id: 'device', proposal: 'Use laptop browsers' }] }],
    conflicts: [{ id: 'users', original: 'personal' }] }
  const calls = []
  const errors = []
  const uses = ['constraint:Answer/users', 'constraint:Answer/roles', 'constraint:Answer/offline',
    'decision:Assumption/device', 'constraint:Answer/limits']
  const requirements = Array.from({ length: 6 }, (_, i) => 'REQ-00' + (i + 1))
  const replies = [{ questions }, 'hold', 'fail', result,
    { reply: 'Check the access rules.', verdict: 'caution', impact: 'Permissions', proposal: null },
    { steps: [{ title: 'Setup', goal: 'Implement tasks.', work: {
      deliverable: 'Task form', covers: [1], dependsOn: [], uses,
    } }] },
    JSON.stringify({ step: 1, uses, requirements }) + '\nBuild local tasks.\n===CHECKS===\nSave\nRestart\nRead',
    { blueprints: [card] }, { blueprints: [card] },
  ]
  const check = (ok, message) => { if (!ok) throw Error(message) }
  const button = name => tab.getByRole('button', { name, exact: typeof name === 'string' })
  const group = name => tab.getByRole('group', { name })
  const input = name => tab.getByRole('textbox', { name })
  const form = tab.locator('.clarification')
  const waitForSave = () => tab.evaluate(async () => {
    const db = await new Promise(resolve => {
      const request = indexedDB.open('the-architect')
      request.onsuccess = () => resolve(request.result)
    })
    const tx = db.transaction(['drafts', 'projects'], 'readwrite')
    const request = tx.objectStore('drafts').get('current')
    await new Promise(resolve => { tx.oncomplete = resolve })
    db.close()
    return request.result
  })
  let release
  const held = new Promise(resolve => { release = resolve })
  try {
    tab.on('pageerror', error => errors.push(error.message))
    tab.on('console', entry => { if (entry.type() === 'error' && !entry.text().includes('401')) errors.push(entry.text()) })
    await tab.route('**/*', async route => {
      const request = route.request()
      const url = request.url()
      if (url === origin + '/' || url.startsWith(origin + '/assets/')) return route.continue()
      if (url !== 'http://localhost:20128/v1/chat/completions') {
        errors.push('Unexpected request')
        return route.abort()
      }
      const { messages } = request.postDataJSON()
      check(request.headers()['x-api-key'] === key && !JSON.stringify(messages).includes(key), 'Key boundary')
      calls.push(JSON.parse(messages.at(-1).content))
      const reply = replies.shift()
      if (reply === 'hold') {
        await held
        return route.abort().catch(() => {})
      }
      if (reply === 'fail') return route.fulfill({ status: 401, json: {} })
      return route.fulfill({ json: { choices: [{ message: { content: typeof reply === 'string' ? reply : JSON.stringify(reply) } }] } })
    })
    await tab.goto(origin)
    await tab.locator('#key').fill(key)
    await tab.locator('#model').fill('demo')
    await tab.locator('#passphrase').fill(phrase)
    await tab.locator('form button.primary').click()
    await tab.locator('#idea').fill(idea)
    await tab.locator('#blueprint-count').selectOption('1')
    await button(/^Generate blueprints/).click()
    await form.waitFor()
    check(await button(/^Continue with answers/).isDisabled(), 'Essential answers missing')
    check(!await form.locator('img').count(), 'Untrusted explanation parsed as HTML')
    await group(/Who will/).getByLabel('My team').check()
    await group(/Who can/).getByLabel('Owners').check()
    await group(/Who can/).getByLabel('Members').check()
    await group(/Must it/).getByLabel('No').check()
    await group(/Which devices/).getByRole('button', { name: 'Let The Architect Decide' }).click()
    await input(/Any limits/).fill(key)
    await tab.getByRole('alert').getByText(/Keep the 9router/).waitFor()
    check(!JSON.stringify(await waitForSave()).includes(key), 'Key stored in answers')
    await input(/Any limits/).fill('Local files only')
    await button('Edit idea').click()
    check(await tab.locator('#idea').inputValue() === idea, 'Original idea overwritten')
    await button(/^Back to questions/).click()
    check((await waitForSave()).clarification.answers.length === 5, 'Draft not saved')
    await tab.reload()
    await tab.locator('#passphrase').fill(phrase)
    await button(/^Unlock/).click()
    check(await input(/Any limits/).inputValue() === 'Local files only' && calls.length === 1, 'Draft was not restored')
    await tab.setViewportSize({ width: 320, height: 720 })
    await button('Dark mode').click()
    check(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Mobile question overflow')
    await button(/^Continue with answers/).click()
    await button('Cancel').click()
    release()
    await tab.getByText(/Generation cancelled/).waitFor()
    await button(/^Continue with answers/).click()
    await tab.getByRole('alert').getByText(/401/).waitFor()
    await button(/^Retry with answers/).click()
    await tab.getByText('Check this change').waitFor()
    await tab.locator('.blueprint .angle').getByText(/AI assumption/).waitFor()
    await tab.locator('.blueprint').locator('p.angle').filter({ hasText: 'Use laptop browsers' }).waitFor()
    await tab.locator('.candidate-requirements summary').click()
    await tab.locator('.candidate-requirements').getByText(/REQ-005.*Use laptop browsers/).waitFor()
    check(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Mobile comparison overflow')
    check(calls[3].requirements[2].answer === false && calls[3].requirements[1].answer.join() === 'Owners,Members',
      'Lost boolean or multiple choice')
    await button(/^Choose/).click()
    await tab.getByText('Check the access rules.').waitFor()
    await button(/^Finalize/).click()
    await tab.getByText('All prompts ready').waitFor()
    await tab.getByRole('checkbox').first().check()
    await waitForSave()
    check(calls.slice(4).every(input => JSON.stringify(input).includes('Local files only') && !input.requirements), 'Lost contract')
    await button(/Idea/).click()
    tab.once('dialog', dialog => dialog.accept())
    await button('Edit answers').click()
    await button('Skip clarification').click()
    await tab.getByText('Clarification skipped').waitFor()
    check(calls[7].requirements.every(row => row.skipped) && !JSON.stringify(calls[7]).includes('Local files only'), 'Skip leaked inputs')
    await button('Edit answers').click()
    await button('Edit idea').click()
    tab.once('dialog', dialog => dialog.accept())
    await tab.locator('#idea').fill('Offline CLI utility reading CSV on stdin and printing JSON.')
    await button(/^Generate blueprints/).click()
    await button(/^Choose/).waitFor()
    check(!calls[8].requirements && !replies.length && calls.length === 9, 'Stale analysis or extra request')
    await button('History').click()
    await button('Open').click()
    await tab.getByText('All prompts ready').waitFor()
    check(await tab.getByRole('checkbox').first().isChecked(), 'Edited draft replaced original progress')
    check(!errors.length, errors.join(', '))
    return 'Clarification controls, storage, mobile layout, cancel, retry, conflict, generation, skip, edit and preserved History passed.'
  } finally {
    release()
    await context.close()
  }
}
