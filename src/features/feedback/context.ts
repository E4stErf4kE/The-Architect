import type { Project } from '../../store'
import { designRevision, planRevision, stageIds } from '../prompts/format'
import type { ReportRecord } from './report'

// Keep only recent attempts for this stage, its prerequisites or shared requirements.
// Keep design labels on historical claims so they cannot be mistaken for current evidence.
export function relevantReports(records: ReportRecord[], project: Project, index: number) {
  const { prompts, selected } = project
  const plan = planRevision(prompts)
  const step = prompts[index]
  const ids = selected && stageIds(step, selected)
  return records.filter(r => r.plan === plan && (r.stage === index + 1 ||
    step.work?.dependsOn.includes(r.stage) || Object.keys(r.requirements ?? {}).some(id => ids?.includes(id))))
    .slice(-5).map(({ design, stage, status, summary, requirements, deviations, blockers, issues, verification, results, impact }) =>
      ({ design, stage, status, summary, requirements, deviations, blockers, issues, verification, results, impact }))
}

export function remediationContext(project: Project, index: number, corrective: boolean) {
  const { feedback, selected, prompts } = project
  const design = designRevision(selected!)
  const plan = planRevision(prompts)
  const turn = feedback?.turns.findLast(t => t.decision === 'approved' && t.plan === plan &&
    t.approvedScope?.design === design && t.approvedScope.stages.includes(index + 1))
  const result = prompts[index].result
  return {
    corrective, design, plan, followUp: turn?.proposal?.followUp, verification: turn?.proposal?.verification,
    reports: relevantReports(feedback?.reports ?? [], project, index),
    priorPrompt: result?.prompt.slice(0, 4000), priorChecks: result?.checks.slice(0, 7),
  }
}
