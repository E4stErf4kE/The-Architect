import { z } from '../zod'

const kinds = ['module', 'interface', 'config', 'security', 'convention', 'test', 'constraint', 'decision'] as const
const name = z.string().trim().min(1).max(200).regex(/^[^\r\n]+$/)
const detail = z.string().trim().min(1).max(600)
const entry = z.strictObject({ kind: z.enum(kinds), name, rule: detail })

// Part of the blueprint. Optional for simple designs and projects saved before these fields existed.
export const architecture = z.strictObject({
  contracts: z.array(entry).max(40).refine(items =>
    new Set(items.map(item => item.kind + ':' + item.name)).size === items.length,
  'Use a unique name within each contract kind.').optional(),
  openQuestions: z.array(detail).max(12).optional(),
  delegated: z.array(detail).max(12).optional(),
})

export const architectureRules = `Optionally add architecture with contracts (array of objects with kind, name and rule), openQuestions (unresolved decisions) and delegated (minor choices), both string arrays. Use kinds ${kinds.join(', ')}. Give unique exact names and concise rules with reasons. Where relevant include directories, responsibilities, routes, relationships, environment names only, access, limits and testing. Omit irrelevant fields. Never invent requirements.`

export function designRows(design?: z.infer<typeof architecture>) {
  return {
    'Technical contracts': design?.contracts?.map(({ kind, name, rule }) => `${kind} · ${name} — ${rule}`) ?? [],
    'Open questions': design?.openQuestions ?? [],
    'Delegated details': design?.delegated ?? [],
  }
}
