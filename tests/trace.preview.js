// Isolated Edge workflow with a synthetic router. Only built localhost assets reach the network.
async page => {
  const { origin, hostname } = new URL(page.url())
  if (hostname !== 'localhost') throw Error('Open the localhost build first.')
  const context = await page.context().browser().newContext()
  const tab = await context.newPage()
  tab.setDefaultTimeout(8000)
  const key = crypto.randomUUID()
  const phrase = 'test only passphrase'
  const idea = 'Save personal notes. Keep notes private. Search by tag.'
  const card = {
    name: 'Journal', description: 'Record short notes', angle: 'Local storage',
    difficulty: 2, estimate: 'One week', skillsShown: ['SQL'], flowchart: 'flowchart TD\n A["Write"] --> B["Save"]',
    techStack: [{ name: 'SQLite', reason: 'Local storage' }], dataModel: [{ entity: 'Note', fields: ['text'] }],
    mvpFeatures: ['Save personal notes'], optionalFeatures: ['Custom theme'],
    architecture: { contracts: [{ kind: 'security', name: 'Owner', rule: 'Restrict reads to the owner' }],
      openQuestions: ['How long should notes be retained?'] },
    links: [{ ref: 'security:Owner', quote: 'Keep notes private' }],
  }
  const proposal = { ...card, mvpFeatures: ['Save personal notes offline'], links: [{ ref: 'mvp:1', id: 'REQ-001' }] }
  const uses = ['security:Owner']
  const requirements = ['REQ-001', 'REQ-002']
  const task = { title: 'Journal setup', goal: 'Save private notes locally.',
    work: { deliverable: 'Private journal', covers: [1], dependsOn: [], uses } }
  const lines = [
    { kind: 'manual', action: 'Save a note.', expected: 'One note appears.', requirements: ['REQ-001'] },
    { kind: 'build', action: 'Run the build.', expected: 'Exit code 0.', requirements: [] },
    { kind: 'visual', action: 'Tab to Save.', expected: 'The focus ring is visible.', requirements: [] },
  ]
  const checklist = items => items.map(item => JSON.stringify(item)).join('\n')
  const replies = [
    { blueprints: [card] },
    { reply: 'Consider offline access.', verdict: 'alternative', impact: 'Offline support', proposal },
    { steps: [{ ...task, work: { ...task.work, uses: [] } }] }, { steps: [task] },
    JSON.stringify({ step: 1, uses, requirements }) + '\nBuild private notes.\n===CHECKS===\n' + checklist(lines),
    checklist([lines[0], lines[1], {
      kind: 'architecture', action: 'Read the note as a second user.', expected: 'Access is denied.', requirements: ['REQ-002'],
    }]),
  ]
  const requests = []
  const errors = []
  const check = (value, message) => { if (!value) throw Error(message) }
  const button = name => tab.getByRole('button', { name, exact: typeof name === 'string' })
  const map = tab.locator('.coverage')
  const summary = map.locator('summary')
  try {
    tab.on('pageerror', e => errors.push(e.message))
    await tab.route('**/*', route => {
      const request = route.request()
      if (request.url() === origin + '/' || request.url().startsWith(origin + '/assets/')) return route.continue()
      if (request.url() !== 'http://localhost:20128/v1/chat/completions') return route.abort()
      const { messages } = request.postDataJSON()
      if (JSON.stringify(messages).includes(key)) errors.push('Key in messages')
      requests.push(messages)
      const data = replies.shift()
      const content = typeof data === 'string' ? data : JSON.stringify(data)
      return route.fulfill({ json: { choices: [{ message: { content } }] } })
    })
    await tab.goto(origin)
    await tab.locator('#key').fill(key)
    await tab.locator('#model').fill('demo')
    await tab.locator('#passphrase').fill(phrase)
    await tab.locator('form button.primary').click()
    await tab.locator('#idea').fill(idea)
    await tab.locator('#blueprint-count').selectOption('1')
    await button(/^Generate blueprints/).click()
    await button(/^Choose/).click()
    await button('Apply').waitFor()
    await summary.click()
    await map.getByText(/Search by tag/).waitFor()
    check((await map.innerText()).includes('REQ-003') && (await map.innerText()).includes('Unresolved'), 'Missing open item')
    await button(/^Finalize/).click()
    await tab.getByText('All prompts ready').waitFor()
    check(requests[3].at(-1).content.includes('REQ-002'), 'Correction did not name the missing requirement')
    await summary.click()
    await map.getByText('Check mapping 1/2').waitFor()
    await map.getByText('Missing check').waitFor()
    await map.getByRole('link', { name: 'S1-V1-C1' }).click()
    check(tab.url().endsWith('#S1-V1-C1'), 'Check navigation')
    await tab.locator('#S1-V1-C1 input').check()
    check(!(await map.innerText()).includes('Verified · user'), 'Tick alone claimed verification')
    await tab.getByLabel('Outcome for S1-V1-C1').selectOption('confirmed')
    await map.getByText('Verified · user', { exact: true }).waitFor()
    await button('Regenerate checks').click()
    await map.getByText('Check mapping 2/2').waitFor()
    check(!(await map.innerText()).includes('Verified · user'), 'Stale verification after replacement')
    await tab.locator('#S1-V2-C3 input').check()
    await tab.getByLabel('Outcome for S1-V2-C3').selectOption('reported')
    await map.getByText('Reported implemented · user').waitFor()
    await tab.setViewportSize({ width: 320, height: 720 })
    await button('Dark mode').click()
    check(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Mobile overflow')
    await tab.evaluate(async () => {
      const db = await new Promise(resolve => {
        const open = indexedDB.open('the-architect')
        open.onsuccess = () => resolve(open.result)
      })
      const tx = db.transaction(['projects', 'drafts'], 'readwrite')
      await new Promise(resolve => { tx.oncomplete = resolve })
      db.close()
    })
    await tab.reload()
    await tab.locator('#passphrase').fill(phrase)
    await button(/^Unlock/).click()
    await summary.click()
    await map.getByText('Reported implemented · user').waitFor()
    await map.getByRole('link', { name: /Step 1/ }).first().click()
    check(tab.url().endsWith('#prompt-1'), 'Step navigation')
    await tab.evaluate(() => {
      const create = URL.createObjectURL
      URL.createObjectURL = blob => { window.lastFile = blob.text(); return create(blob) }
    })
    for (const filename of ['AGENTS.md', 'ARCHITECTURE.md', 'PROMPTS.md']) {
      const event = tab.waitForEvent('download')
      await button('Download ' + filename).click()
      const file = await event
      check(file.suggestedFilename() === filename && !await file.failure(), 'Failed download')
      const text = await tab.evaluate(() => window.lastFile)
      check(text.includes('REQ-002') && !text.includes(key), 'Missing ID or unsafe export')
      if (filename === 'PROMPTS.md') {
        check(text.includes('S1-V2-C3') && text.includes('Access is denied.') && !text.includes('S1-V1-C1'), 'Wrong check edition')
      }
    }
    await button(/Discuss/).click()
    await tab.getByText(/Changed requirements affect steps 1/).waitFor()
    await button('Apply').click()
    await tab.locator('.archive summary').first().click()
    await tab.locator('.archive').first().getByText(/S1-V2-C3/).waitFor()
    check(await button(/Prompts/).isDisabled(), 'Stale prompts still active')
    await summary.click()
    await map.getByText('REQ-001 · v2').waitFor()
    await button('Undo').click()
    await map.getByText('REQ-001 · v1').waitFor()
    check(requests.length === 6 && !replies.length && !errors.length, errors.join(', ') || 'Unexpected requests')
    return 'Trace coverage, plan correction, evidence, revision archive, links, restore, mobile and downloads passed.'
  } finally {
    await context.close()
  }
}
