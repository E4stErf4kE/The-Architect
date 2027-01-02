// Run with Playwright CLI against a built localhost preview. Use only a fresh test profile.
async page => {
  const { origin, hostname } = new URL(page.url())
  if (hostname !== 'localhost') throw Error('Open the localhost preview first.')
  const context = await page.context().browser().newContext()
  const tab = await context.newPage()
  tab.setDefaultTimeout(8000)
  const key = crypto.randomUUID()
  const phrase = 'temporary passphrase'
  const step = { title: 'Notes', goal: 'Save locally', work: { dependsOn: [], covers: [1], uses: [], deliverable: 'Local notes' }, provides: 'notes.ts exports saveNote' }
  const blueprint = {
    name: 'Notes', description: 'Offline editor', angle: 'Local', difficulty: 1, estimate: 'One day',
    techStack: [{ name: 'IndexedDB', reason: 'Offline data' }], mvpFeatures: ['Save'], optionalFeatures: [],
    flowchart: 'flowchart TD\n A["Write"] --> B["Save"]',
    skillsShown: ['Forms'], dataModel: [{ entity: 'Note', fields: ['text'] }],
  }
  const answers = [
    JSON.stringify({ blueprints: [blueprint] }),
    JSON.stringify({ reply: 'Keep offline support.', verdict: 'agree', impact: 'Local', proposal: null }),
    JSON.stringify({ steps: [step, { title: 'README', goal: 'Document limitations', work: { dependsOn: [1], covers: [], uses: [], deliverable: 'README' } }] }),
    '{"step":1,"uses":[],"requirements":["REQ-001"]}\nSave offline.\n===CHECKS===\nSave a note.\nRestart.\nRead it.',
    null,
    '{"step":2,"uses":[],"requirements":[]}\nWrite the README.\n===CHECKS===\nInstall.\nTest.\nRead limitations.',
  ]
  const requests = []
  let instructions
  const errors = []
  // Primary controls include a decorative arrow in the accessible name.
  const button = name => tab.getByRole('button', { name, exact: typeof name === 'string' })
  const check = (ok, message) => { if (!ok) throw Error(message) }
  async function unlock() {
    await tab.reload()
    await tab.locator('#passphrase').fill(phrase)
    check(await tab.locator('#key').count() === 0, 'Missing encrypted settings')
    check(await tab.locator('form button.primary').innerText() === 'Unlock', 'Unexpected unlock form')
    await button(/^Unlock/).click()
  }

  try {
    tab.on('pageerror', () => errors.push('page error'))
    await tab.route('**/*', route => {
      const request = route.request()
      const url = request.url()
      if (url === origin + '/' || url.startsWith(origin + '/assets/')) return route.continue()
      if (url !== 'http://localhost:20128/v1/chat/completions') return route.abort()
      const messages = request.postDataJSON().messages
      const input = JSON.parse(messages[1].content)
      requests.push(input.stepNumber)
      if (input.stepNumber === 1) instructions = input.agents
      if (input.stepNumber) check(input.plan.steps[0].provides === step.provides, 'Lost interface on resume')
      const content = answers.shift()
      if (content === null) return route.fulfill({ status: 401, json: {} })
      return route.fulfill({ json: { choices: [{ message: { content } }] } })
    })
    await tab.goto(origin)
    await tab.locator('#key').fill(key)
    await tab.locator('#model').fill('demo')
    await tab.locator('#passphrase').fill(phrase)
    await tab.locator('form button.primary').click()
    await tab.locator('#idea').fill('Notes')
    await tab.locator('#skills').fill('Testing')
    await tab.locator('#blueprint-count').selectOption('1')
    await tab.evaluate(async () => {
      const db = await new Promise(resolve => {
        const open = indexedDB.open('the-architect')
        open.onsuccess = () => resolve(open.result)
      })
      const tx = db.transaction(['projects', 'drafts'], 'readwrite')
      tx.objectStore('projects').put({ id: 'damaged', updatedAt: 1, prompts: null })
      await new Promise(resolve => { tx.oncomplete = resolve })
      db.close()
    })
    await unlock()
    check(await tab.locator('#skills').inputValue() === 'Testing', 'Lost draft preferences')
    check(await tab.locator('#blueprint-count').inputValue() === '1', 'Lost count')
    await tab.locator('.idea-editor form button.primary').click()
    await button(/^Choose/).click()
    await tab.getByText('Keep offline support.').waitFor()
    await button(/^Finalize/).click()
    await tab.getByText('Generation paused').waitFor()
    const firstReview = tab.locator('.prompt-review').first()
    check((await firstReview.innerText()).includes('planned interface'), 'Missing local review')
    await tab.getByRole('checkbox').first().check()
    await button('History').click()
    await tab.getByText(/Some saved projects/).waitFor()
    await tab.getByText(/1\/2 prompts/).waitFor()
    await button('Close').click()
    await unlock()
    check(await tab.getByRole('checkbox').first().isChecked(), 'Lost check progress')
    check((await firstReview.innerText()).includes('AGENTS.md'), 'Missing review on restore')
    await button(/^Resume/).click()
    await tab.getByText('All prompts ready').waitFor()
    check(requests.join(',') === ',,,1,2,2' && !answers.length, 'Unexpected request sequence')
    await tab.evaluate(() => {
      const create = URL.createObjectURL
      URL.createObjectURL = blob => {
        window.lastDownload = blob.text()
        return create(blob)
      }
    })
    await tab.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: text => { window.copied = text } } })
    })
    await button('Copy').last().click()
    const copied = await tab.evaluate(() => window.copied)
    check(copied.includes('Requires step 1') && copied.includes(step.provides) && !copied.includes(key), 'Copy missing context')
    const revision = copied.match(/Design revision [0-9a-f]{8}/)[0]
    for (const filename of ['AGENTS.md', 'PROMPTS.md', 'ARCHITECTURE.md']) {
      const ready = tab.waitForEvent('download')
      await button('Download ' + filename).click()
      const file = await ready
      check(file.suggestedFilename() === filename && !await file.failure(), 'Download failed')
      const text = await tab.evaluate(() => window.lastDownload)
      check(!text.includes(key) && !text.includes(phrase), 'Sensitive text in download')
      check(text.includes('IndexedDB — Offline data') && text.includes('Note (text)'), 'Missing approved design')
      check(text.includes(revision), 'Revision mismatch')
      if (filename === 'ARCHITECTURE.md') {
        check(text.includes(blueprint.flowchart) && !text.includes(step.provides), 'Architecture includes planner data')
      } else if (filename === 'AGENTS.md') {
        check(text === instructions && text.includes('must not set up deployment'), 'Setup file mismatch')
        check(!text.includes(step.provides), 'Planner hint elevated to approved decision')
      } else {
        check(text.includes('- [x] Save a note.') && text.includes('Write the README.'), 'Missing prompt or tick')
        check(text.includes(blueprint.flowchart) && text.includes(step.provides), 'Missing flow or planned interface')
        check(text.includes('Review before use') && text.includes('planned interface'), 'Missing review notes')
      }
    }
    const replacement = 'Create AGENTS.md and implement saveNote in notes.ts. Verify one saved note after restart. Commit and stop.'
    answers.push('{"step":1,"uses":[],"requirements":["REQ-001"]}\n' + replacement + '\n===CHECKS===\nSave a note. Expect success.\nRestart. Expect one note.\nRead it. Expect the original text.')
    await button('Regenerate').first().click()
    await tab.getByText(replacement, { exact: true }).waitFor()
    check(!await tab.locator('.prompt').first().locator('.prompt-review').count(), 'Stale review after regeneration')
    check(requests.join(',') === ',,,1,2,2,1' && !answers.length, 'Review caused extra requests')
    check(!errors.length, 'Unexpected browser error')
    return 'Draft, damaged history, pause, reload, resume, ticks, all three downloads and review updates passed.'
  } finally {
    await context.close()
  }
}
