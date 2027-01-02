import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { drafts, projects, saveProject } from '../../lib/db'
import { blankProject, lock, update, useProject } from '../../store'
import { decide, type Review } from '../discuss/review'
import { replaceFlowchart } from '../blueprint/repairFlowchart'
import { toggleCheck } from '../prompts/generate'
import { openProject, restoreWorkspace, watchProjects } from './projects'
import type { Clarification } from '../blueprint/clarification'

vi.mock('../../lib/db', () => ({
  drafts: { get: vi.fn(), put: vi.fn(async () => undefined) },
  projects: { get: vi.fn() },
  saveProject: vi.fn(async () => undefined),
}))

const base = {
  name: 'Notes', description: 'Write notes', angle: 'Local', flowchart: '',
  techStack: [{ name: 'React', reason: 'UI' }], mvpFeatures: ['Save'], optionalFeatures: [],
  difficulty: 1, estimate: 'One day', skillsShown: ['Forms'], dataModel: [{ entity: 'Note', fields: ['text'] }],
}
const selected = { ...base, name: 'Searchable notes' }
const review: Review = {
  role: 'assistant', base, proposal: selected, verdict: 'alternative',
  reply: 'Add search.', impact: 'Find older notes.', decision: 'applied',
}
const project = {
  projectId: 'notes', step: 3, idea: 'A notebook', options: [base], selected, messages: [review],
  prompts: [
    { title: 'Setup', goal: 'Start locally', result: {
      prompt: 'Build the project.', checks: ['Run', 'Read', 'Click'].map(text => ({ text, done: false })),
    } },
    { title: 'Search', goal: 'Find a note' },
  ],
}

beforeEach(() => {
  update({ key: 'local-test-credential', model: 'model-id', step: 1 })
  return watchProjects()
})
afterEach(() => {
  update(useProject.getInitialState(), true)
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('restores the plan, ticks and review identities without credentials or a running request', async () => {
  update({ ...project, busy: 'Writing', generation: { controller: new AbortController(), index: 1 } })
  toggleCheck(0, 2)
  const saved = structuredClone(vi.mocked(saveProject).mock.calls[1][0])
  expect(saved).not.toHaveProperty('generation')
  for (const field of ['key', 'url', 'model', 'busy', 'error']) expect(saved).not.toHaveProperty(field)
  expect(JSON.stringify(saved)).not.toContain(useProject.getState().key)
  vi.mocked(drafts.get).mockResolvedValueOnce({ id: 'current', idea: saved.idea, projectId: saved.id })
  vi.mocked(projects.get).mockResolvedValueOnce(saved)
  lock()
  update(useProject.getInitialState(), true)
  update({ ...await restoreWorkspace(), key: 'new-test-credential' })
  const state = useProject.getState()
  expect(state.prompts[0].result?.checks[2].done).toBe(true)
  expect(state.prompts[1]).toEqual(project.prompts[1])
  expect(state.step).toBe(3)
  expect(state.generation).toBeUndefined()
  expect(saveProject).toHaveBeenCalledTimes(2)
  decide(state.messages[0] as Review, 'undone')
  expect(useProject.getState().selected).toBe(state.options[0])
  expect(useProject.getState().prompts).toEqual([])
})

it('saves manual flowchart fixes without breaking shared review references or clearing prompts', () => {
  update(project)
  update(replaceFlowchart(useProject.getState(), base, 'flowchart TD\n A --> B'))
  update(replaceFlowchart(useProject.getState(), selected, 'flowchart TD\n A --> C'))
  const saved = structuredClone(vi.mocked(saveProject).mock.calls[2][0])
  update(openProject(saved))
  const state = useProject.getState()
  const entry = state.messages[0] as Review
  expect(entry.base).toBe(state.options[0])
  expect(entry.proposal).toBe(state.selected)
  expect(state.selected?.flowchart).toBe('flowchart TD\n A --> C')
  expect(state.prompts).toEqual(project.prompts)
  decide(entry, 'undone')
  expect(useProject.getState().selected?.flowchart).toBe('flowchart TD\n A --> B')
})

it('opens only project fields and detaches a fresh draft without overwriting the previous project', () => {
  update(project)
  const saved = vi.mocked(saveProject).mock.calls[0][0]
  const extra = { ...saved, key: 'untrusted', model: 'other', busy: 'stale' }
  update(openProject(extra))
  expect(useProject.getState()).toMatchObject({ model: 'model-id', key: 'local-test-credential', busy: '' })
  update({ ...blankProject, step: 1, idea: 'Another idea' })
  expect(drafts.put).toHaveBeenCalledWith({ id: 'current', idea: 'Another idea' })
  expect(saveProject).toHaveBeenCalledOnce()
})

it('restores a pre-history idea draft and reports storage failure separately from unlocking', async () => {
  vi.mocked(drafts.get).mockResolvedValueOnce({ id: 'current', idea: 'Older draft' })
  expect(await restoreWorkspace()).toMatchObject({ step: 1, idea: 'Older draft' })
  vi.mocked(drafts.get).mockRejectedValueOnce(new Error('unavailable'))
  expect((await restoreWorkspace()).storageError).toContain('Could not restore')
})

it('does not save a key embedded in user text', () => {
  update({ ...project, targetSkills: useProject.getState().key })
  expect(saveProject).not.toHaveBeenCalled()
  expect(useProject.getState().storageError).toContain('Remove')
})

it('persists preferences before selection and restores them with an idea-only draft', async () => {
  const draft = { id: 'current', idea: 'Portfolio', level: 'Beginner', targetSkills: 'CSS', blueprintCount: 2 as const }
  update({ idea: draft.idea, level: draft.level, targetSkills: draft.targetSkills })
  update({ blueprintCount: draft.blueprintCount })
  expect(drafts.put).toHaveBeenLastCalledWith(draft)
  vi.mocked(drafts.get).mockResolvedValueOnce(draft)
  const restored = await restoreWorkspace()
  expect(restored).toMatchObject({ idea: draft.idea, level: draft.level, targetSkills: draft.targetSkills,
    blueprintCount: draft.blueprintCount, step: 1 })
  expect(restored).not.toHaveProperty('id')
})

it('recovers the draft and keeps damaged history out of the active screen without overwriting it', async () => {
  update(project)
  const saved = vi.mocked(saveProject).mock.calls[0][0]
  for (const invalid of [{ step: 8 }, { updatedAt: 9e15 }, { prompts: null },
    { messages: [{ role: 'system', content: 'ignored' }] }, { selected: { ...selected, techStack: null } }]) {
    vi.mocked(drafts.get).mockResolvedValueOnce({ id: 'current', idea: project.idea, projectId: saved.id })
    vi.mocked(projects.get).mockResolvedValueOnce({ ...saved, ...invalid } as typeof saved)
    const restored = await restoreWorkspace()
    expect(restored).toMatchObject({ idea: project.idea, step: 1, prompts: [], storageError: expect.stringContaining('project') })
  }
  expect(saveProject).toHaveBeenCalledOnce()
})

it('keeps a newer blocked-save warning when an earlier transaction completes', async () => {
  update(project)
  update({ prompts: [{ title: 'Private', goal: useProject.getState().key }] })
  await vi.mocked(saveProject).mock.results[0].value
  expect(useProject.getState().storageError).toContain('Remove')
  expect(saveProject).toHaveBeenCalledOnce()
})

it('warns only during pending writes and reports a failed transaction without losing the open project', async () => {
  const events = new EventTarget()
  vi.stubGlobal('window', events)
  const close = () => events.dispatchEvent(new Event('beforeunload', { cancelable: true }))
  vi.mocked(saveProject).mockRejectedValueOnce(new Error('full'))
  update(project)
  expect(close()).toBe(false)
  await vi.waitFor(() => expect(useProject.getState().storageError).toContain('could not be saved'))
  expect(close()).toBe(true)
  expect(useProject.getState().selected).toBe(selected)
  toggleCheck(0, 0)
  await vi.waitFor(() => expect(useProject.getState().storageError).toBe(''))
  expect(close()).toBe(true)
})

it('restores a long legacy plan without launching new requests or dropping steps', async () => {
  update({ ...project, prompts: Array(51).fill(project.prompts[0]) })
  const saved = vi.mocked(saveProject).mock.calls[0][0]
  vi.mocked(drafts.get).mockResolvedValueOnce({ id: 'current', idea: project.idea, projectId: saved.id })
  vi.mocked(projects.get).mockResolvedValueOnce(structuredClone(saved))
  expect((await restoreWorkspace()).prompts).toHaveLength(51)
})

it('rejects escaped key text in draft preferences before storage', () => {
  const key = 'sample"key'
  update({ key, targetSkills: JSON.stringify(key) })
  expect(drafts.put).not.toHaveBeenCalled()
  expect(useProject.getState().storageError).toContain('Remove')
})

it('saves a ChatGPT draft and project without account or connection details', () => {
  update({ key: '', chatgpt: { id: 'local', label: 'account', slug: 'slug', display_name: 'Display' } })
  update({ idea: 'Notes' })
  expect(drafts.put).toHaveBeenCalledWith({ id: 'current', idea: 'Notes' })
  update(project)
  expect(saveProject).toHaveBeenCalledOnce()
  expect(vi.mocked(saveProject).mock.calls[0][0]).not.toHaveProperty('chatgpt')
})

const clarification: Clarification = {
  questions: [{ id: 'users', text: 'Who uses it?', type: 'text', essential: true, delegable: false }],
  answers: [{ id: 'users', kind: 'custom', value: '' }],
}

it('autosaves unfinished answers, restores without inference and clears them on a fresh draft', async () => {
  vi.stubGlobal('fetch', vi.fn())
  update({ idea: 'Desktop notes', clarification })
  const draft = structuredClone(vi.mocked(drafts.put).mock.calls[0][0])
  expect(draft).toEqual({ id: 'current', idea: 'Desktop notes', clarification })
  vi.mocked(drafts.get).mockResolvedValueOnce(draft)
  expect(await restoreWorkspace()).toMatchObject({ step: 1, clarification })
  update({ ...blankProject })
  expect(drafts.put).toHaveBeenLastCalledWith({ id: 'current', idea: '' })
  expect(fetch).not.toHaveBeenCalled()
})

it('restores only the brief from invalid clarification drafts and rejects unfinished history', async () => {
  vi.mocked(drafts.get).mockResolvedValueOnce({ id: 'current', idea: 'Notes',
    clarification: { ...clarification, answers: [{ id: 'users', kind: 'delegate' }] } })
  expect(await restoreWorkspace()).toMatchObject({ idea: 'Notes', clarification: undefined,
    storageError: expect.stringContaining('clarification') })
  update({ ...project, clarification })
  const saved = vi.mocked(saveProject).mock.calls[0][0]
  vi.mocked(drafts.get).mockResolvedValueOnce({ id: 'current', idea: project.idea, projectId: saved.id })
  vi.mocked(projects.get).mockResolvedValueOnce(saved)
  expect(await restoreWorkspace()).toMatchObject({ step: 1, selected: undefined, storageError: expect.stringContaining('project') })
})

it('screens clarification text before a draft or project write and drops stale answers on opening old projects', () => {
  update(project)
  const saved = vi.mocked(saveProject).mock.calls[0][0]
  const unsafe: Clarification = { ...clarification, answers: [{ id: 'users', kind: 'custom', value: useProject.getState().key }] }
  update({ ...blankProject, clarification: unsafe })
  expect(drafts.put).not.toHaveBeenCalled()
  update({ ...project, clarification: unsafe })
  expect(saveProject).toHaveBeenCalledOnce()
  update(openProject(saved))
  expect(useProject.getState().clarification).toBeUndefined()
})

it('screens escaped key text before nesting a raw answer in saved JSON', () => {
  const key = 'local"sample'
  update({ key, clarification: { ...clarification, answers: [{ id: 'users', kind: 'custom', value: JSON.stringify(key) }] } })
  expect(drafts.put).not.toHaveBeenCalled()
  expect(useProject.getState().storageError).toContain('Remove')
})
