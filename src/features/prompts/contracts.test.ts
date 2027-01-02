import { afterEach, expect, it, vi } from 'vitest'
import type { Blueprint } from '../../lib/llm'
import { update, useProject } from '../../store'
import { isSavedProject, openProject, projectData } from '../history/projects'
import { designRevision, parseStep, planFor } from './format'
import { generateChecks, generatePrompts, toggleCheck } from './generate'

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
