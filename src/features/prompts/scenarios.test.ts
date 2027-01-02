import { afterEach, describe, expect, it, vi } from 'vitest'
import { chatJSON, proposalsFor, type Message } from '../../lib/llm'
import { hasDeploymentCommand, LOCAL_SCOPE } from '../../lib/llm/scope'
import { update, useProject } from '../../store'
import { blueprintMessages } from '../blueprint/prompt'
import { checkFlowchart } from '../blueprint/repairFlowchart'
import { decide, review, type Review } from '../discuss/review'
import { isSavedProject, openProject, projectData } from '../history/projects'
import { agentsMarkdown, architectureMarkdown, canExport, copyText, promptsMarkdown } from './downloads'
import { generateChecks, generatePrompts, toggleCheck } from './generate'

// Controlled replies test data propagation and export fidelity. They do not score a model.
const scenarios = [
  {
    name: 'Static portfolio', idea: 'Show three accessible projects without a backend.',
    stack: 'HTML and CSS', entity: 'Project', fields: ['title', 'link'],
    setup: 'Use relative paths and local assets with no build tool.',
    decision: 'Use semantic project links and visible keyboard focus.',
    checks: ['Open index.html offline. Expect three projects.', 'Tab through links. Expect visible focus.',
      'Move the folder. Expect the same styles.'],
  },
  {
    name: 'Offline notes', idea: 'Write and reopen private notes without connectivity.',
    stack: 'IndexedDB', entity: 'Note', fields: ['id', 'body'],
    setup: 'Use a stable local origin and version the browser database.',
    decision: 'Cache the shell and commit edits locally without network sync.',
    checks: ['Disconnect after first load. Expect the editor to reopen.', 'Save offline. Expect one note after reload.',
      'Open a fresh profile. Expect an empty list.'],
  },
  {
    name: 'Full-stack tasks', idea: 'Create tasks in a web UI and save them through an API.',
    stack: 'React, Node and SQLite', entity: 'Task', fields: ['id', 'title'],
    setup: 'Document Node versions, lock dependencies and configure the service URL and database path.',
    decision: 'Migrate the local database before accepting validated task writes.',
    checks: ['Migrate an empty database. Expect the task table.', 'Submit a blank title. Expect HTTP 400.',
      'Restart the API. Expect a previously created task to remain.'],
  },
  {
    name: 'E-commerce', idea: 'Check out a cart against limited stock using simulated payments.',
    stack: 'Django and PostgreSQL', entity: 'Order', fields: ['id', 'requestId'],
    setup: 'Pin Python dependencies, initialize a test database and use a fake payment adapter.',
    decision: 'Reserve stock atomically and make checkout idempotent.',
    checks: ['Retry one checkout ID. Expect a single order.', 'Race for the last item. Expect one successful sale.',
      'Decline a simulated payment. Expect unchanged stock.'],
  },
  {
    name: 'Multi-user SaaS', idea: 'Keep team documents isolated between tenants.',
    stack: 'Rails and PostgreSQL', entity: 'Document', fields: ['tenantId', 'id'],
    setup: 'Use local test users, pinned Ruby dependencies and migrated fixtures for two teams.',
    decision: 'Require authentication and check tenant membership on each document request.',
    checks: ['Read a team document as a member. Expect success.', 'Use a second team account. Expect denial.',
      'Sign out and attempt a write. Expect no change.'],
  },
  {
    name: 'Desktop', idea: 'Edit a local document on Windows without a server.',
    stack: 'Rust and egui', entity: 'Document', fields: ['path', 'text'],
    setup: 'Pin the Rust toolchain and use the committed lockfile.',
    decision: 'Save to user-selected paths and verify a local release package.',
    checks: ['Launch the package offline. Expect an editor.', 'Save to a path with spaces. Expect a readable file.',
      'Cancel the save dialog. Expect no overwritten file.'],
  },
  {
    name: 'CLI', idea: 'Convert CSV to JSON through standard streams.',
    stack: 'Python standard library', entity: 'Row', fields: ['value'],
    setup: 'Document the supported Python interpreter and invocation from any working directory.',
    decision: 'Keep JSON on stdout and send failures to stderr with nonzero exit status.',
    checks: ['Pipe valid CSV. Expect JSON on stdout.', 'Pass malformed input. Expect nonzero exit with a diagnostic.',
      'Run from a different directory. Expect identical output.'],
  },
  {
    name: 'API only', idea: 'Serve authenticated inventory reads without a web UI.',
    stack: 'Go net/http', entity: 'Item', fields: ['sku', 'quantity'],
    setup: 'Pin Go modules and supply a safe example for the bind address and test credential.',
    decision: 'Require a bearer token and exclude credentials from logs.',
    checks: ['Omit the token. Expect HTTP 401.', 'Read a known SKU with test credentials. Expect HTTP 200.',
      'Change the configured port. Expect the same response on that port.'],
  },
]

afterEach(() => {
  vi.unstubAllGlobals()
  update(useProject.getInitialState(), true)
})

describe.each(['9router', 'ChatGPT'])('%s simulated workflow', provider => {
  it.each(scenarios)('$name preserves requirements, approved decisions and manual checks', async scenario => {
    const { name, idea, stack, entity, fields, setup, decision, checks } = scenario
    const chatgpt = provider === 'ChatGPT' ? {
      id: crypto.randomUUID(), label: 'Test', slug: 'test', display_name: 'Test',
    } : undefined
    update({ idea, chatgpt, model: 'test', key: chatgpt ? '' : crypto.randomUUID(), step: 2 })
    const card = {
      name, description: idea, angle: setup, techStack: [{ name: stack, reason: setup }],
      dataModel: [{ entity, fields }], mvpFeatures: [idea], optionalFeatures: [], skillsShown: ['Testing'],
      estimate: 'One week', difficulty: 2, flowchart: 'flowchart TD\n A["Input"] --> B["Output"]',
    }
    const approved = { ...card, mvpFeatures: [idea, decision] }
    const steps = [
      { title: 'Setup', goal: setup }, { title: 'Implement', goal: decision, provides: entity + '(' + fields.join(', ') + ')' },
      { title: 'README', goal: 'Verify a clean setup, applicable builds and known limitations.' },
    ].map((item, i) => ({
      ...item, work: {
        deliverable: [stack + ' setup', entity + ' behavior', 'README.md'][i],
        dependsOn: i ? [i] : [], covers: i === 1 ? [1, 2] : [],
        uses: i === 1 ? ['entity:' + entity, 'field:' + entity + '.' + fields[0]] : ['stack:' + stack],
      },
    }))
    const header = (i: number) => JSON.stringify({ step: i + 1, uses: steps[i].work.uses }) + '\n'
    const replies = [
      JSON.stringify({ blueprints: [card, { ...card, angle: 'Unused alternative' }] }),
      JSON.stringify({ reply: 'Review only', verdict: 'caution', impact: 'Scope', proposal: approved }),
      JSON.stringify({ steps }),
      header(0) + 'Create AGENTS.md. ' + setup + '\n===CHECKS===\nRead AGENTS.md. Expect local scope.\nCheck setup. Expect ' + stack +
        '.\nReview tracked files. Expect no secrets.',
      header(1) + decision,
      header(2) + 'Write the README. ' + steps[2].goal + '\n===CHECKS===\nRepeat setup. Expect success.\n' +
        'Run documented tests. Expect passing results.\nRead limitations. Expect development assumptions.',
      checks.join('\n'),
    ]
    const requests: Message[][] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      requests.push(JSON.parse(String(init.body)).messages)
      expect(url).toBe(chatgpt ? '/api/chatgpt/chat' : 'http://localhost:20128/v1/chat/completions')
      const content = replies.shift()
      return Response.json(chatgpt ? { text: content } : { choices: [{ finish_reason: 'stop', message: { content } }] })
    })

    const { blueprints } = await chatJSON(blueprintMessages(idea, 'Intermediate', ['Testing'], 2), proposalsFor(2))
    const selected = await checkFlowchart(blueprints[0], new AbortController().signal)
    const { messages } = await review(selected, [], idea)
    update({ selected, options: blueprints, messages })
    await decide(messages[0] as Review, 'applied')
    await generatePrompts()
    const saved = structuredClone({ ...projectData(useProject.getState()), id: 'case', step: 3 as const, updatedAt: 1 })
    expect(isSavedProject(saved)).toBe(true)
    update(openProject(saved))
    await generatePrompts()
    await generateChecks(1)
    toggleCheck(1, 0)

    if (provider === '9router' && process.env.ARCHITECT_METRICS) {
      const sizes = requests.map(messages => messages.reduce((sum, m) => sum + m.content.length, 0))
      console.info(name, sizes.join('/'), sizes.reduce((sum, size) => sum + size, 0))
    }
    expect(requests).toHaveLength(7)
    const inputs = requests.map(([system, user]) => {
      expect(system.role).toBe('system')
      expect(system.content.endsWith(LOCAL_SCOPE)).toBe(true)
      expect(system.content).not.toContain(idea)
      return JSON.parse(user.content)
    })
    expect(inputs[0]).toEqual({ idea, level: 'Intermediate', targetSkills: ['Testing'] })
    expect(inputs[1]).toEqual({ idea, blueprint: card })
    for (const input of inputs.slice(2, 6)) {
      expect(input.idea).toBe(idea)
      if (input.stepNumber === 1) expect(input.agents).toBe(agentsMarkdown(approved))
      else expect(input.blueprint).toEqual(approved)
      expect(JSON.stringify(input)).not.toMatch(/Unused alternative|Review only/)
    }
    for (const input of inputs.slice(3, 6)) {
      expect(input.plan.steps).toEqual(steps.map((step, i) => i === input.stepNumber - 1 ? step :
        { title: step.title, provides: step.provides, deliverable: step.work.deliverable }))
    }
    expect(inputs.slice(3, 6).map(input => input.plan.steps[input.stepNumber - 1])).toEqual(steps)
    expect(inputs[3].agents).toContain(decision)
    expect(inputs[3].agents).toContain(stack)
    expect(inputs[3].agents).toContain(entity + ' (' + fields.join(', ') + ')')
    expect(inputs[3].agents).not.toContain(steps[1].provides)
    expect(inputs[6]).toMatchObject({ blueprint: { mvpFeatures: [idea, decision], techStack: card.techStack,
      dataModel: card.dataModel }, step: steps[1], prompt: decision })
    const { prompts } = useProject.getState()
    const output = promptsMarkdown(prompts, approved)
    const copy = copyText(prompts, 1, approved)
    const last = copyText(prompts, 2, approved)
    expect(last).toContain(steps[1].provides)
    expect(last).toContain('Requires step 2')
    expect(copy).toContain('Requires step 1')
    expect(copy).toContain(steps[1].work.deliverable)
    expect(copy).toContain('field:' + entity + '.' + fields[0])
    const architecture = architectureMarkdown(saved.selected!)
    for (const text of [inputs[3].agents, architecture, output, copy]) {
      for (const expected of [stack, idea, decision, entity, prompts[0].revision!]) expect(text).toContain(expected)
      expect(text).not.toMatch(/Unused alternative|Review only/)
      expect(canExport(text)).toBe(true)
    }
    expect(architecture).toContain(setup)
    expect(architecture).toContain(approved.flowchart)
    expect(architecture).not.toContain(steps[1].provides)
    expect(architecture).not.toMatch(/## Technical contracts|## Open questions|## Delegated details/)
    expect(prompts[1].result?.checks.map(check => check.text)).toEqual(checks)
    for (const check of checks) expect(check).toMatch(/\. Expect .+\.$/)
    expect(output).toContain('## Approved architecture')
    expect(output).toContain('**Planned interface**')
    expect(output).toContain(stack)
    expect(output).toContain(setup)
    expect(output).toContain(decision)
    expect(output).toContain(steps[2].goal)
    expect(output).toContain('- [x] ' + checks[0])
    for (const check of checks.slice(1)) expect(output).toContain('- [ ] ' + check)
    expect(output).not.toMatch(/Unused alternative|Review only|Kubernetes|Docker/)
    expect(hasDeploymentCommand(output)).toBe(false)
  })
})
