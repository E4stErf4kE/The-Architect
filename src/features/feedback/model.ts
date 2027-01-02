import { z } from '../../lib/zod'
import { recordSchema } from './report'

const text = z.string().trim().min(1).max(600)
const stage = z.int().positive()
const stages = z.array(stage).max(50).refine(list => new Set(list).size === list.length)
export const kinds = ['Implementation detail', 'Compatible adjustment', 'Architectural deviation',
  'Requirement violation', 'Blocking issue'] as const
const finding = z.strictObject({
  kind: z.enum(kinds), certainty: z.enum(['reported', 'observed in file', 'suspected']),
  evidence: text, concern: text, action: text, stages,
})
const common = {
  origin: z.enum(['current stage', 'earlier stage', 'instructions', 'architecture', 'unknown']),
  evidence: text, reason: text, benefits: text, risks: text, verification: text, followUp: text, stages,
}
export const proposalSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('repair'), ...common }).refine(p => p.stages.length > 0),
  z.strictObject({ kind: z.literal('revision'), ...common, ref: text, replacement: text }),
  z.strictObject({ kind: z.literal('plan'), ...common, stage, goal: text,
    deliverable: z.string().trim().min(1).max(400),
    provides: z.string().trim().min(1).max(180).regex(/^[^\r\n]+$/).optional() }),
])
export type Proposal = z.infer<typeof proposalSchema>
export const analysis = z.strictObject({
  reply: z.string().trim().min(1).max(6000),
  reportFacts: text.optional(), fileEvidence: text.optional(), missing: text.optional(),
  findings: z.array(finding).max(12), proposal: proposalSchema.nullable(),
})
const label = z.string().regex(/^[0-9a-f]{8}$/)
const turnSchema = analysis.extend({
  question: z.string().trim().min(1).max(4000), stage, design: label, plan: label, work: label,
  reviewCount: z.int().nonnegative(), reportCount: z.int().nonnegative(),
  files: z.array(z.string().min(1).max(120)).max(4),
  approvedScope: z.strictObject({ design: label, plan: label, stages }).optional(),
  decision: z.enum(['approved', 'rejected', 'deferred']).optional(),
})
export type Turn = z.infer<typeof turnSchema>
export const feedbackSchema = z.strictObject({
  turns: z.array(turnSchema).max(100), reports: z.array(recordSchema).max(500),
})
export type Feedback = z.infer<typeof feedbackSchema>
export const emptyFeedback: Feedback = { turns: [], reports: [] }
