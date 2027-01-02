import { blueprint, proposalList, proposalsFor, type Blueprint, type BlueprintCount } from '../../lib/llm'
import { containsKey } from '../../lib/llm/router'
import { z } from '../../lib/zod'

export const questionLimit = 5
export const answerLimit = 360
const id = z.string().regex(/^[a-z][a-z0-9_-]{0,31}$/)
const unique = (values: string[]) => new Set(values).size === values.length
const normalize = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').replace(/[?？.]+$/, '').trim()

// Ask about access policies, never for actual credentials or personal details.
const sensitive = /\b(?:paste|enter|provide|share|type|supply|send|give|what(?:'s| is)|include|your)\b.{0,60}\b(?:passphrase|password|api[ -]?key|secret|private key|access token|credentials?|phone number|home address)\b/is
const label = (max: number) => z.string().trim().min(1).max(max)
  .refine(text => !sensitive.test(text), 'Avoid requests for secrets or personal information.')
const options = z.array(label(72)).min(2).max(5).refine(items => {
  const labels = items.map(normalize)
  return unique(labels) && labels.every(label => !['other', 'let the architect decide', 'skip question', 'skip'].includes(label))
}, 'Use distinct choices. The form adds Other, delegation and skip.')
const fields = {
  id, text: label(180), why: label(200).optional(), essential: z.boolean(), delegable: z.boolean(),
}
const question = z.discriminatedUnion('type', [
  z.strictObject({ ...fields, type: z.literal('single'), options }),
  z.strictObject({ ...fields, type: z.literal('multiple'), options }),
  z.strictObject({ ...fields, type: z.literal('boolean') }),
  z.strictObject({ ...fields, type: z.literal('text') }),
])
export type Question = z.infer<typeof question>
const questions = z.array(question).min(1).max(questionLimit).refine(items =>
  unique(items.map(q => q.id)) && unique(items.map(q => normalize(q.text))), 'Use distinct questions and IDs.')

// A draft can contain an empty custom field. Only submitted answers become requirements.
const answer = z.discriminatedUnion('kind', [
  z.strictObject({ id, kind: z.literal('choice'), value: z.union([z.boolean(), z.string(), z.array(z.string()).min(1).max(5)]) }),
  z.strictObject({ id, kind: z.literal('custom'), value: z.string().max(answerLimit) }),
  z.strictObject({ id, kind: z.literal('delegate') }),
  z.strictObject({ id, kind: z.literal('skip') }),
])
export type Answer = z.infer<typeof answer>

export function answerContainsKey(answer: Answer, key: string) {
  if (!('value' in answer)) return false
  const values = Array.isArray(answer.value) ? answer.value : [answer.value]
  return values.some(value => typeof value === 'string' && containsKey(value, key))
}

function matches(q: Question | undefined, a: Answer) {
  if (!q) return false
  if (a.kind === 'delegate') return q.delegable
  if (a.kind === 'skip' || a.kind === 'custom') return true
  const { value } = a
  if (q.type === 'boolean') return typeof value === 'boolean'
  if (q.type === 'single') return typeof value === 'string' && q.options.includes(value)
  return q.type === 'multiple' && Array.isArray(value) && unique(value) && value.every(item => q.options.includes(item))
}

const conflicts = z.array(z.strictObject({ id, original: z.string().trim().min(1).max(300) })).max(questionLimit)
export const clarification = z.strictObject({
  questions, answers: z.array(answer).max(questionLimit), skipped: z.boolean().optional(), conflicts: conflicts.optional(),
}).refine(data => unique(data.answers.map(a => a.id)) &&
  data.answers.every(a => matches(data.questions.find(q => q.id === a.id), a)), 'Invalid clarification answers.')
export type Clarification = z.infer<typeof clarification>

export function readyToSubmit(data: Clarification) {
  return data.questions.every(q => {
    const a = data.answers.find(a => a.id === q.id)
    return a ? a.kind !== 'custom' || !!a.value.trim() : !q.essential
  })
}

export function submitted(data: Clarification, skipped: boolean): Clarification {
  // Keep unused drafts locally so the user can return to them. Never send them on Skip.
  if (skipped) return { questions: data.questions, answers: data.answers, skipped }
  return {
    questions: data.questions,
    answers: data.questions.map(q => data.answers.find(a => a.id === q.id) ?? { id: q.id, kind: 'skip' }),
  }
}

// One projection for generation and comparison. The original idea remains in Project.idea.
export function requirements(data: Clarification) {
  return data.questions.map(({ id, text }) => {
    const answer = !data.skipped && data.answers.find(a => a.id === id)
    if (!answer || answer.kind === 'skip') return { id, text, skipped: true }
    if (answer.kind === 'delegate') return { id, text, delegated: true }
    return { id, text, answer: typeof answer.value === 'string' ? answer.value.trim() : answer.value }
  })
}

export function validConflicts(data: Clarification, idea: string) {
  const entries = data.conflicts ?? []
  const rows = requirements(data)
  return unique(entries.map(c => c.id)) && entries.every(c => idea.includes(c.original) &&
    rows.some(row => row.id === c.id && row.answer !== undefined))
}

// The selected design already carries every effective rule. Mark outdated idea text
// without replaying the questionnaire or reinstating answers changed in Discuss.
export function briefContext(idea: string, data?: Clarification) {
  return { idea, superseded: data?.conflicts?.length ? data.conflicts.map(c => c.original) : undefined }
}

export function withClarification(prompt: string, data?: Clarification) {
  if (!data) return prompt
  return 'Ignore superseded idea excerpts. Answer/ rules record clarified constraints. Assumption/ rules record delegated choices. Follow the current approved version and flag gaps or conflicts for review.\n' + prompt
}

function unreserved(card: Blueprint) {
  return !card.architecture?.contracts?.some(c => /^(?:Answer|Assumption)\//i.test(c.name))
}

const reserved = 'Leave Answer/ and Assumption/ names to the app.'

export function directResponse(count: BlueprintCount) {
  return proposalsFor(count).strict().refine(data => data.blueprints.every(unreserved), reserved)
}

export function initialResponse(count: BlueprintCount) {
  return z.union([z.strictObject({ questions }), directResponse(count)])
}

export function answerText(value: string | string[] | boolean) {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return Array.isArray(value) ? value.join(' · ') : value
}

const assumption = z.strictObject({ id, proposal: z.string().trim().min(1).max(answerLimit) })

export function clarifiedResponse(count: BlueprintCount, idea: string, data: Clarification) {
  const rows = requirements(data)
  const delegated = rows.filter(row => row.delegated)
  const answered = rows.some(row => row.answer !== undefined)
  const assumptions = z.array(assumption).length(delegated.length).refine(items =>
    delegated.every(row => items.some(item => item.id === row.id)), 'Propose one assumption per delegated ID.')
  // Materialize source answers locally. Never trust a model to copy them or approve its own choices.
  const card = blueprint.extend({
    assumptions: delegated.length ? assumptions : assumptions.default([]),
  }).refine(unreserved, reserved).transform(({ assumptions, ...design }, ctx): Blueprint => {
    const contracts = [...design.architecture?.contracts ?? []]
    const openQuestions = [...design.architecture?.openQuestions ?? []]
    for (const row of rows) {
      if (row.skipped) {
        if (!openQuestions.includes(row.text)) openQuestions.push(row.text)
      } else if (row.answer !== undefined) {
        contracts.push({ kind: 'constraint', name: 'Answer/' + row.id, rule: row.text + ' — ' + answerText(row.answer) })
      } else {
        const choice = assumptions.find(item => item.id === row.id)
        if (!choice) {
          ctx.addIssue({ code: 'custom', message: 'Missing delegated assumption.' })
          return z.NEVER
        }
        contracts.push({ kind: 'decision', name: 'Assumption/' + row.id, rule: row.text + ' — ' + choice.proposal })
      }
    }
    return { ...design, architecture: { ...design.architecture, contracts, openQuestions } }
  }).pipe(blueprint)
  return z.strictObject({
    blueprints: proposalList(count, card),
    conflicts: answered ? conflicts : conflicts.default([]),
  }).refine(result => validConflicts({ ...data, conflicts: result.conflicts }, idea),
    'Cite an exact idea excerpt and one explicitly answered ID per conflict.')
}
