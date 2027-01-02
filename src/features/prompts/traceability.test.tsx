import { afterEach, expect, it, vi } from 'vitest'
import type { Blueprint } from '../../lib/llm'
import { requirementsOf, traceDesign, unlinkedBrief, validTrace } from '../../lib/llm/requirements'
import { update, useProject } from '../../store'
import { designRevision } from './format'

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
