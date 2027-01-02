import { blueprint, type Blueprint } from '../../lib/llm'
import { requirementsOf, traceDesign } from '../../lib/llm/requirements'
import { hasDeploymentCommand } from '../../lib/llm/scope'
import { update, useProject, type Project } from '../../store'
import type { Review } from '../discuss/review'
import { affectedStages } from '../prompts/coverage'
import { checkId, currentPlan, designRevision, maxSteps, planRevision, plannedStep, stageIds, workRevision, type PromptStep } from '../prompts/format'
import { proposalSchema, type Proposal, type Turn } from './model'
import { sensitive } from './report'

export function impact(base: Blueprint, steps: PromptStep[], input: Proposal, idea: string) {
  const proposal = proposalSchema.safeParse(input).data
  if (!proposal || !steps.length || steps.length > maxSteps || !currentPlan(steps, base) || proposal.stages.some(n => !steps[n - 1])) return
  let selected = base
  let plan = steps
  const direct = new Set(proposal.stages)
  const review = new Set<number>()
  if (proposal.kind === 'plan') {
    const { stage, goal, deliverable, provides } = proposal
    const old = steps[stage - 1]
    if (!old?.work || [goal, deliverable, provides ?? ''].some(hasDeploymentCommand)) return
    const updated = { ...old, goal, provides: provides ?? old.provides, work: { ...old.work, deliverable } }
    if (!plannedStep.safeParse(updated).success) return
    plan = steps.map(step => step === old ? updated : step)
    if (planRevision(plan) === planRevision(steps)) return
    direct.add(stage)
    if (provides && old.provides && provides !== old.provides) {
      steps.forEach((step, i) => {
        if (step.result?.prompt.includes(old.provides!)) review.add(i + 1)
      })
    }
  }
  if (proposal.kind === 'revision') {
    const { ref, replacement } = proposal
    if (hasDeploymentCommand(replacement) || !steps.every(s => s.work)) return
    const contracts = base.architecture?.contracts
    const target = contracts?.find(c => c.kind + ':' + c.name === ref)
    const position = base.mvpFeatures.findIndex((_, i) => ref === 'mvp:' + (i + 1))
    if (!target && position < 0) return
    const changed = target ? {
      ...base, architecture: { ...base.architecture, contracts: contracts!.map(c => c === target ? { ...c, rule: replacement } : c) },
    } : { ...base, mvpFeatures: base.mvpFeatures.map((text, i) => i === position ? replacement : text) }
    const design = base.trace ? traceDesign({ ...changed, links: base.trace.map(({ id, ref }) => ({ id, ref })) }, idea, base) : changed
    if (!design || !blueprint.safeParse(design).success || designRevision(design) === designRevision(base)) return
    selected = design
    const original = target?.rule ?? base.mvpFeatures[position]
    for (const n of affectedStages(base, design, steps)) direct.add(n)
    const linked = requirementsOf(design).filter(r => r.related?.includes(ref))
    steps.forEach((step, i) => {
      if (step.work?.uses.includes(ref) || step.work?.covers.includes(position + 1) ||
        linked.some(r => stageIds(step, design).includes(r.id))) direct.add(i + 1)
      else if (step.result?.prompt.includes(original) || step.goal.includes(original) ||
        step.result?.checks.some(c => c.text.includes(original) || c.link?.expected.includes(original))) review.add(i + 1)
    })
  }
  const revision = designRevision(selected)
  const prompts = plan.map((step, i): PromptStep => {
    const n = i + 1
    // Propagate uncertainty through declared dependencies, never through list position.
    if (!direct.has(n) && (step.work?.dependsOn.some(d => direct.has(d) || review.has(d)) || !step.work || !direct.size)) {
      review.add(n)
    }
    const next = selected === base ? step : { ...step, revision }
    if (direct.has(n)) {
      const correct = step.attempted || step.pending === 'correct' || step.result?.checks.some(c => c.done)
      return { ...next, pending: correct ? 'correct' : 'replace' }
    }
    return review.has(n) && !step.pending ? { ...next, pending: 'review' } : next
  })
  if (!currentPlan(prompts, selected)) return
  const scope = prompts.flatMap((step, i) => {
    const stage = i + 1
    if (!direct.has(stage) && !review.has(stage)) return []
    const checks = step.result?.checks.map((_, j) => step.result?.receipt ? checkId(stage, step.result, j) : '#' + (j + 1))
    return [{ stage, action: step.pending, requirements: stageIds(step, selected), checks }]
  })
  return { selected, prompts, scope }
}

export function reviewCount(project: Project) {
  return project.messages.reduce((count, e) =>
    count + (e.role === 'user' ? 0 : e.decision === 'undone' ? 2 : Number(e.decision === 'applied')), 0)
}

export function preview(project: Project, turn: Turn) {
  const { selected, feedback, prompts } = project
  if (!selected || !turn.proposal || !feedback?.turns.includes(turn) ||
    (turn.decision && turn.decision !== 'deferred') || turn.design !== designRevision(selected) ||
    turn.plan !== planRevision(prompts) || turn.reviewCount !== reviewCount(project) ||
    turn.reportCount !== feedback.reports.length || turn.work !== workRevision(prompts)) return
  return impact(selected, prompts, turn.proposal, project.idea)
}

export function decideFeedback(turn: Turn, decision: NonNullable<Turn['decision']>) {
  const state = useProject.getState()
  const { feedback, selected, prompts, messages } = state
  if (!feedback || !selected || state.busy || state.storageError) return
  const change = preview(state, turn)
  if (!change || sensitive(JSON.stringify(turn.proposal), state.key)) return
  const approvedScope = decision === 'approved' ? {
    design: designRevision(change.selected), plan: planRevision(change.prompts), stages: change.scope.map(row => row.stage),
  } : undefined
  const turns = feedback.turns.map(item => item === turn ? { ...turn, decision, approvedScope } : item)
  const next = { feedback: { ...feedback, turns } }
  if (decision !== 'approved') return update(next)
  if (turn.proposal?.kind === 'repair') return update({ ...next, prompts: change.prompts })

  // Record the applied design in the existing Discuss/Undo graph. Keep private evidence in feedback.
  const review: Review = {
    role: 'assistant', base: selected, proposal: change.selected, decision: 'applied', beforePlan: prompts,
    implementation: true, verdict: 'caution',
    reply: (change.selected === selected ? 'Plan' : 'Architecture') + ' revision approved in Implementation assistant.',
    impact: 'Review affected implementation steps before continuing.',
  }
  update({ ...next, messages: [...messages, review], selected: change.selected, prompts: change.prompts })
}

export function resolveReview(index: number, action: 'correct' | 'replace' | 'keep') {
  const { prompts, busy, storageError } = useProject.getState()
  const step = prompts[index]
  if (busy || storageError || step?.pending !== 'review' || (step.attempted && action === 'replace')) return
  update({ prompts: prompts.map((s, i) => i === index ? { ...s, pending: action === 'keep' ? undefined : action } : s) })
}
