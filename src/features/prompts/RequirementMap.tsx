import { useMemo } from 'react'
import type { Blueprint } from '../../lib/llm'
import { unlinkedBrief } from '../../lib/llm/requirements'
import { useProject } from '../../store'
import { currentRecord } from '../feedback/report'
import { coverage, outcomes } from './coverage'
import { checkId, designRevision, planRevision, stageIds, type PromptResult, type PromptStep } from './format'
import './coverage.css'

export function RequirementMap({ selected, prompts, idea }: { selected: Blueprint, prompts?: PromptStep[], idea: string }) {
  const planning = !!prompts
  const { projectId, feedback } = useProject()
  const attempts = useMemo(() => projectId && prompts && feedback
    ? feedback.reports.filter(currentRecord({ projectId, selected, prompts })) : [], [feedback, selected, prompts, projectId])
  const report = useMemo(() => coverage(selected, prompts ?? []), [selected, prompts])
  if (!report) return <p className="trace-note">Requirement mappings are unavailable for this older design.
    Check its requirements against the plan manually.</p>
  const gaps = unlinkedBrief(selected, idea)
  const { total, planned, checked, unresolved, rows, issue } = report
  return <details className="coverage panel">
    <summary>
      <strong>Requirements</strong>
      {planning && !issue && <>
        <span>Planning {planned}/{total}</span>
        <span>Check mapping {checked}/{total}</span>
      </>}
      {!planning && <span>{total} required</span>}
      {!!unresolved && <span className="gap">{unresolved} unresolved</span>}
      {!!gaps.length && <span className="gap">Review brief</span>}
      {issue && <span className="gap">{issue}</span>}
    </summary>
    <div>
      <p>{planning
        ? 'Counts show required items linked to stages and checks. They don’t show implementation or test results. Verified means each assigned step has a linked check and you confirmed every linked outcome.'
        : 'Review the approved scope before finalizing. Use Discuss to resolve gaps or change requirements.'}</p>
      {!!gaps.length && <div className="brief-gap">
        <strong>Brief text without a direct link</strong>
        <p>Check whether the design covers this wording. It can include context or superseded details.</p>
        {gaps.map((gap, i) => <p key={i}>{gap}</p>)}
      </div>}
      <ul>{rows.map(row => <li key={row.id}>
        <div className="trace-line">
          <b>{row.id} · v{row.version}</b>
          <small>{row.origin} · {row.category} · {row.ref}</small>
          <strong>{row.status}</strong>
        </div>
        <div>{row.text}</div>
        {attempts.map((r, i) => {
          const progress = r.requirements?.[row.id]
          if (!progress || progress === 'unreported') return null
          return <p key={i}>Agent reported {progress} · Step {r.stage} · {r.status}
            {' · '}{r.verification ? 'Automated checks for stage ' + r.verification : 'No automated result'}
            {' · '}{r.results || 'Missing result evidence'}{prompts?.[r.stage - 1].pending && ' · Review required'}</p>
        })}
        {row.source && <p>Brief · “{idea.slice(...row.source)}”</p>}
        {!!row.related?.length && <small>Related rules · {row.related.join(', ')}</small>}
        {planning && row.scope === 'Required' && <div className="trace-links">
          {!row.stages.length && <span className="gap">Missing stage</span>}
          {row.stages.map(n => <a key={n} href={'#prompt-' + n}>Step {n} · {prompts[n - 1].title}
            {!!row.checks.length && !row.checks.some(check => check.stage === n) && ' · Missing check'}</a>)}
          {!row.checks.length && <span className="gap">Missing check</span>}
          {row.checks.map(({ id, check }) => <a key={id} href={'#' + id} title={check.text}>{id}</a>)}
        </div>}
      </li>)}</ul>
    </div>
  </details>
}

function ArchivedResult({ result }: { result: PromptResult }) {
  return <>
    {result.corrective && <strong>Corrective prompt</strong>}
    <pre>{result.prompt}</pre>
    {result.checks.map((check, i) => <p key={i}>
      {result.receipt && checkId(result.receipt.stage, result, i) + ' · '}
      {check.done ? 'Checked' : 'Unchecked'} · {check.text} {check.link?.expected}
      {check.link?.requirements.length ? ' · ' + check.link.requirements.join(', ') : ''}
      {check.outcome && ' · ' + outcomes[check.outcome]}
    </p>)}
  </>
}

export function EarlierResults({ step }: { step: PromptStep }) {
  if (!step.earlier?.length) return null
  return <details className="archive"><summary>Previous work · excluded from coverage</summary>
    {step.earlier.map((result, i) => <ArchivedResult result={result} key={i}/>)}
  </details>
}

export function ArchivedPlan({ steps, design }: { steps: PromptStep[], design: Blueprint }) {
  return <details className="archive">
    <summary>Previous plan · {designRevision(design)} · Plan {planRevision(steps)} · read only</summary>
    {steps.map((step, i) => <div key={i}>
      <strong>Step {i + 1} · {step.title}</strong>
      <p>{[step.goal, step.work?.deliverable, step.provides, ...stageIds(step, design)].filter(Boolean).join(' · ')}</p>
      {step.result && <ArchivedResult result={step.result}/>}
      <EarlierResults step={step}/>
    </div>)}
  </details>
}
