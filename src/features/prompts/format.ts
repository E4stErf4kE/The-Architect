import { z } from '../../lib/zod'
import { blueprint, RouterError, type Blueprint } from '../../lib/llm'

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
export type Check = { text: string, done: boolean }
export type PromptStep = PlannedStep & {
  revision?: string
  invalidHint?: boolean
  result?: { prompt: string, checks: Check[] }
  error?: string
}

// A stable label for comparing local artifacts. Diagram repairs are illustrative.
// This checksum is not authentication. Zod fixes key order and removes unrelated fields.
export function designRevision(selected: Blueprint) {
  const { name, description, angle, techStack, mvpFeatures, optionalFeatures, dataModel, architecture, trace } =
    blueprint.parse(selected)
  const text = JSON.stringify({ name, description, angle, techStack, mvpFeatures, optionalFeatures, dataModel, architecture, trace })
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function unique(values: readonly unknown[]) {
  return new Set(values).size === values.length
}

function planIssue(steps: PlannedStep[], selected: Blueprint) {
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
    if (!unique(dependsOn) || dependsOn.some(n => n > i)) return prefix + 'reference each earlier dependency once.'
    if (!unique(uses) || uses.some(ref => !allowed.has(ref))) return prefix + 'use unique, exact approved references.'
    if (!unique(covers) || covers.some(n => n > selected.mvpFeatures.length)) return prefix + 'check MVP numbers.'
    for (const n of covers) coverage.add(n)
  }
  if (coverage.size !== selected.mvpFeatures.length) return 'Cover every MVP feature at least once.'
}

export function currentPlan(steps: PromptStep[], selected: Blueprint) {
  if (steps.every(step => !step.work && step.revision === undefined)) return true
  const revision = designRevision(selected)
  return steps.length <= maxSteps && steps.every(step => step.revision === revision) && !planIssue(steps, selected)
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

// Only the routing line is machine-readable. Keep the authored body and optional checks separate.
const routing = z.strictObject({ step: z.int().positive(), uses: references })
export function parseStep(answer: string, step: PlannedStep, index: number) {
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
  return parseAnswer(end < 0 ? '' : text.slice(end + 1))
}

export function parseAnswer(answer: string) {
  const [body, checklist, extra] = answer.replace(/\r\n?/g, '\n').split(/^[ \t]*===CHECKS===[ \t]*$/m)
  const prompt = body.trim()
  if (!prompt) throw new RouterError('The model returned an empty prompt.')
  // Missing or malformed checks can be requested separately.
  return { prompt, checks: checklist && extra === undefined ? parseChecks(checklist) : [] }
}

export function parseChecks(text: string): Check[] {
  const lines = text.trim().replace(/^===CHECKS===[ \t]*\r?\n/, '').split(/\r\n?|\n/).map(line => line.trim()).filter(Boolean)
  if (lines.length < 3 || lines.length > 7 || lines.some(line => line.includes('===CHECKS==='))) return []
  const checks = lines.map(line => ({
    text: line.replace(/^(?:[-*•]|\d+[.)])(?:\s+|$)/, '').replace(/^\[[ xX]\](?:\s+|$)/, ''),
    done: false,
  }))
  return checks.every(check => check.text) ? checks : []
}
