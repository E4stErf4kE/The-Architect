import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { agentsMarkdown, architectureMarkdown, copyText, promptsMarkdown } from './downloads'
import { RequirementMap } from './RequirementMap'
import type { Blueprint } from '../../lib/llm'
import { requirementsOf, traceDesign, unlinkedBrief, validTrace } from '../../lib/llm/requirements'
import { update, useProject } from '../../store'
import { coverage } from './coverage'
import { reviewPrompt } from './quality'
import { currentPlan, designRevision, mappingIssue, parseChecks, parseStep, planFor, stageIds, type PromptStep } from './format'
import { generateChecks, generatePrompts, recordOutcome, toggleCheck } from './generate'
import { isSavedProject, openProject, projectData } from '../history/projects'
import { decide, review, type Review } from '../discuss/review'

const idea = 'Save notes. Browse offline. Keep team data private. Import CSV.'
const raw: Blueprint = {
  name: 'Notebook', description: 'Team notes', angle: 'Works offline', estimate: 'Two weeks', difficulty: 3,
  mvpFeatures: ['Save notes', 'Browse offline'], optionalFeatures: ['Share a link'],
  dataModel: [{ entity: 'Note', fields: ['id', 'text'] }], techStack: [{ name: 'React', reason: 'Editor' }],
  flowchart: 'flowchart TD\n A["Write"] --> B["Save"]', skillsShown: ['Forms'],
  architecture: { contracts: [
    { kind: 'security', name: 'Teams', rule: 'Isolate each team' },
    { kind: 'constraint', name: 'Answer/platform', rule: 'Platform? — Windows' },
    { kind: 'module', name: 'notes.ts', rule: 'Store notes' },
  ], openQuestions: ['Retention?'], delegated: ['Internal filenames'] },
}
const design = traceDesign({ ...raw, links: [
  { ref: 'mvp:1', related: ['module:notes.ts'] },
  { ref: 'mvp:2', category: 'portability' },
  { ref: 'security:Teams', quote: 'Keep team data private' },
] }, idea)!

afterEach(() => {
  vi.unstubAllGlobals()
  update(useProject.getInitialState(), true)
})

it('derives requirements without duplicating descriptions or formalizing minor details', () => {
  expect(validTrace(design, idea)).toBe(true)
  const rows = requirementsOf(design)
  expect(rows.map(r => r.id)).toEqual(['REQ-001', 'REQ-002', 'REQ-003', 'REQ-004', 'REQ-005', 'REQ-006'])
  expect(rows.map(r => r.origin)).toEqual(['Brief', 'Brief', 'Brief', 'Clarification', 'Design', 'Design'])
  expect(rows.map(r => r.scope)).toEqual(['Required', 'Required', 'Required', 'Required', 'Unresolved', 'Optional'])
  expect(rows[0].related).toEqual(['module:notes.ts'])
  expect(unlinkedBrief(design, idea).join('')).toContain('Import CSV')
  expect(JSON.stringify(design.trace)).not.toContain('Save notes')
  expect(traceDesign({ ...raw, links: [{ ref: 'mvp:1', quote: 'invented' }] }, idea)).toBeUndefined()
  expect(traceDesign({ ...raw, links: [{ ref: 'mvp:3' }] }, idea)).toBeUndefined()
  expect(traceDesign({ ...raw, links: [{ ref: 'mvp:1', related: ['module:unknown'] }] }, idea)).toBeUndefined()
})

it('preserves exact and explicitly revised identities across insertion, reorder, removal and resolution', () => {
  const next = traceDesign({ ...raw, mvpFeatures: ['Import CSV', 'Browse offline', 'Save rich notes', 'Retain 30 days'],
    architecture: { ...raw.architecture, openQuestions: [] }, optionalFeatures: [],
    links: [{ ref: 'mvp:3', id: 'REQ-001' }, { ref: 'mvp:4', id: 'REQ-005' }],
  }, idea, design, 10)!
  expect(next.trace?.map(r => [r.id, r.version])).toEqual([
    ['REQ-011', 1], ['REQ-002', 1], ['REQ-001', 2], ['REQ-005', 2], ['REQ-003', 1], ['REQ-004', 1],
  ])
  expect(designRevision(next)).not.toBe(designRevision(design))
  expect(traceDesign({ ...raw, links: [{ ref: 'mvp:1', id: 'REQ-002' }] }, idea, design)).toBeUndefined()
  expect(traceDesign({ ...raw, links: [{ ref: 'mvp:2', id: 'REQ-999' }] }, idea, design)).toBeUndefined()
  expect(validTrace({ ...design, trace: design.trace!.slice(1) })).toBe(false)
  expect(validTrace(design, 'wrong brief')).toBe(false)
})

const revision = designRevision(design)
const stage = (title: string, covers: number[], uses: string[], dependsOn: number[] = []) =>
  ({ title, goal: title, work: { deliverable: title, covers, uses, dependsOn } })
const first = stage('Setup', [], ['module:notes.ts'])
const write = stage('Write', [1], ['security:Teams', 'constraint:Answer/platform'], [1])
const read = stage('Read', [2], ['security:Teams'], [1, 2])
const steps = [first, write, read]
const planned = steps.map(step => ({ ...step, revision }))
const assigned = ['REQ-001', 'REQ-003', 'REQ-004']
const checks = [
  { kind: 'manual', action: 'Save one note.', expected: 'One note appears.', requirements: ['REQ-001'] },
  { kind: 'automated', action: 'Run isolation tests.', expected: 'Other teams cannot read that note.', requirements: ['REQ-001', 'REQ-003'] },
  { kind: 'build', action: 'Build locally.', expected: 'Exit code 0.', requirements: [] },
]
const lines = checks.map(c => JSON.stringify(c)).join('\n')
function body(index: number, ids = stageIds(steps[index], design)) {
  return JSON.stringify({ step: index + 1, uses: steps[index].work.uses, requirements: ids }) +
    '\nImplement ' + steps[index].title
}
const result = parseStep(body(1) + '\n===CHECKS===\n' + lines, write, 1, assigned)
const withChecks: PromptStep[] = [planned[0], { ...planned[1], result }, planned[2]]
const state = useProject.getState

it('enforces mandatory assignments while permitting foundations and cross-cutting rules', () => {
  expect(planFor(design).parse({ steps })).toEqual({ steps })
  expect(steps.map(step => stageIds(step, design))).toEqual([[], assigned, ['REQ-002', 'REQ-003']])
  for (const invalid of [
    [first, stage('Write', [1], ['security:Teams']), read],
    [first, stage('Write', [1], ['constraint:Answer/platform']), stage('Read', [2], [])],
    [first, write, stage('Read', [2], ['security:Ghost'])],
    [first, write, stage('Read', [2], ['security:Teams', 'security:Teams'])],
    [first, write, stage('Read', [2], [], [3])], [first, write, stage('Read', [3], [])],
  ]) expect(planFor(design).safeParse({ steps: invalid }).success).toBe(false)
  const gap = coverage(design, planned.slice(0, 2))!
  expect(gap.planned).toBe(3)
  expect(gap.rows[1].stages).toEqual([])
  expect(gap.rows[1].status).toBe('Defined')
  expect(currentPlan(planned.slice(0, 2), design)).toBe(false)
})

it('validates writer, check and restored stage references without equating mapping with implementation', () => {
  for (const ids of [[], assigned.slice(1), [...assigned, 'REQ-999'], ['REQ-001', 'REQ-001', 'REQ-004']]) {
    expect(() => parseStep(body(1, ids), write, 1, assigned)).toThrow(/Requirement/)
  }
  for (const bad of [{ requirements: ['REQ-002'] }, { requirements: ['REQ-001', 'REQ-001'] },
    { expected: '' }, { expected: checks[0].action }, { kind: 'invented' }]) {
    const malformed = checks.map((c, i) => JSON.stringify(i ? c : { ...c, ...bad })).join('\n')
    expect(parseChecks(malformed, assigned)).toEqual([])
    expect(parseStep(body(1) + '\n===CHECKS===\n' + malformed, write, 1, assigned)).toMatchObject({ prompt: 'Implement Write', checks: [] })
  }
  const report = coverage(design, withChecks)!
  expect(report).toMatchObject({ total: 4, planned: 4, checked: 2, unresolved: 1 })
  expect(report.rows[0].checks.map(c => c.id)).toEqual(['S2-V1-C1', 'S2-V1-C2'])
  expect(report.rows[2].stages).toEqual([2, 3])
  expect(report.rows[2].status).toBe('Planned')
  expect(report.rows[3].checks).toHaveLength(0)
  expect(coverage(raw, withChecks)).toBeUndefined()
  const stale = structuredClone(withChecks)
  stale[1].revision = 'old'
  expect(mappingIssue(stale, design)).toMatch(/Outdated/)
  expect(coverage(design, stale)?.checked).toBe(0)
  stale[1].revision = revision
  stale[1].result!.receipt!.stage = 1
  expect(mappingIssue(stale, design)).toMatch(/stage/)
  stale[1].result!.receipt!.stage = 2
  stale[1].result!.checks[0].link!.requirements = ['REQ-002']
  expect(mappingIssue(stale, design)).toMatch(/check/)
})

it('requires explicit user evidence for every linked outcome, independently of checklist progress', () => {
  update({ selected: design, prompts: withChecks })
  const status = () => coverage(design, state().prompts)!.rows[0].status
  toggleCheck(1, 0)
  toggleCheck(1, 1)
  expect(status()).toBe('Planned')
  recordOutcome(1, 0, 'reported')
  expect(status()).toBe('Reported implemented · user')
  recordOutcome(1, 1, 'blocked')
  expect(status()).toBe('Blocked · user')
  recordOutcome(1, 0, 'confirmed')
  recordOutcome(1, 1, 'confirmed')
  expect(status()).toBe('Verified · user')
  // Security also belongs to step 3. Its second assignment still has no checks.
  expect(coverage(design, state().prompts)!.rows[2].status).toBe('Planned')
  toggleCheck(1, 0)
  expect(status()).toBe('Planned')
})

it('requires confirmed evidence for each stage of a cross-cutting requirement', () => {
  const more = lines.replaceAll('REQ-001', 'REQ-002')
  const third = parseStep(body(2) + '\n===CHECKS===\n' + more, read, 2, ['REQ-002', 'REQ-003'])
  update({ selected: design, prompts: [...withChecks.slice(0, 2), { ...planned[2], result: third }] })
  const security = () => coverage(design, state().prompts)!.rows[2]
  expect(security().checks.map(check => check.id)).toEqual(['S2-V1-C2', 'S3-V1-C2'])
  toggleCheck(1, 1)
  recordOutcome(1, 1, 'confirmed')
  expect(security().status).toBe('Planned')
  toggleCheck(2, 1)
  recordOutcome(2, 1, 'confirmed')
  expect(security().status).toBe('Verified · user')
})

function mock(...answers: (string | object)[]) {
  const requests: { role: string, content: string }[][] = []
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    requests.push(JSON.parse(String(init.body)).messages)
    const answer = answers.shift()
    if (!answer) throw Error('Unexpected request')
    const content = typeof answer === 'string' ? answer : JSON.stringify(answer)
    return Response.json({ choices: [{ message: { content } }] })
  })
  return requests
}
const snapshot = () => structuredClone({ ...projectData(state()), id: 'notes', updatedAt: 1, step: 3 as const })

it('recovers a missing mandatory reference once, isolates failed regeneration and retains prior evidence', async () => {
  update({ idea, selected: design, model: 'example', key: crypto.randomUUID() })
  const requests = mock({ steps: [first, stage('Write', [1], []), read] }, { steps },
    body(0), body(1) + '\n===CHECKS===\n' + lines, body(2), body(1, []), body(1), lines)
  await generatePrompts()
  expect(requests).toHaveLength(5)
  expect(requests[1].at(-1)?.content).toContain('REQ-004')
  expect(JSON.parse(requests[3][1].content).blueprint.mvpFeatures).toEqual(['Save notes', null])
  expect(JSON.parse(requests[3][1].content).idea).toBeUndefined()
  toggleCheck(1, 0)
  recordOutcome(1, 0, 'confirmed')
  const saved = snapshot()
  expect(isSavedProject(saved)).toBe(true)
  update(openProject(saved))
  await generatePrompts()
  expect(requests).toHaveLength(5)
  await generatePrompts(1)
  expect(state().prompts[1].result?.checks[0].outcome).toBe('confirmed')
  expect(state().prompts[1].error).toContain('Requirement')
  await generatePrompts(1)
  expect(state().prompts[1].earlier?.[0].checks[0].outcome).toBe('confirmed')
  expect(coverage(design, state().prompts)?.checked).toBe(0)
  await generateChecks(1)
  expect(coverage(design, state().prompts)?.rows[0].checks[0].id).toBe('S2-V3-C1')
  expect(isSavedProject(snapshot())).toBe(true)
  const invalid = snapshot()
  invalid.prompts[1].result!.checks[0].link!.requirements = ['REQ-999']
  expect(isSavedProject(invalid)).toBe(false)
  expect(requests).toHaveLength(8)
})

it('archives a plan under its own blueprint on Apply and Undo and never reuses a retired ID', async () => {
  update({ idea, selected: design, model: 'example', key: crypto.randomUUID(), step: 2, prompts: withChecks })
  const reply = { reply: 'Revise', impact: 'New import', verdict: 'alternative', proposal: {
    ...raw, mvpFeatures: ['Write a rich note', 'Browse offline', 'Import CSV'], links: [{ ref: 'mvp:1', id: 'REQ-001' }],
  } }
  mock(reply, reply)
  const { messages } = await review(design, [], idea)
  update({ messages })
  await decide(messages[0] as Review, 'applied')
  expect(state().prompts).toEqual([])
  const revised = state().selected!
  expect(revised.trace?.[0]).toMatchObject({ id: 'REQ-001', version: 2 })
  expect(revised.trace?.[2].id).toBe('REQ-007')
  const saved = snapshot()
  expect(isSavedProject(saved)).toBe(true)
  update(openProject(saved))
  const entry = state().messages[0] as Review
  expect(entry.beforePlan).toEqual(withChecks)
  const newPlan = [{ ...stage('Everything', [1, 2, 3], write.work.uses), revision: designRevision(revised) }]
  update({ prompts: newPlan })
  decide(entry, 'undone')
  expect((state().messages[0] as Review).afterPlan).toEqual(newPlan)
  expect(state().selected?.trace).toEqual(design.trace)
  expect(isSavedProject(snapshot())).toBe(true)
  const next = await review(state().selected!, state().messages, idea)
  expect((next.messages.at(-1) as Review).proposal?.trace?.[2].id).toBe('REQ-008')
  mock({ steps }, body(0), body(1) + '\n===CHECKS===\n' + lines, body(2))
  await generatePrompts()
  expect(coverage(design, state().prompts)?.rows[0].checks[0].id).toBe('S2-V2-C1')
})

it('derives current mappings, evidence labels and missing checks consistently across UI, copy and artifacts', () => {
  const complete = withChecks.map((step, i) => step.result ? step : {
    ...step, result: parseStep(body(i), step, i, stageIds(step, design)),
  })
  update({ idea, selected: design, prompts: complete })
  toggleCheck(1, 1)
  recordOutcome(1, 1, 'reported')
  const { prompts } = state()
  const files = [agentsMarkdown(design), architectureMarkdown(design), promptsMarkdown(prompts, design), copyText(prompts, 1, design)]
  for (const text of files) {
    expect(text).toContain(revision)
    expect(text).toContain('REQ-003')
  }
  expect(files[0]).toContain('blockers and deviations')
  expect(files[1]).toContain('REQ-005 · v1 · Unresolved')
  expect(files[1]).toContain('Related rules — module:notes.ts')
  expect(files[2]).toContain('REQ-002 · v1 · Planned · Steps 3 · Checks missing')
  expect(files[2]).toContain('Reported implemented · user')
  for (const file of files.slice(2)) {
    expect(file).toContain('S2-V1-C2')
    expect(file).toContain('Other teams cannot read that note.')
    expect(file).toContain('Assigned requirements — REQ-001, REQ-003, REQ-004')
  }
  const html = renderToStaticMarkup(<RequirementMap selected={design} prompts={prompts} idea={idea}/>)
  for (const text of ['Planning 4/4', 'Check mapping 2/4', 'href="#prompt-2"', 'href="#S2-V1-C2"',
    'Missing check', 'Import CSV', 'Reported implemented · user']) expect(html).toContain(text)
  expect(html).not.toContain('Verified · user')
  update({ selected: raw })
  expect(renderToStaticMarkup(<RequirementMap selected={raw} prompts={[]} idea={idea}/>)).toContain('unavailable')
  expect(architectureMarkdown(raw)).not.toContain('REQ-001')
})

it('contains hostile requirement and verification text and refuses stale artifacts', () => {
  const bad = '<img src=x onerror=alert(1)>'
  const hostile = traceDesign({ ...raw, mvpFeatures: [bad, 'Browse offline'] }, idea)!
  update({ selected: hostile })
  expect(renderToStaticMarkup(<RequirementMap selected={hostile} idea={idea}/>)).not.toContain('<img')
  expect(architectureMarkdown(hostile)).toContain(bad)
  expect(copyText(withChecks, 1, hostile)).toBe('')
  expect(() => promptsMarkdown(withChecks, hostile)).toThrow(/different design/)
  const warning = structuredClone(withChecks[1])
  warning.result!.checks[0].link!.expected = 'Deploy the app to a public service.'
  expect(reviewPrompt(warning, 1, 3, design).deploy).toBe(true)
  warning.result!.prompt = 'Work on REQ-999 instead.'
  expect(reviewPrompt(warning, 1, 3, design).notes).toContainEqual(expect.stringContaining('outside this step'))
})

it('requires an explicit retirement for dropped IDs and rejects invented clarification provenance', async () => {
  update({ selected: design, idea, key: crypto.randomUUID(), model: 'demo' })
  const reply = { verdict: 'caution', reply: 'Remove the optional theme.', impact: 'Scope' }
  const proposal = { ...raw, optionalFeatures: [] }
  const requests = mock({ ...reply, proposal }, { ...reply, proposal: { ...proposal, removed: ['REQ-006'] } })
  const { messages } = await review(design, [], idea)
  expect(requests[1].at(-1)?.content).toContain('REQ-006')
  expect((messages[0] as Review).proposal?.trace?.map(r => r.id)).not.toContain('REQ-006')
  expect(state().selected).toBe(design)
  const forged = { ...reply, proposal: { ...raw, architecture: { ...raw.architecture, contracts: [
    ...raw.architecture!.contracts!, { kind: 'constraint', name: 'Answer/fake', rule: 'Invented' },
  ] } } }
  mock(forged, forged)
  await expect(review(design, [], idea)).rejects.toThrow(/invalid response/i)
})
