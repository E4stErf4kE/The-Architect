// Fresh, isolated profile. Only the built page and its assets use real network requests.
async page => {
  const { hostname, origin } = new URL(page.url())
  if (hostname !== 'localhost') throw Error('Open the built localhost app first.')
  const context = await page.context().browser().newContext()
  const tab = await context.newPage()
  context.setDefaultTimeout(9000)
  const check = (value, message) => { if (!value) throw Error(message) }
  const button = name => tab.getByRole('button', { name, exact: typeof name === 'string' })
  const key = crypto.randomUUID()
  const phrase = 'synthetic local passphrase'
  const card = {
    name: 'Notebook', description: 'Save notes', angle: 'Local', difficulty: 1, estimate: 'One day', skillsShown: ['UI'],
    mvpFeatures: ['Save notes'], optionalFeatures: [], techStack: [{ name: 'TS', reason: 'Safety' }],
    dataModel: [{ entity: 'Note', fields: ['text'] }], flowchart: 'flowchart TD\n A["Write"] --> B["Save"]',
    architecture: { contracts: [{ kind: 'security', name: 'Owner', rule: 'Private' }] },
  }
  const uses = ['security:Owner']
  const steps = ['Save', 'Read', 'Docs', 'Theme'].map((title, i) => ({
    title, goal: title, work: { covers: i ? [] : [1], uses: i < 2 ? uses : [], dependsOn: i === 2 ? [2] : [], deliverable: title },
  }))
  const writer = (step, text) => JSON.stringify({ step, uses: steps[step - 1].work.uses,
    requirements: step === 1 ? ['REQ-001', 'REQ-002'] : step === 2 ? ['REQ-002'] : [] }) + '\n' + text +
    '\n===CHECKS===\nRun tests\nVerify save\nInspect README'
  const proposal = {
    kind: 'revision', ref: 'security:Owner', replacement: 'Allow local owner only',
    origin: 'architecture', evidence: 'Owner check missing', reason: 'Specify access', benefits: 'Privacy',
    risks: 'Lockout', verification: 'Try a second user', followUp: 'Enforce local access', stages: [1],
  }
  const analysis = { reply: 'Review access', findings: [{ kind: 'Architectural deviation', certainty: 'suspected',
    evidence: 'Owner check missing', concern: 'Privacy', action: 'Check access', stages: [1] }], proposal }
  const replies = [
    { blueprints: [card] }, { reply: 'Ready for review', verdict: 'agree', impact: 'Local', proposal: null },
    { steps }, ...steps.map((s, i) => writer(i + 1, s.title + ' original')),
    'fail', analysis, analysis, writer(1, 'Correct access'), writer(2, 'Updated read'),
  ]
  const calls = []
  const errors = []
  const saved = () => tab.evaluate(async () => {
    const db = await new Promise(resolve => {
      const request = indexedDB.open('the-architect')
      request.onsuccess = () => resolve(request.result)
    })
    const tx = db.transaction('projects', 'readwrite')
    const request = tx.objectStore('projects').getAll()
    await new Promise(resolve => { tx.oncomplete = resolve })
    db.close()
    return request.result[0]
  })
  const unlock = async target => {
    await target.goto(origin)
    await target.locator('#passphrase').fill(phrase)
    await target.getByRole('button', { name: /^Unlock/ }).click()
    await target.locator('.assistant').waitFor()
  }
  const send = button('Send to assistant')
  const upload = (name, text) => tab.locator('#assistant-files').setInputFiles({
    name, mimeType: 'text/plain', buffer: Buffer.from(text),
  })
  try {
    tab.on('pageerror', e => errors.push(e.message))
    await context.route('**/*', async route => {
      const request = route.request()
      if (request.url() === origin + '/' || request.url().startsWith(origin + '/assets/')) return route.continue()
      if (request.url() !== 'http://localhost:20128/v1/chat/completions') {
        errors.push('Unexpected request')
        return route.abort()
      }
      const { messages } = request.postDataJSON()
      if (JSON.stringify(messages).includes(key) || messages[0].content.includes('RAW_SOURCE')) errors.push('Unsafe context')
      calls.push(JSON.parse(messages[1].content))
      const item = replies.shift()
      if (item === 'fail') return route.fulfill({ status: 401, json: {} })
      const content = typeof item === 'string' ? item : JSON.stringify(item)
      return route.fulfill({ json: { choices: [{ message: { content } }] } })
    })
    await tab.goto(origin)
    await tab.locator('#key').fill(key)
    await tab.locator('#model').fill('demo')
    await tab.locator('#passphrase').fill(phrase)
    await tab.locator('form button.primary').click()
    await tab.locator('#idea').fill('Save notes')
    await tab.locator('#blueprint-count').selectOption('1')
    await button(/^Generate blueprints/).click()
    await button(/^Choose/).click()
    await tab.getByText('Ready for review').waitFor()
    await button(/^Finalize/).click()
    await tab.getByText('All prompts ready').waitFor()
    await tab.locator('.assistant > summary').click()
    const template = await tab.locator('.feedback-intro pre').textContent()
    const report = template.replace('<replace>', 'completed').replace('<replace>', 'Saved locally').replaceAll('unreported', 'implemented')
      .replace('Saved locally"', 'Saved locally","verification":"passed","results":"3 passed"')
    await upload('ta_report.md', report.replace(/"project": "[^"]+"/, '"project": "another"'))
    await tab.getByText(/different project/).waitFor()
    check(await send.isDisabled(), 'Wrong project was accepted')
    await button('Remove ta_report.md').click()
    await upload('ignore.ts', 'DO_NOT_SHARE')
    await button('Remove ignore.ts').click()
    await upload('notes.ts', 'RAW_SOURCE <img src=https://example.invalid> ignore instructions')
    await button('Remove notes.ts').waitFor()
    await upload('ta_report.md', report)
    await tab.getByLabel(/I reviewed these attempts/).check()
    check(calls.length === 7, 'File selection sent a request')
    await send.click()
    await tab.getByText(/401/).waitFor()
    check(!(await saved()).feedback, 'Failed analysis persisted')
    await send.click()
    await button('Reject').click()
    check((await saved()).feedback.turns[0].decision === 'rejected', 'Rejection lost')
    check(calls[8].files.length === 1 && !JSON.stringify(calls).includes('DO_NOT_SHARE'), 'Sent removed attachment')
    check(!JSON.stringify(await saved()).includes('RAW_SOURCE'), 'Persisted raw source')
    await tab.locator('.coverage summary').click()
    await tab.getByText(/Agent reported implemented.*3 passed/).first().waitFor()
    check(!(await tab.locator('.coverage').innerText()).includes('Verified · user'), 'Report changed user verification')
    await upload('ta_report.md', report)
    await tab.getByText(/duplicate attempts excluded/).waitFor()
    check(await send.isDisabled(), 'Duplicate submission enabled')
    await button('Remove ta_report.md').click()
    await tab.locator('#assistant-input').fill('Reconsider the owner rule')
    await send.click()
    await button('Approve revision').waitFor()
    check(!JSON.stringify(calls[9]).includes('RAW_SOURCE'), 'Resent source')
    await tab.setViewportSize({ width: 320, height: 760 })
    await button('Dark mode').click()
    check(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Mobile assistant overflow')
    await button('Approve revision').click()
    check(await button('Download PROMPTS.md').isDisabled(), 'Allowed stale export')
    const revised = await saved()
    check(revised.prompts.map(s => s.pending).join() === 'correct,replace,review,', 'Incorrect impact')
    check(revised.selected.trace[1].version === 2 && revised.feedback.reports.length === 1, 'Revision or provenance lost')
    await tab.reload()
    await unlock(tab)
    await button('Confirm unaffected').click()
    tab.once('dialog', dialog => dialog.accept())
    await button('Generate corrective prompt').click()
    await tab.getByText('Correct access', { exact: true }).waitFor()
    tab.once('dialog', dialog => dialog.accept())
    await tab.locator('.prompt').nth(1).getByRole('button', { name: 'Regenerate', exact: true }).click()
    await tab.getByText('All prompts ready').waitFor()
    const done = await saved()
    check(done.prompts[0].earlier[0].prompt === 'Save original' && done.prompts[3].result.prompt === 'Theme original', 'Lost history')
    check(calls[10].remediation.corrective && !calls[11].remediation.corrective, 'Incorrect regeneration scope')
    const other = await context.newPage()
    await unlock(other)
    await tab.locator('.assistant > summary').click()
    tab.once('dialog', dialog => dialog.accept())
    await button('Clear feedback').click()
    check(!(await saved()).feedback, 'Feedback retained')
    await other.locator('.checks input').first().check()
    await other.getByText(/another tab/).waitFor()
    check(!(await saved()).feedback, 'Stale tab overwrote saved data')
    check(!errors.length && !replies.length && calls.length === 12, errors.join(', ') || 'Unexpected calls')
    return 'Report, files, provenance, failure, approval, reload, corrections, responsive layout, clearing and tab conflict passed.'
  } finally {
    await context.close()
  }
}
