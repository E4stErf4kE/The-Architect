import type { Blueprint } from '../../lib/llm'
import { requirementId } from '../../lib/llm/requirements'
import { containsKey } from '../../lib/llm/router'
import { z } from '../../lib/zod'
import { possibleCredential } from '../prompts/exportSafety'
import { designRevision, planRevision, stageIds, type PromptStep } from '../prompts/format'

export const reportName = 'ta_report.md'
const fence = '```ta-report'
const stageStates = ['completed', 'partial', 'blocked', 'failed'] as const
const progress = ['implemented', 'partial', 'blocked', 'missing', 'unreported'] as const
const outcomes = ['passed', 'failed', 'mixed', 'unrun'] as const
const note = z.string().trim().min(1).max(600)
export const unsafeText = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/
const revision = z.string().regex(/^[a-f0-9]{8}$/)
export const recordSchema = z.strictObject({
  version: z.literal(1).optional(),
  project: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/).optional(),
  design: revision.optional(), plan: revision.optional(),
  stage: z.int().positive(), status: z.enum(stageStates),
  requirements: z.record(requirementId, z.enum(progress)).optional(),
  summary: note.refine(value => value !== '<replace>'), files: note.optional(), decisions: note.optional(), deviations: note.optional(),
  rationale: note.optional(), incomplete: note.optional(), blockers: note.optional(), issues: note.optional(),
  commands: note.optional(), verification: z.enum(outcomes).optional(), results: note.optional(),
  unrun: note.optional(), impact: note.optional(), dependencies: note.optional(),
  configuration: note.optional(), next: note.optional(),
})
export type ReportRecord = z.infer<typeof recordSchema>
export type Snapshot = { projectId: string, selected: Blueprint, prompts: PromptStep[] }

export const reportRules = `Create ta_report.md at the target project root when work starts. After every attempt, even a failure or blocker, append one JSON block using the stage template from PROMPTS.md. Preserve older records. Inspect the project and approved files first. Respect the Architecture Contract and assigned IDs. Verify locally before reporting. Separate observed work and results from assumptions and next steps.
Set status to ${stageStates.join('/')}. Set each assigned ID to ${progress.join('/')}. Replace summary with actual work. Use verification ${outcomes.join('/')} only for automated checks. Include commands and results with check IDs where applicable. Other optional string fields (600 characters each) are files (added/changed/removed), decisions, deviations, rationale, incomplete, blockers, issues, unrun, impact on later steps (key "impact"), dependencies, configuration and next. Omit irrelevant fields. Never include keys, tokens, passwords, private data, source dumps or long output. Only the user can share reports with The Architect.`

export function template({ projectId, selected, prompts }: Snapshot, index: number) {
  return [fence, JSON.stringify({
    version: 1, project: projectId || undefined, design: designRevision(selected), plan: planRevision(prompts),
    stage: index + 1, status: '<replace>', requirements: Object.fromEntries(
      stageIds(prompts[index], selected).map(id => [id, 'unreported'])),
    summary: '<replace>',
  }, null, 2), '```'].join('\n')
}

export function sensitive(text: string, key: string) {
  return containsKey(text, key) || possibleCredential(text) || possibleCredential(text.replace(/\\"/g, '"'))
}

export function parseReport(text: string, key: string): ReportRecord[] {
  const records: ReportRecord[] = []
  let lines: string[] | undefined
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === fence) {
      if (lines) throw Error('Close each ta-report block before starting another.')
      lines = []
    } else if (lines && line.trim() === '```') {
      const json = lines.join('\n')
      let value: unknown
      try { value = JSON.parse(json) } catch { throw Error('Invalid JSON in ta-report block ' + (records.length + 1) + '.') }
      // JSON.parse silently keeps the last duplicate. The only nested keys allowed
      // by v1 are requirement IDs, so every key must be unique across the block.
      const keys = new Set<string>()
      for (const [, token, colon] of json.matchAll(/("(?:\\.|[^"\\])*")(\s*:)?/g)) {
        if (!colon) continue
        const field = JSON.parse(token)
        if (keys.has(field)) throw Error('Duplicate field in ta-report block ' + (records.length + 1) + '.')
        keys.add(field)
      }
      const result = recordSchema.safeParse(value)
      if (!result.success) {
        const field = result.error.issues[0].path[0]
        throw Error(field === 'version' ? 'Unsupported report version. Convert to version 1 before sharing.' :
          'Invalid or missing ' + String(field ?? 'field') + ' in block ' + (records.length + 1) + '. Check the template.')
      }
      if (sensitive(JSON.stringify(result.data), key)) throw Error('Possible credential in report. Redact before attaching.')
      if (Object.values(result.data).some(value => typeof value === 'string' && unsafeText.test(value))) {
        throw Error('Remove unsafe control characters from report records.')
      }
      records.push(result.data)
      lines = undefined
    } else lines?.push(line)
  }
  if (lines || !records.length || records.length > 100) throw Error('Use 1–100 complete fenced ta-report blocks. See the template.')
  return records
}

function identity(r: ReportRecord) {
  return JSON.stringify({ ...r, requirements: Object.entries(r.requirements ?? {}).sort() })
}

export function currentRecord(snapshot: Snapshot) {
  const design = designRevision(snapshot.selected)
  const plan = planRevision(snapshot.prompts)
  const ids = snapshot.prompts.map(step => new Set(stageIds(step, snapshot.selected)))
  return (r: ReportRecord) => !!ids[r.stage - 1] && r.version === 1 && r.project === snapshot.projectId &&
    r.design === design && r.plan === plan && Object.keys(r.requirements ?? {}).every(id => ids[r.stage - 1].has(id))
}

export function inspectReport(records: ReportRecord[], previous: ReportRecord[], snapshot: Snapshot) {
  const seen = new Set(previous.map(identity))
  const fresh: ReportRecord[] = []
  const warnings = new Set<string>()
  const design = designRevision(snapshot.selected)
  const plan = planRevision(snapshot.prompts)
  for (const r of records) {
    if (r.project && r.project !== snapshot.projectId) throw Error('This report belongs to a different project.')
    if (seen.has(identity(r))) continue
    seen.add(identity(r))
    const step = snapshot.prompts[r.stage - 1]
    const ids = step && stageIds(step, snapshot.selected)
    if (!r.version || !r.project || !r.design || !r.plan) warnings.add('Missing identity, revision or version. Historical context only.')
    if (r.design && r.design !== design) warnings.add('Different design revision. Historical context only.')
    if (r.plan && r.plan !== plan) warnings.add('Different plan revision. Historical context only.')
    if (!step) warnings.add('Unknown stage ' + r.stage + '. Historical context only.')
    else if (Object.keys(r.requirements ?? {}).some(id => !ids.includes(id))) {
      warnings.add('Unknown or unassigned requirement at step ' + r.stage + '. Historical context only.')
    } else if (ids.some(id => !r.requirements?.[id] || r.requirements[id] === 'unreported')) {
      warnings.add('Missing requirement evidence at step ' + r.stage + '.')
    }
    const last = [...previous, ...fresh].findLast(item => item.stage === r.stage && item.plan === r.plan && item.design === r.design)
    if (step?.result?.checks.some(c => c.outcome && (
      (c.outcome === 'blocked' && r.status === 'completed') ||
      (c.outcome === 'confirmed' && c.link?.requirements.some(id => ['missing', 'blocked', 'partial'].includes(r.requirements?.[id] ?? '')))
    ))) warnings.add('Check your recorded outcomes at step ' + r.stage + '. Conflicting claims will remain separate.')
    if ((last && (last.status !== r.status || JSON.stringify(last.requirements) !== JSON.stringify(r.requirements))) ||
      (r.status === 'completed' && (r.blockers || r.incomplete || ['failed', 'mixed'].includes(r.verification ?? '') ||
        Object.values(r.requirements ?? {}).some(v => ['blocked', 'missing', 'partial'].includes(v))))) {
      warnings.add('Potentially conflicting claims at step ' + r.stage + '. Compare attempts and verify manually.')
    }
    fresh.push(r)
  }
  return { fresh, duplicates: records.length - fresh.length, warnings: [...warnings] }
}
