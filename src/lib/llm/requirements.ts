import { z } from '../zod'
import type { Blueprint } from './index'

export const requirementId = z.string().regex(/^REQ-(?:00[1-9]|0[1-9]\d|[1-9]\d{2,6})$/)
export const questionId = z.string().regex(/^[a-z][a-z0-9_-]{0,31}$/)
const category = z.enum(['functional', 'non-functional', 'security', 'ux', 'technical', 'portability'])
const ref = z.string().min(1).max(220).regex(/^[^\r\n]+$/)
const distinct = (items: string[]) => new Set(items).size === items.length
const related = z.array(ref).max(12).refine(distinct).optional()
const item = z.strictObject({
  id: requirementId, version: z.int().positive(), ref, category, related,
  skippedQuestion: questionId.optional(),
  source: z.tuple([z.int().nonnegative(), z.int().positive()]).optional(),
})
export const trace = z.array(item).min(1).max(112)
export type Requirement = z.infer<typeof item>

// Only hints cross the inference boundary. The browser allocates IDs and versions.
export const links = z.array(z.strictObject({
  ref, id: requirementId.optional(), category: category.optional(), related,
  quote: z.string().trim().min(1).max(400).optional(),
})).max(112).refine(items => distinct(items.map(i => i.ref)), 'Duplicate requirement target.')

export const linkRules = `Include links on each blueprint. Each entry has ref (mvp:1, optional:1, open:1 or exact kind:name for a security or constraint rule), category (functional, non-functional, security, ux, technical or portability), optional quote (verbatim excerpt from the idea, max 400) and optional related (exact kind:name contract references). Use one entry per target. Account for every material user requirement in MVP or named rules. Flag gaps as open questions. Never invent a quote or promote optional ideas. Leave minor choices out.`

type Target = { ref: string, text: string, category: Requirement['category'] }
function targets(card: Blueprint): Target[] {
  const rows: Target[] = []
  function list(prefix: string, items?: string[]) {
    items?.forEach((text, i) => rows.push({ ref: prefix + ':' + (i + 1), text, category: 'functional' }))
  }
  list('mvp', card.mvpFeatures)
  for (const { kind, name, rule } of card.architecture?.contracts ?? []) {
    if (kind === 'security' || kind === 'constraint' || (kind === 'decision' && name.startsWith('Assumption/'))) {
      rows.push({ ref: kind + ':' + name, text: rule, category: kind === 'security' ? 'security' : 'technical' })
    }
  }
  list('open', card.architecture?.openQuestions)
  list('optional', card.optionalFeatures)
  return rows
}

export function scopeOf(ref: string) {
  return ref.startsWith('open:') ? 'Unresolved' : ref.startsWith('optional:') ? 'Optional' : 'Required'
}

export function sourceOf(r: Requirement) {
  if (r.skippedQuestion) return 'Originally skipped · ' + r.skippedQuestion
  if (r.ref.startsWith('constraint:Answer/')) return r.version === 1 ? 'Clarification' : 'Revised clarification'
  if (r.ref.startsWith('decision:Assumption/')) return r.version === 1 ? 'Delegated' : 'Revised assumption'
  return r.source ? 'Brief' : 'Design'
}

export function requirementsOf(card: Blueprint) {
  const fields = new Map(targets(card).map(t => [t.ref, t.text]))
  return (card.trace ?? []).map(r => ({ ...r, text: fields.get(r.ref) ?? '', scope: scopeOf(r.ref), origin: sourceOf(r) }))
}

function contractNames(card: Blueprint) {
  return new Set(card.architecture?.contracts?.map(c => c.kind + ':' + c.name))
}

export function validTrace(card: Blueprint, idea?: string) {
  if (!card.trace) return true
  const names = contractNames(card)
  const refs = new Set(targets(card).map(t => t.ref))
  return refs.size === card.trace.length && distinct(card.trace.map(r => r.id)) && distinct(card.trace.map(r => r.ref)) &&
    card.trace.every(r => refs.has(r.ref) && r.related?.every(name => names.has(name)) !== false &&
      (!r.source || (r.source[1] > r.source[0] && (idea === undefined || r.source[1] <= idea.length))))
}

// Compare named rules by name and list items by content, never by their current position.
// Explicit reviewer links preserve identity across an edit, promotion or resolution.
export function traceDesign(input: Blueprint & { links?: z.infer<typeof links> }, idea: string,
  base?: Blueprint, highWater = 0): Blueprint | undefined {
  const { links: hints = [], ...card } = input
  const fields = targets(card)
  const old = base ? requirementsOf(base) : []
  const used = new Set<string>()
  const assigned = new Map<Target, typeof old[number]>()
  const names = contractNames(card)
  const byRef = new Map(hints.map(h => [h.ref, h]))
  if (hints.some(h => !fields.some(t => t.ref === h.ref) || (h.quote && !idea.includes(h.quote)) ||
    h.related?.some(name => !names.has(name)))) return
  // Reserve all unmodified matches first so an insertion cannot steal a later ID.
  for (const field of fields) {
    const prior = old.find(r => !used.has(r.id) && (/^(mvp|optional|open):/.test(field.ref)
      ? r.scope === scopeOf(field.ref) && r.text === field.text && r.ref.split(':')[0] === field.ref.split(':')[0]
      : r.ref === field.ref))
    if (prior) {
      assigned.set(field, prior)
      used.add(prior.id)
    }
  }
  let next = Math.max(highWater, ...old.map(r => Number(r.id.slice(4))))
  const items: Requirement[] = []
  for (const field of fields) {
    const hint = byRef.get(field.ref)
    let prior = assigned.get(field)
    if (hint?.id && hint.id !== prior?.id) {
      if (prior || used.has(hint.id)) return
      prior = old.find(r => r.id === hint.id)
      if (!prior) return
      used.add(prior.id)
    }
    const quote = hint?.quote ?? (!prior && idea.includes(field.text) ? field.text : undefined)
    const start = quote ? idea.indexOf(quote) : -1
    const source: Requirement['source'] = quote ? [start, start + quote.length] : prior?.source
    const related = hint?.related ?? prior?.related?.filter(name => names.has(name))
    const category = hint?.category ?? prior?.category ?? field.category
    const changed = prior && (prior.text !== field.text || prior.scope !== scopeOf(field.ref) ||
      prior.category !== category || JSON.stringify(prior.related) !== JSON.stringify(related) ||
      JSON.stringify(prior.source) !== JSON.stringify(source) ||
      (prior.ref !== field.ref && !field.ref.startsWith('mvp:') && !field.ref.startsWith('optional:') && !field.ref.startsWith('open:')))
    items.push({
      id: prior?.id ?? 'REQ-' + String(++next).padStart(3, '0'),
      version: prior ? prior.version + Number(changed) : 1, ref: field.ref, category, related, source,
      skippedQuestion: prior?.skippedQuestion,
    })
  }
  return { ...card, trace: items }
}

// Unlinked text is a review cue, not proof of a missing requirement.
export function unlinkedBrief(card: Blueprint, idea: string) {
  const ranges = (card.trace ?? []).flatMap(r => r.source ? [r.source] : []).sort((a, b) => a[0] - b[0])
  const gaps: string[] = []
  let cursor = 0
  for (const [start, end] of ranges) {
    if (start > cursor) gaps.push(idea.slice(cursor, start))
    cursor = Math.max(cursor, end)
  }
  gaps.push(idea.slice(cursor))
  return gaps.map(s => s.trim().replace(/^[.,。;!?]+\s+/, '')).filter(s => /[\p{L}\p{N}]/u.test(s))
}
