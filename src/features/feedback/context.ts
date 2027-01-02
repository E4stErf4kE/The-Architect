import type { Project } from '../../store'
import { designRevision, planRevision, savedCheck, stageIds } from '../prompts/format'
import type { ReportRecord } from './report'

// Keep only recent attempts for this stage, its prerequisites or shared requirements.
// Keep design labels on historical claims so they cannot be mistaken for current evidence.
export function relevantReports(records: ReportRecord[], project: Project, index: number) {
  const { prompts, selected } = project
  const currentPlan = planRevision(prompts)
  const currentDesign = selected && designRevision(selected)
  const plans = new Set([currentPlan])
  // Only narrow edits preserve stage positions. Stop at any broader Discuss replan.
  for (const review of project.messages.slice().reverse()) {
    if (review.role === 'user' || review.decision !== 'applied') continue
    if (!review.implementation || !review.beforePlan) break
    plans.add(planRevision(review.beforePlan))
  }
  const step = prompts[index]
  const ids = selected && stageIds(step, selected)
  return records.filter(r => r.version === 1 && r.project && r.design && r.plan && plans.has(r.plan) &&
    prompts[r.stage - 1] && (r.stage === index + 1 ||
    step.work?.dependsOn.includes(r.stage) || Object.keys(r.requirements ?? {}).some(id => ids?.includes(id))))
    .slice(-5).map(({ design, plan, stage, status, summary, requirements, deviations, blockers, issues, verification, results, impact }) =>
      ({ design, plan, stage, status, summary, requirements, deviations, blockers, issues, verification, results, impact,
        historical: design !== currentDesign || plan !== currentPlan }))
}

export function remediationContext(project: Project, index: number, corrective: boolean) {
  const { feedback, selected, prompts } = project
  const design = designRevision(selected!)
  const plan = planRevision(prompts)
  const turn = feedback?.turns.findLast(t => t.decision === 'approved' && t.approvedScope?.plan === plan &&
    t.approvedScope?.design === design && t.approvedScope.stages.includes(index + 1))
  const result = prompts[index].result
  return {
    corrective, design, plan, followUp: turn?.proposal?.followUp, verification: turn?.proposal?.verification,
    reports: relevantReports(feedback?.reports ?? [], project, index),
    priorPrompt: result?.prompt.slice(0, 4000), priorChecks: result?.checks.slice(0, 7).map(c => savedCheck.parse(c)),
  }
}
