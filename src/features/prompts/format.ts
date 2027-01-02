import { z } from '../../lib/zod'
import { blueprint, RouterError, type Blueprint } from '../../lib/llm'
import { requirementId, scopeOf, validTrace } from '../../lib/llm/requirements'

export const maxSteps = 50
const provides = z.string().trim().min(1).max(180).regex(/^[^\r\n]+$/).optional()
const numbers = z.array(z.int().positive()).max(maxSteps)
const references = z.array(z.string().trim().min(1).max(420)).max(60)
const work = z.strictObject({
  deliverable: z.string().trim().min(1).max(400),
  dependsOn: numbers,
  covers: numbers,
  uses: references,
})

export const plannedStep = z.object({
  title: z.string().trim().min(1).max(200).regex(/^[^\r\n]+$/),
  goal: z.string().trim().min(1).max(12000),
  provides,
  work: work.optional(), // Existing saved plans only.
})
export type PlannedStep = z.infer<typeof plannedStep>
const idList = z.array(requirementId).max(70)
const ids = idList.refine(unique, 'Use each requirement ID once.')
const observation = z.string().trim().min(3).max(600)
const verification = z.strictObject({
  kind: z.enum(['automated', 'build', 'manual', 'visual', 'architecture']),
  expected: observation, requirements: ids,
})
const checkLine = verification.extend({ action: observation })
export const savedCheck = z.object({
  text: z.string(), done: z.boolean(), link: verification.optional(),
  outcome: z.enum(['confirmed', 'reported', 'blocked']).optional(),
})
export type Check = z.infer<typeof savedCheck>
export const savedResult = z.object({
  prompt: z.string().trim().min(1), checks: z.array(savedCheck),
  corrective: z.literal(true).optional(),
  receipt: z.strictObject({ stage: z.int().positive(), edition: z.int().positive(), requirements: ids }).optional(),
})
export type PromptResult = z.infer<typeof savedResult>
export type PromptStep = PlannedStep & {
  pending?: 'review' | 'correct' | 'replace'
  attempted?: true
  revision?: string
  invalidHint?: boolean
  result?: PromptResult
  earlier?: PromptResult[]
  error?: string
}

// A stable label for comparing local artifacts. Diagram repairs are illustrative.
// This checksum is not authentication. Zod fixes key order and removes unrelated fields.
export function designRevision(selected: Blueprint) {
  const { name, description, angle, techStack, mvpFeatures, optionalFeatures, dataModel, architecture, trace } =
    blueprint.parse(selected)
  const text = JSON.stringify({ name, description, angle, techStack, mvpFeatures, optionalFeatures, dataModel, architecture, trace })
  return checksum(text)
}

export function planRevision(steps: PlannedStep[]) {
  return checksum(JSON.stringify(steps.map(step => plannedStep.parse(step))))
}

// Check progress and generated editions can change without a plan or design edit.
export function workRevision(steps: PromptStep[]) {
  return checksum(JSON.stringify(steps.map(({ result, pending, attempted }) => [result, pending, attempted])))
}

function checksum(text: string) {
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function unique(values: readonly unknown[]) {
  return new Set(values).size === values.length
}

// The existing MVP positions and named contracts are the only planning edges.
export function stageIds(step: PlannedStep, selected: Blueprint) {
  const work = step.work
  if (!work || !selected.trace) return []
  const refs = new Set([...work.uses, ...work.covers.map(n => 'mvp:' + n)])
  return selected.trace.filter(r => refs.has(r.ref)).map(r => r.id)
}

export function planIssue(steps: PlannedStep[], selected: Blueprint, requireComplete = true) {
  if (!validTrace(selected)) return 'Invalid requirement targets or identifiers.'
  const allowed = new Set([
    ...selected.techStack.map(tool => 'stack:' + tool.name),
    ...selected.dataModel.flatMap(({ entity, fields }) =>
      ['entity:' + entity, ...fields.map(field => 'field:' + entity + '.' + field)]),
    ...(selected.architecture?.contracts?.map(c => c.kind + ':' + c.name) ?? []),
  ])
  const handoffs = steps.flatMap(step => step.provides ? [step.provides] : [])
  if (!unique(handoffs)) return 'Assign each shared interface to just one defining step.'
  const coverage = new Set<number>()
  for (const [i, step] of steps.entries()) {
    if (!step.work) return 'Include work for every step.'
    const { dependsOn, covers, uses } = step.work
    const prefix = 'Step ' + (i + 1) + ' — '
    if (!unique(dependsOn) || dependsOn.some(n => !Number.isInteger(n) || n < 1 || n > i)) return prefix + 'reference each earlier dependency once.'
    if (!unique(uses) || uses.some(ref => !allowed.has(ref))) return prefix + 'use unique, exact approved references.'
    if (!unique(covers) || covers.some(n => !Number.isInteger(n) || n < 1 || n > selected.mvpFeatures.length)) return prefix + 'check MVP numbers.'
    for (const n of covers) coverage.add(n)
  }
  if (!requireComplete) return
  if (coverage.size !== selected.mvpFeatures.length) return 'Cover every MVP feature at least once.'
  const mapped = new Set(steps.flatMap(step => stageIds(step, selected)))
  const missing = selected.trace?.filter(r => scopeOf(r.ref) === 'Required' && !mapped.has(r.id))
  if (missing?.length) return 'Missing mandatory coverage. Include the corresponding contracts in uses for ' +
    missing.map(r => r.id + ' (' + r.ref + ')').join(', ')
}

function sameIds(actual: string[], expected: string[]) {
  return actual.length === expected.length && unique(actual) && actual.every(id => expected.includes(id))
}

export function checkId(stage: number, result: PromptResult, index: number) {
  return 'S' + stage + '-V' + result.receipt!.edition + '-C' + (index + 1)
}

function resultIssue(result: PromptResult, ids: string[] | undefined, stage: number) {
  const { receipt, checks } = result
  if (ids && (!receipt || receipt.stage !== stage || !sameIds(receipt.requirements, ids))) {
    return 'Invalid prompt stage or requirement references.'
  }
  if (!ids && receipt) return 'Unexpected requirement receipt on a legacy step.'
  if (ids && checks.length && (checks.length < 3 || checks.length > 7)) return 'Invalid check count.'
  for (const check of checks) {
    if (check.outcome && (!check.done || !check.link?.requirements.length)) return 'Unsupported verification outcome.'
    if (!check.link) continue
    const { requirements, expected } = check.link
    if (!ids || !unique(requirements) || requirements.some(id => !ids.includes(id)) ||
      !observation.safeParse(check.text).success || expected.trim() === check.text.trim()) {
      return 'Invalid check action, outcome or requirement reference.'
    }
  }
}

export function mappingIssue(steps: PromptStep[], selected: Blueprint, requireComplete = true) {
  if (!steps.length) return
  const legacy = !selected.trace && steps.every(step => !step.work && step.revision === undefined)
  if (!legacy) {
    const revision = designRevision(selected)
    if (steps.length > maxSteps || steps.some(step => step.revision !== revision)) return 'Outdated design revision.'
    const issue = planIssue(steps, selected, requireComplete)
    if (issue) return issue
  }
  for (const [index, step] of steps.entries()) {
    if (step.pending === 'replace' && step.attempted) return 'An attempted stage needs corrective work.'
    const expected = selected.trace ? stageIds(step, selected) : undefined
    let edition = 0
    const results = step.result ? [...step.earlier ?? [], step.result] : step.earlier ?? []
    for (const result of results) {
      const error = resultIssue(result, expected, index + 1)
      if (error) return 'Step ' + (index + 1) + ' — ' + error
      if (result.receipt && result.receipt.edition <= edition) return 'Stale check edition.'
      edition = result.receipt?.edition ?? 0
    }
  }
}

export function currentPlan(steps: PromptStep[], selected: Blueprint) {
  return !mappingIssue(steps, selected)
}

export function planFor(selected: Blueprint) {
  // An unusable optional hint is recoverable. Keep a review flag without saving malformed data.
  const step = plannedStep.extend({ work, provides: provides.catch('') }).strict().transform(item =>
    item.provides === '' ? { ...item, provides: undefined, invalidHint: true } : item)
  return z.strictObject({
    steps: z.array(step).min(1).max(maxSteps),
  }).superRefine(({ steps }, context) => {
    const message = planIssue(steps, selected)
    if (message) context.addIssue({ code: 'custom', message })
  })
}

// Validate routing independently so malformed checks cannot discard a usable prompt body.
const routing = z.strictObject({ step: z.int().positive(), uses: references, requirements: idList.optional() })
export function parseStep(answer: string, step: PlannedStep, index: number, required?: string[], edition = 1): PromptResult {
  if (!step.work) return parseAnswer(answer)
  const text = answer.trimStart()
  const end = text.indexOf('\n')
  let header: unknown
  try {
    header = JSON.parse(end < 0 ? text : text.slice(0, end))
  } catch {
    throw new RouterError('Missing step and reference header. Regenerate this prompt.')
  }
  const data = routing.safeParse(header).data
  if (!data || data.step !== index + 1) throw new RouterError('Invalid step header. Regenerate this prompt.')
  const expected = new Set(step.work.uses)
  if (!unique(data.uses) || data.uses.length !== expected.size || data.uses.some(ref => !expected.has(ref))) {
    throw new RouterError('References differ from the approved step. Regenerate or revisit the design in Discuss.')
  }
  if (required ? !data.requirements || !sameIds(data.requirements, required) : data.requirements) {
    throw new RouterError('Requirement IDs differ from the assigned stage. Regenerate this prompt.')
  }
  const result = parseAnswer(end < 0 ? '' : text.slice(end + 1), required)
  return required ? { ...result, receipt: { stage: index + 1, edition, requirements: required } } : result
}

export function parseAnswer(answer: string, required?: string[]) {
  const [body, checklist, extra] = answer.replace(/\r\n?/g, '\n').split(/^[ \t]*===CHECKS===[ \t]*$/m)
  const prompt = body.trim()
  if (!prompt) throw new RouterError('The model returned an empty prompt.')
  // Missing or malformed checks can be requested separately.
  return { prompt, checks: checklist && extra === undefined ? parseChecks(checklist, required) : [] }
}

export function parseChecks(text: string, required?: string[]): Check[] {
  const lines = text.trim().replace(/^===CHECKS===[ \t]*\r?\n/, '').split(/\r\n?|\n/).map(line => line.trim()).filter(Boolean)
  if (lines.length < 3 || lines.length > 7 || lines.some(line => line.includes('===CHECKS==='))) return []
  if (required && lines.some(line => line.startsWith('{'))) {
    const checks: Check[] = []
    for (const line of lines) {
      let parsed: unknown
      try { parsed = JSON.parse(line) } catch { return [] }
      const data = checkLine.safeParse(parsed).data
      if (!data || data.action === data.expected || data.requirements.some(id => !required.includes(id))) return []
      const { action, ...link } = data
      checks.push({ text: action, done: false, link })
    }
    return checks
  }
  // Plain checks remain usable but cannot contribute to requirement coverage.
  const checks = lines.map(line => ({
    text: line.replace(/^(?:[-*•]|\d+[.)])(?:\s+|$)/, '').replace(/^\[[ xX]\](?:\s+|$)/, ''),
    done: false,
  }))
  return checks.every(check => check.text) ? checks : []
}
