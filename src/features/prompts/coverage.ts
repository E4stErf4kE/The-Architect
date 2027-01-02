import type { Blueprint } from '../../lib/llm'
import { requirementsOf } from '../../lib/llm/requirements'
import { checkId, mappingIssue, stageIds, type Check, type PromptStep } from './format'

export const checkKinds = {
  manual: 'Manual behavior', automated: 'Automated test', build: 'Build or static analysis',
  visual: 'Visual or usability', architecture: 'Architecture or configuration',
}
export const outcomes = {
  confirmed: 'I confirmed the expected result',
  reported: 'I report this work as implemented',
  blocked: 'I encountered a blocker',
}

type CheckRef = { id: string, stage: number, check: Check }

function status(scope: string, stages: number[], checks: CheckRef[]) {
  if (scope !== 'Required') return scope
  if (!stages.length) return 'Defined'
  if (checks.some(c => c.check.outcome === 'blocked')) return 'Blocked · user'
  if (stages.every(stage => checks.some(c => c.stage === stage)) &&
    checks.every(c => c.check.outcome === 'confirmed')) return 'Verified · user'
  if (checks.some(c => c.check.outcome === 'reported')) return 'Reported implemented · user'
  return 'Planned'
}

// Only declared relationships count. An unchecked or unconfirmed check is still a mapping.
export function coverage(card: Blueprint, steps: PromptStep[]) {
  if (!card.trace) return
  const issue = mappingIssue(steps, card, false)
  const stages = new Map<string, number[]>()
  const checks = new Map<string, CheckRef[]>()
  // Missing coverage is useful to show. Other structural errors make this snapshot unreliable.
  if (!issue) {
    steps.forEach((step, index) => {
      const ids = stageIds(step, card)
      for (const id of ids) stages.set(id, [...stages.get(id) ?? [], index + 1])
      if (step.pending) return
      const result = step.result
      if (!result?.receipt) return
      result.checks.forEach((check, i) => {
        const ref = { id: checkId(index + 1, result, i), stage: index + 1, check }
        for (const id of check.link?.requirements ?? []) {
          if (ids.includes(id)) checks.set(id, [...checks.get(id) ?? [], ref])
        }
      })
    })
  }
  const rows = requirementsOf(card).map(item => {
    const assigned = stages.get(item.id) ?? []
    const linked = checks.get(item.id) ?? []
    return { ...item, stages: assigned, checks: linked, status: status(item.scope, assigned, linked) }
  })
  const mandatory = rows.filter(row => row.scope === 'Required')
  return {
    issue, rows, total: mandatory.length,
    planned: mandatory.filter(row => row.stages.length).length,
    checked: mandatory.filter(row => row.checks.length).length,
    unresolved: rows.filter(row => row.scope === 'Unresolved').length,
  }
}

export function affectedStages(before: Blueprint, after: Blueprint, steps: PromptStep[]) {
  const next = new Map(requirementsOf(after).map(r => [r.id, r]))
  const changed = new Set(requirementsOf(before).filter(r => {
    const replacement = next.get(r.id)
    return !replacement || replacement.version !== r.version || replacement.text !== r.text
  }).map(r => r.id))
  return steps.flatMap((step, i) => stageIds(step, before).some(id => changed.has(id)) ? [i + 1] : [])
}
