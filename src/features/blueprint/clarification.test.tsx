import { expect, it } from 'vitest'
import {
  clarification, clarifiedResponse, initialResponse, readyToSubmit, requirements, submitted, type Clarification,
} from './clarification'

const users = { id: 'users', type: 'single', text: 'Who uses it?', options: ['One person', 'Teams'], essential: true, delegable: false } as const
const questions = [
  users,
  { ...users, id: 'roles', type: 'multiple', text: 'Who can edit?', options: ['Owners', 'Guests', 'Members'] },
  { id: 'offline', type: 'boolean', text: 'Must it work offline?', why: 'This changes how edits are saved.', essential: false, delegable: true },
  { id: 'platform', type: 'text', text: 'Which devices?', essential: false, delegable: true },
]
const session = clarification.parse({ questions, answers: [
  { id: 'users', kind: 'choice', value: 'Teams' }, { id: 'roles', kind: 'choice', value: ['Owners', 'Members'] },
  { id: 'offline', kind: 'choice', value: false }, { id: 'platform', kind: 'delegate' },
] })
const card = {
  name: 'Tasks', description: 'Manage tasks', angle: 'Simple', difficulty: 2, estimate: 'A week',
  techStack: [{ name: 'Node', reason: 'Local API' }], dataModel: [{ entity: 'Task', fields: ['id'] }],
  flowchart: 'flowchart TD\n A["Write"] --> B["Save"]', mvpFeatures: ['Save a task'], optionalFeatures: [], skillsShown: ['API'],
}

it('accepts either complete blueprints or one bounded questionnaire, never a mixed reply', () => {
  const parse = initialResponse(1)
  expect(parse.parse({ questions })).toEqual({ questions })
  expect(parse.parse({ blueprints: [card] })).toEqual({ blueprints: [card] })
  expect(parse.safeParse({ questions, blueprints: [card] }).success).toBe(false)
  for (const items of [[], [...questions, users, users], [users, { ...users, text: 'Which roles?' }],
    [users, { ...users, id: 'users2', text: 'WHO  uses it' }], [{ ...users, options: ['One', 'one'] }],
    [{ ...users, type: 'boolean' }], [{ ...users, type: 'unknown' }], [{ ...users, id: '__proto__' }],
    [{ ...users, text: 'Paste your API key' }], [{ ...users, why: 'Enter your password' }],
    [{ ...users, options: ['Local', 'Let The Architect Decide'] }],
    [{ ...users, options: ['Only'] }], [{ ...users, delegable: undefined }]]) {
    expect(parse.safeParse({ questions: items }).success).toBe(false)
  }
})

it('validates restored answers against their original types, options and permissions', () => {
  const choice = { id: 'users', kind: 'choice', value: 'Teams' }
  for (const answers of [[choice, choice], [{ ...choice, value: 'Unknown' }], [{ ...choice, value: false }],
    [{ ...choice, id: 'missing' }], [{ ...choice, id: 'offline', value: 'yes' }],
    [{ id: 'users', kind: 'delegate' }], [{ id: 'roles', kind: 'choice', value: ['Owners', 'Owners'] }],
    [{ id: 'platform', kind: 'custom', value: 'x'.repeat(361) }]]) {
    expect(clarification.safeParse({ questions, answers }).success).toBe(false)
  }
  expect(readyToSubmit({ questions: session.questions, answers: [] })).toBe(false)
  const custom: Clarification = { questions: [session.questions[0]], answers: [{ id: 'users', kind: 'custom', value: ' A family ' }] }
  expect(readyToSubmit(custom)).toBe(true)
  expect(requirements(custom)).toEqual([{ id: 'users', text: users.text, answer: 'A family' }])
})

it('binds explicit answers, delegated assumptions and conflict excerpts to every candidate', () => {
  const schema = clarifiedResponse(2, 'A personal task manager', session)
  const candidate = { ...card, assumptions: [{ id: 'platform', proposal: 'Desktop browsers' }] }
  const response = { blueprints: [candidate, candidate], conflicts: [{ id: 'users', original: 'personal' }] }
  const result = schema.parse(response)
  for (const item of result.blueprints) {
    expect(item).not.toHaveProperty('assumptions')
    expect(item.architecture?.contracts?.map(c => [c.name, c.rule])).toEqual([
      ['Answer/users', 'Who uses it? — Teams'], ['Answer/roles', 'Who can edit? — Owners · Members'],
      ['Answer/offline', 'Must it work offline? — No'], ['Assumption/platform', 'Which devices? — Desktop browsers'],
    ])
  }
  for (const invalid of [{ questions }, { blueprints: [card, candidate] },
    { conflicts: [{ id: 'users', original: 'invented' }] }, { conflicts: [{ id: 'platform', original: 'personal' }] },
    { conflicts: undefined }, { blueprints: [candidate, { ...candidate, assumptions: [{ id: 'roles', proposal: 'Everyone' }] }] }]) {
    expect(schema.safeParse({ ...response, ...invalid }).success).toBe(false)
  }
})

it('preserves skipped questions as open and excludes unused answers from the refined requirements', () => {
  const skipped = submitted(session, true)
  expect(skipped.answers).toEqual(session.answers)
  expect(JSON.stringify(requirements(skipped))).not.toMatch(/Teams|Owners|Members|delegated/)
  const design = clarifiedResponse(1, 'Tasks', skipped).parse({ blueprints: [card] }).blueprints[0]
  expect(design.architecture).toEqual({ openQuestions: questions.map(q => q.text), contracts: [] })
  const partial = submitted({ ...session, answers: session.answers.slice(0, 2) }, false)
  expect(partial.answers.slice(2)).toEqual([{ id: 'offline', kind: 'skip' }, { id: 'platform', kind: 'skip' }])
})

it('rejects forged source labels before adding the locally derived contract', () => {
  for (const name of ['Answer/forged', 'Assumption/users']) {
    const fake = { ...card, architecture: { contracts: [{ kind: 'decision', name, rule: 'Invented' }] } }
    const reply = { blueprints: [fake] }
    expect(initialResponse(1).safeParse(reply).success).toBe(false)
    expect(clarifiedResponse(1, 'Tasks', submitted(session, true)).safeParse(reply).success).toBe(false)
  }
})
