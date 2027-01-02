import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Message } from '../../lib/llm'
import { LOCAL_SCOPE } from '../../lib/llm/scope'
import { blankProject, update, useProject } from '../../store'
import { decide, review, type Review } from '../discuss/review'
import { isSavedProject, openProject, projectData } from '../history/projects'
import { agentsMarkdown, architectureMarkdown, copyText, promptsMarkdown } from '../prompts/downloads'
import { designRevision } from '../prompts/format'
import { coverage } from '../prompts/coverage'
import { generateChecks, generatePrompts } from '../prompts/generate'
import { sendFeedback } from '../feedback/assistant'
import { attach } from '../feedback/files'
import { template } from '../feedback/report'
import { editIdea, generateBlueprints } from './generate'

const idea = 'A personal task manager'
const card = {
  name: 'Tasks', description: 'Track work', angle: 'Local first', estimate: 'Two weeks', difficulty: 2,
  techStack: [{ name: 'SQLite', reason: 'Local data' }], flowchart: 'flowchart TD\n A["Write"] --> B["Save"]',
  dataModel: [{ entity: 'Task', fields: ['id'] }], mvpFeatures: ['Save tasks'], optionalFeatures: [], skillsShown: ['SQL'],
}
const audience = { id: 'audience', type: 'single', text: 'Who uses this?', options: ['Just me', 'My team'],
  why: 'Shared tasks need permissions.', essential: true, delegable: false }
const device = { id: 'device', type: 'text', text: 'Which devices?', essential: true, delegable: true }
const sync = { id: 'sync', type: 'boolean', text: 'Sync across devices?', essential: false, delegable: true }
const questions = [audience, device, sync]
const conflicts = [{ id: 'audience', original: 'personal' }]
const proposals = { blueprints: [{ ...card, assumptions: [{ id: 'device', proposal: 'Laptop browsers for easy access' }] }], conflicts }
const state = useProject.getState

function provider(...replies: unknown[]) {
  const requests: Message[][] = []
  const addresses: string[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    addresses.push(url)
    requests.push(JSON.parse(String(init.body)).messages)
    const next = replies.shift()
    if (next instanceof Response) return next
    if (next === undefined) throw new Error('Unexpected request')
    const content = typeof next === 'string' ? next : JSON.stringify(next)
    return Response.json(url.startsWith('/') ? { text: content } : { choices: [{ message: { content } }] })
  })
  return { requests, addresses }
}

beforeEach(() => {
  update({ key: crypto.randomUUID(), model: 'demo', step: 1, blueprintCount: 1, idea })
})
afterEach(() => {
  vi.unstubAllGlobals()
  update(useProject.getInitialState(), true)
})

it.each([
  'Static portfolio with three keyboard accessible cards, HTML and CSS only, no accounts or server.',
  'Offline notes for one person on one device. Save in IndexedDB. No sync.',
  'Windows desktop application that edits local plain text files without a network connection.',
  'CLI utility reading CSV on stdin and writing JSON on stdout. No external services.',
])('takes a direct response in one request for a detailed brief — %s', async description => {
  update({ idea: description })
  const { requests } = provider({ blueprints: [{ ...card, description }] })
  await generateBlueprints()
  expect(requests).toHaveLength(1)
  expect(requests[0][0].content).toContain('If clear, even when short')
  expect(requests[0][0].content).toContain('static portfolio')
  expect(requests[0][0].content).toContain('offline desktop')
  expect(state().clarification).toBeUndefined()
  expect(state().options[0].description).toBe(description)
})

it.each(['9router', 'ChatGPT'])('propagates a clarified full-stack task manager to every applicable stage via %s', async name => {
  const plan = name === 'ChatGPT'
  if (plan) update({ key: '', chatgpt: { label: 'Synthetic', id: crypto.randomUUID(), slug: 'example', display_name: 'Example' } })
  const uses = ['constraint:Answer/audience', 'decision:Assumption/device']
  const { requests, addresses } = provider({ questions }, proposals,
    { verdict: 'caution', reply: 'Review device sync.', impact: 'Scope', proposal: null },
    { steps: [{ title: 'Tasks', goal: 'Save tasks', work: { deliverable: 'Task form', covers: [1], dependsOn: [], uses } }] },
    JSON.stringify({ step: 1, uses, requirements: ['REQ-001', 'REQ-002', 'REQ-003'] }) + '\nBuild a local task form for my team.',
    [
      { kind: 'manual', action: 'Add a task.', expected: 'One row appears.', requirements: ['REQ-001'] },
      { kind: 'automated', action: 'Run the team sharing test.', expected: 'A teammate sees the task.', requirements: ['REQ-002'] },
      { kind: 'visual', action: 'Open the form on a laptop.', expected: 'All fields fit.', requirements: ['REQ-003'] },
    ].map(line => JSON.stringify(line)).join('\n'))
  await generateBlueprints()
  expect(state().options).toEqual([])
  expect(state().clarification?.questions).toEqual(questions)
  await generateBlueprints()
  expect(requests).toHaveLength(1)
  update({ clarification: { ...state().clarification!, answers: [
    { id: 'audience', kind: 'choice', value: 'My team' }, { id: 'device', kind: 'delegate' },
  ] } })
  await generateBlueprints()
  const { clarification, options: [selected] } = state()
  expect(clarification?.conflicts).toEqual(conflicts)
  expect(state().idea).toBe(idea)
  expect(selected.architecture?.openQuestions).toEqual([sync.text])
  expect(selected.trace?.at(-1)).toMatchObject({ id: 'REQ-004', ref: 'open:1', skippedQuestion: sync.id })
  expect(designRevision(selected)).not.toBe(designRevision(card))
  const { messages } = await review(selected, [], idea, undefined, clarification)
  update({ selected, messages, projectId: 'tasks', step: 2 })
  await generatePrompts()
  const saved = structuredClone({ ...projectData(state()), id: 'tasks', step: 3 as const, updatedAt: 1 })
  expect(isSavedProject(saved)).toBe(true)
  const invalid = structuredClone(saved)
  const forgedOption = structuredClone(selected)
  forgedOption.trace!.at(-1)!.skippedQuestion = audience.id
  invalid.options.push(forgedOption)
  expect(isSavedProject(invalid)).toBe(false)
  update({ ...blankProject })
  update(openProject(saved))
  expect(state().clarification).toEqual(clarification)
  await generatePrompts()
  await generateChecks(0)
  expect(state().prompts[0].result?.checks).toHaveLength(3)
  expect(coverage(selected, state().prompts)).toMatchObject({ planned: 3, checked: 3, unresolved: 1 })
  expect(requests).toHaveLength(6)
  expect(new Set(addresses)).toEqual(new Set([plan ? '/api/chatgpt/chat' : 'http://localhost:20128/v1/chat/completions']))
  const inputs = requests.map(([system, user]) => {
    expect(system.content.endsWith(LOCAL_SCOPE)).toBe(true)
    expect(system.content).not.toContain(idea)
    expect(system.content).not.toContain('My team')
    expect(user.content).not.toContain(audience.why)
    expect(user.content).not.toContain('Just me')
    return JSON.parse(user.content)
  })
  expect(inputs[1].requirements).toEqual([
    { id: 'audience', text: audience.text, answer: 'My team' },
    { id: 'device', text: device.text, delegated: true }, { id: 'sync', text: sync.text, skipped: true },
  ])
  for (const input of inputs.slice(2)) {
    expect(input).toMatchObject({ idea, superseded: ['personal'] })
    expect(input.requirements).toBeUndefined()
    if (input.stepNumber || input.prompt) expect(input.requirementIds).toEqual(['REQ-001', 'REQ-002', 'REQ-003'])
    expect(input.blueprint?.architecture ?? input.architecture).toEqual(selected.architecture)
  }
  const { prompts } = state()
  expect(inputs[4].agents).toBe(agentsMarkdown(selected))
  expect(inputs[4].trace.map((row: { ref: string }) => row.ref)).toEqual(['mvp:1', ...uses])
  for (const text of [inputs[4].agents, architectureMarkdown(selected), promptsMarkdown(prompts, selected), copyText(prompts, 0, selected)]) {
    expect(text).toContain('My team')
    expect(text).toContain('Laptop browsers')
    expect(text).toContain(designRevision(selected))
    expect(text).not.toContain('Just me')
  }
  if (process.env.ARCHITECT_METRICS) {
    const sizes = requests.map(messages => messages.reduce((n, message) => n + message.content.length, 0))
    console.info(name, 'clarified task manager', sizes.join('/'), sizes.reduce((a, b) => a + b, 0))
  }
  const report = template({ selected, prompts, projectId: 'tasks' }, 0)
    .replace('<replace>', 'blocked').replace('<replace>', 'Cannot share tasks').replace('unreported', 'partial')
  const files = await attach([], [new File([report], 'ta_report.md')], state().key)
  const feedback = provider({ reply: 'Check sharing locally.', findings: [{
    kind: 'Blocking issue', certainty: 'reported', evidence: 'Cannot share tasks',
    concern: 'Team access', action: 'Check the owner and team rules', stages: [1],
  }], proposal: null })
  expect(await sendFeedback(0, 'Which requirement is blocked?', files, true)).toBe(true)
  const [system, user] = feedback.requests[0]
  expect(system.content.endsWith(LOCAL_SCOPE)).toBe(true)
  expect(user.content).not.toContain('Just me')
  expect(JSON.parse(user.content)).toMatchObject({
    approved: { architecture: selected.architecture }, idea, superseded: ['personal'],
    reports: [{ status: 'blocked' }], stages: [{ ids: ['REQ-001', 'REQ-002', 'REQ-003'] }],
  })
  expect(state().feedback?.turns[0].findings[0].kind).toBe('Blocking issue')
  expect(state().prompts[0].result).toBe(prompts[0].result)
})

it('keeps delegated decisions distinct from user constraints for a multi-user web app', async () => {
  update({ idea: 'Multi-user web application for shared tasks' })
  const { requests } = provider({ questions: [device, sync] }, { blueprints: [{ ...card, assumptions: [
    { id: 'device', proposal: 'Web browser' }, { id: 'sync', proposal: 'No live sync' },
  ] }] })
  await generateBlueprints()
  update({ clarification: { ...state().clarification!, answers: ['device', 'sync'].map(id => ({ id, kind: 'delegate' })) } })
  await generateBlueprints()
  expect(requests).toHaveLength(2)
  expect(state().options[0].architecture?.contracts?.map(c => c.kind)).toEqual(['decision', 'decision'])
})

it('never starts a second round and keeps skipped answers out of generation, including after retry', async () => {
  const { requests } = provider({ questions }, { questions }, { questions }, { blueprints: [card] })
  await generateBlueprints()
  update({ clarification: { ...state().clarification!, answers: [{ id: 'device', kind: 'custom', value: 'Unused tablet' }] } })
  await generateBlueprints('skip')
  expect(requests).toHaveLength(3)
  expect(state().error).toMatch(/invalid response/i)
  expect(state().clarification?.skipped).toBe(true)
  await generateBlueprints('skip')
  expect(requests).toHaveLength(4)
  expect(JSON.stringify(requests)).not.toContain('Unused tablet')
  expect(state().options[0].architecture?.openQuestions).toEqual(questions.map(q => q.text))
  expect(state().options[0].trace?.slice(1).map(r => r.skippedQuestion)).toEqual(questions.map(q => q.id))
  expect(state().clarification?.answers).toHaveLength(1)
})

it('limits bad analysis to one JSON correction, with explicit direct recovery', async () => {
  const { requests } = provider('invalid', { questions: [{ ...device, type: 'file' }] }, { blueprints: [card] })
  await generateBlueprints()
  expect(state().clarification).toBeUndefined()
  expect(state().error).toMatch(/invalid response/i)
  expect(requests).toHaveLength(2)
  await generateBlueprints('direct')
  expect(state().options).toEqual([{ ...card, trace: [
    { id: 'REQ-001', version: 1, ref: 'mvp:1', category: 'functional' },
  ] }])
  expect(requests[2][0].content).toContain('Return blueprints directly')
})

it('retains submitted answers through a provider failure, cancellation and explicit retry', async () => {
  provider({ questions: [device] }, new Response(null, { status: 401 }))
  await generateBlueprints()
  const answers = [{ id: 'device', kind: 'custom' as const, value: 'Windows' }]
  update({ clarification: { ...state().clarification!, answers } })
  await generateBlueprints()
  expect(state().error).toContain('401')
  expect(state().clarification?.answers).toEqual(answers)
  vi.stubGlobal('fetch', (_url: string, { signal }: RequestInit) => new Promise((_, reject) => {
    signal?.addEventListener('abort', () => reject(signal.reason))
  }))
  const pending = generateBlueprints()
  state().request!.abort()
  await pending
  expect(state()).toMatchObject({ busy: '', error: '', options: [], clarification: { answers } })
  provider({ blueprints: [card], conflicts: [] })
  await generateBlueprints()
  expect(state().options[0].architecture?.contracts?.[0].rule).toContain('Windows')
})

it('ignores a late analysis result after cancellation or replacement', async () => {
  for (const cancel of [true, false]) {
    provider({ questions })
    const pending = generateBlueprints()
    if (cancel) state().request!.abort()
    else update({ idea: 'Different project' })
    await pending
    expect(state().clarification).toBeUndefined()
    expect(state().options).toHaveLength(0)
  }
})

it('blocks an escaped router key in restored answers before any inference', async () => {
  const key = 'test"credential'
  const { requests } = provider({ questions: [device] })
  await generateBlueprints()
  update({ key, clarification: { ...state().clarification!, answers: [
    { id: 'device', kind: 'custom', value: JSON.stringify(key) },
  ] } })
  await generateBlueprints()
  expect(state().error).toContain('API key')
  expect(requests).toHaveLength(1)
})

it('keeps applied changes authoritative, undoes them, and detaches explicitly before editing', async () => {
  provider({ questions: [device] }, { ...proposals, conflicts: [] })
  await generateBlueprints()
  update({ clarification: { ...state().clarification!, answers: [{ id: 'device', kind: 'delegate' }] } })
  await generateBlueprints()
  const selected = state().options[0]
  const proposal = { ...card, description: 'Use a native mobile app' }
  const entry: Review = { role: 'assistant', base: selected, proposal, reply: 'Change platform', impact: 'Client', verdict: 'alternative' }
  update({ step: 2, projectId: 'before', selected, messages: [entry] })
  await decide(entry, 'applied')
  expect(architectureMarkdown(state().selected!)).not.toContain('Laptop browsers')
  decide(state().messages[0] as Review, 'undone')
  expect(state().selected).toBe(selected)
  const prompts = [{ title: 'Saved', goal: 'Test', result: { prompt: 'Work', checks: [] } }]
  update({ step: 1, prompts })
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValue(true)
  vi.stubGlobal('window', { confirm })
  editIdea('answers')
  expect(state().prompts).toBe(prompts)
  editIdea('answers')
  expect(state()).toMatchObject({ selected: undefined, projectId: undefined, options: [], prompts: [], messages: [] })
  expect(state().clarification?.answers).toHaveLength(1)
  editIdea({ idea: 'A CLI utility' })
  expect(state().clarification).toBeUndefined()
  expect(confirm).toHaveBeenCalledTimes(3)
})
