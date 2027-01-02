import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import type { Blueprint } from '../../lib/llm'
import { update, useProject } from '../../store'
import { isSavedProject, openProject, projectData } from '../history/projects'
import { agentsMarkdown, architectureMarkdown, canExport, copyText, promptsMarkdown, setupContext } from './downloads'
import { designRevision, parseStep, planFor } from './format'
import { generateChecks, generatePrompts, toggleCheck } from './generate'
import { reviewPrompt } from './quality'

const selected: Blueprint = {
  name: 'Tasks', description: 'Track team tasks', angle: 'Tenant isolation',
  flowchart: 'flowchart TD\n A --> B', difficulty: 2, estimate: 'Week', skillsShown: ['SQL'],
  techStack: [{ name: 'SQLite', reason: 'Local file' }], mvpFeatures: ['Create a task', 'Read a task'],
  optionalFeatures: ['Email reminders'], dataModel: [{ entity: 'Task', fields: ['id', 'title', 'teamId'] }],
  architecture: {
    contracts: [
      { kind: 'module', name: 'src/store', rule: 'Own migrations and scope Task rows by teamId.' },
      { kind: 'interface', name: 'POST /tasks', rule: 'Accept title, return Task or 400.' },
      { kind: 'security', name: 'Session cookie', rule: 'Reject nonmembers before reading.' },
      { kind: 'config', name: 'TASK_DB', rule: 'Use a writable local database path.' },
      { kind: 'test', name: 'Isolation', rule: 'Test two teams. Expect cross-team denial.' },
    ],
    openQuestions: ['Maximum title length?'], delegated: ['Private helper names'],
  },
}
const store = ['stack:SQLite', 'entity:Task', 'field:Task.teamId', 'module:src/store', 'config:TASK_DB']
const api = ['interface:POST /tasks', 'security:Session cookie', 'field:Task.title']
const steps = [
  { title: 'Store', goal: 'Initialize an empty workspace', provides: 'src/store exports insertTask',
    work: { dependsOn: [], covers: [], uses: store, deliverable: 'Migration for Task' } },
  { title: 'API', goal: 'Write and read scoped tasks', work: {
    dependsOn: [1], covers: [1, 2], uses: api, deliverable: 'Local task endpoints with authorization tests',
  } },
]
const body = (n: number, uses: string[], prompt: string) => JSON.stringify({ step: n, uses }) + '\n' + prompt
const reply = (content: string) => Response.json({ choices: [{ message: { content } }] })
const state = useProject.getState
afterEach(() => {
  vi.unstubAllGlobals()
  update(useProject.getInitialState(), true)
})

it.each([
  { dependsOn: [0] }, { dependsOn: [1, 1] }, { dependsOn: [2] }, { dependsOn: [3] },
  { dependsOn: [1.5] }, { covers: [1] }, { covers: [1, 2, 3] }, { deliverable: ' ' },
  { uses: ['stack:Postgres'] }, { uses: ['entity:Todo'] }, { uses: ['field:Task.name'] },
  { uses: ['module:src/api'] }, { uses: ['interface:POST /todos'] }, { uses: ['config:DB_URL'] },
  { uses: ['security:JWT'] }, { uses: ['stack:SQLite', 'stack:SQLite'] },
])('rejects a malformed or inconsistent plan %o', change => {
  const step = { ...steps[1], work: { ...steps[1].work, ...change } }
  expect(planFor(selected).safeParse({ steps: [steps[0], step] }).success).toBe(false)
})

it('requires a body and exactly the expected structured references for this writer', () => {
  for (const answer of ['Missing header', body(1, api, 'Wrong step'), body(2, api, ''),
    body(2, [], 'Missing'), body(2, [...api, 'stack:Other'], 'Extra'), body(2, [...api, ...api], 'Duplicate')]) {
    expect(() => parseStep(answer, steps[1], 1)).toThrow()
  }
  expect(parseStep(body(2, [...api].reverse(), 'Implement scoped reads.'), steps[1], 1).prompt)
    .toBe('Implement scoped reads.')
})

it('corrects a bad plan once, isolates an invalid writer and retains the good step through recovery', async () => {
  const first = 'Initialize src/store using TASK_DB. Do not copy this paragraph.'
  const second = 'Test POST /tasks. Confirm nonmembers cannot read another team.'
  const fetch = vi.fn()
    .mockResolvedValueOnce(reply(JSON.stringify({ steps: [steps[1]] })))
    .mockResolvedValueOnce(reply(JSON.stringify({ steps })))
    .mockResolvedValueOnce(reply(body(1, store, first + '\n===CHECKS===\na\nb\nc')))
    .mockResolvedValueOnce(reply(body(2, ['interface:POST /todos'], 'Conflicting step')))
    .mockResolvedValueOnce(reply(body(2, api, second)))
    .mockResolvedValueOnce(reply('Post a blank title. Expect 400.\nSign out. Expect denial.\nRead own task. Expect its title.'))
    .mockResolvedValueOnce(reply(body(1, api, 'Wrong step')))
  vi.stubGlobal('fetch', fetch)
  update({ selected, idea: 'Private tasks', model: 'test', key: crypto.randomUUID() })
  await generatePrompts()
  expect(fetch).toHaveBeenCalledTimes(4)
  expect(state().prompts[1].error).toMatch(/References differ/)
  expect(state().prompts[1].result).toBeUndefined()
  toggleCheck(0, 1)
  const saved = structuredClone({ ...projectData(state()), id: 'test', updatedAt: 1, step: 3 as const })
  expect(isSavedProject(saved)).toBe(true)
  expect(isSavedProject({ ...saved, selected: { ...selected, angle: 'Different' } })).toBe(false)
  expect(isSavedProject({ ...saved, prompts: [...saved.prompts].reverse() })).toBe(false)
  expect(designRevision({ ...selected, flowchart: 'flowchart TD' })).toBe(designRevision(selected))
  update(openProject(saved))
  await generatePrompts()
  await generateChecks(1)
  await generatePrompts(1)
  expect(fetch).toHaveBeenCalledTimes(7)
  expect(state().prompts[0].result?.checks[1].done).toBe(true)
  expect(state().prompts[1].result?.prompt).toBe(second)
  expect(state().prompts[1].result?.checks).toHaveLength(3)
  expect(state().prompts[1].error).toMatch(/Invalid step/)
  const contexts = fetch.mock.calls.map(([, req]) => JSON.parse(JSON.parse(req.body).messages[1].content))
  for (const context of contexts) {
    expect(context.blueprint?.architecture ?? context.architecture).toEqual(selected.architecture)
    expect(JSON.stringify(context)).not.toContain(first)
  }
  expect(contexts[3]).toEqual(contexts[4])
  expect(contexts[4]).toEqual(contexts[6])
  expect(contexts[5].dependencies).toEqual([{ number: 1, title: 'Store', provides: steps[0].provides,
    deliverable: steps[0].work.deliverable }])
})

it('derives aligned, inert design files, scoped copies and Markdown without model calls', () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const revision = designRevision(selected)
  const prompts = steps.map(step => ({ ...step, revision, result: { prompt: 'Inspect behavior.', checks: [] } }))
  const architecture = architectureMarkdown(selected)
  const agents = agentsMarkdown(selected)
  const output = promptsMarkdown(prompts, selected)
  const copy = copyText(prompts, 1, selected)
  for (const text of [agents, architecture, output, copy]) {
    expect(text).toContain(revision)
    expect(text).toContain('SQLite')
    expect(text).toContain('Tasks')
    expect(canExport(text)).toBe(true)
  }
  expect(architecture).toBe(architectureMarkdown(structuredClone(selected)))
  for (const contract of selected.architecture!.contracts!) {
    expect(architecture).toContain(contract.name)
    expect(architecture).toContain(contract.rule)
  }
  expect(architecture).toContain('Open questions')
  expect(architecture).toContain('Delegated details')
  expect(architecture).not.toContain('Inspect behavior.')
  expect(agents).toContain('inspect the repository')
  expect(agents).toContain('src/store')
  expect(agents).toContain('Session cookie')
  expect(agents).toContain('ARCHITECTURE.md')
  expect(agents).not.toContain('insertTask')
  for (const text of [copy, output]) {
    expect(text).toContain('Requires step 1')
    expect(text).toContain('Local task endpoints')
    expect(text).toContain('insertTask')
    expect(text).toContain('POST /tasks')
    expect(text).toContain('Inspect behavior.')
  }
  expect(() => promptsMarkdown([], selected)).toThrow()
  const changed = { ...selected, name: 'Other project' }
  expect(() => promptsMarkdown(prompts, changed)).toThrow(/design/)
  expect(copyText(prompts, 1, changed)).toBe('')
  expect(fetch).not.toHaveBeenCalled()
})

it('keeps long requirements intact for setup and architecture but limits the agent summary', () => {
  const feature = 'Work locally. '.repeat(220) + 'Critical ending.'
  const design = { ...selected, mvpFeatures: [feature] }
  expect(architectureMarkdown(design)).toContain(feature)
  expect(agentsMarkdown(design)).not.toContain(feature)
  expect(setupContext(design).blueprint?.mvpFeatures).toEqual([feature])
  const legacy = { ...selected, architecture: undefined, flowchart: '' }
  expect(architectureMarkdown(legacy)).not.toMatch(/Mermaid|Technical contracts|## Open questions/)
  expect(architectureMarkdown({ ...legacy, angle: 'Plain\n```\n# Injected' })).not.toContain('\n# Injected')
})

it.each([
  'API_KEY=synthetic-sample', 'access_token="temporary_sample"',
  'Authorization: Bearer sample.header.value', 'https://demo:example@localhost',
  '-----BEGIN PRIVATE KEY-----', 'sk-' + 'synthetic'.repeat(3),
])('blocks likely credentials before any download or clipboard write %#', secret => {
  const design = { ...selected, description: secret }
  const prompt = { title: 'Example', goal: 'Test', result: { prompt: 'Inspect the project.', checks: [] } }
  expect(canExport(architectureMarkdown(design))).toBe(false)
  expect(canExport(agentsMarkdown(design))).toBe(false)
  expect(canExport(promptsMarkdown([prompt], design))).toBe(false)
  expect(canExport(copyText([{ ...prompt, goal: secret }], 0, design))).toBe(false)
  expect(state().error).not.toContain(secret)
})

it('permits safe configuration guidance without exporting credential settings', () => {
  expect(canExport('Use API_KEY=<placeholder> and set SESSION_TOKEN=${SESSION_TOKEN}.')).toBe(true)
  expect(canExport('Support Basic authentication. The schema has token: string.')).toBe(true)
  const key = 'private*key'
  update({ key })
  const result = { prompt: 'Inspect configuration.', checks: [{ text: key, done: false }] }
  expect(canExport(promptsMarkdown([{ ...steps[0], work: undefined, result }], selected))).toBe(false)
  expect(canExport(architectureMarkdown({ ...selected, description: key }))).toBe(false)
})

it('checks repository instructions against the supported local routes and development workflow', () => {
  const instructions = readFileSync('AGENTS.md', 'utf8')
  for (const term of ['9router', '127.0.0.1:4173', 'http://localhost:20128/v1', 'x-api-key', 'IndexedDB',
    'ChatGPT', '/api/chatgpt/', 'PKCE', 'credentials.json', 'plaintext', 'npm ci', 'npm test',
    'npm run dev', 'npm run build', 'npm start', 'LOCAL_SCOPE', 'generated AGENTS.md']) {
    expect(instructions).toContain(term)
  }
  expect(instructions).not.toMatch(/browser-only|No app backend|Call only/i)
})

it('marks an invalid optional interface and prose missing contract names for nonblocking review', () => {
  const invalid = { ...steps[0], provides: { name: 'secret' } }
  const parsed = planFor(selected).parse({ steps: [invalid, steps[1]] }).steps[0]
  const item = { ...parsed, result: { prompt: 'Verify that saving works.', checks: [] } }
  const { notes } = reviewPrompt(item, 0, 2, selected)
  expect(notes.join(' ')).toMatch(/unusable interface hint/)
  expect(notes.join(' ')).toMatch(/configuration names/)
  expect(JSON.stringify(parsed)).not.toContain('secret')
  expect(planFor(selected).safeParse({ steps: [steps[0], { ...steps[1], provides: steps[0].provides }] }).success)
    .toBe(false)
})

it('ignores provider failures from a superseded project without touching its replacement', async () => {
  let fail!: (reason: Error) => void
  vi.stubGlobal('fetch', () => new Promise((_, reject) => { fail = reject }))
  update({ selected, prompts: [{ title: 'Old', goal: 'Old task' }], model: 'test', key: crypto.randomUUID() })
  const pending = generatePrompts()
  const other = { controller: new AbortController() }
  const prompts = [{ title: 'New', goal: 'New task' }]
  update({ selected: { ...selected, name: 'Different' }, prompts, generation: other, busy: 'New request' })
  fail(new Error('Offline'))
  await pending
  expect(state().prompts).toBe(prompts)
  expect(state().generation).toBe(other)
  expect(state().busy).toBe('New request')
})
