import { useMemo, useRef, useState } from 'react'
import { update, useProject } from '../../store'
import { Changes } from '../discuss/Changes'
import '../discuss/discuss.css'
import { prepare, sendFeedback } from './assistant'
import { attach, type Attachment } from './files'
import { decideFeedback, preview } from './impact'
import { emptyFeedback, type Turn } from './model'
import { currentRecord, reportRules, template, type ReportRecord } from './report'
import './assistant.css'

function RecordDetails({ record }: { record: ReportRecord }) {
  const { requirements, ...fields } = record
  return <details className="attempt">
    <summary>Step {record.stage} · {record.status} · {record.summary}</summary>
    {Object.entries(fields).map(([label, text]) => <div key={label}><b>{label}</b> · {text}</div>)}
    {Object.entries(requirements ?? {}).map(([id, value]) => <div key={id}>{id} · {value}</div>)}
  </details>
}

function ProposalCard({ turn }: { turn: Turn }) {
  const state = useProject()
  const proposal = turn.proposal
  if (!proposal || !state.selected) return null
  const change = preview(state, turn)
  const revise = proposal.kind === 'revision'
  const plan = proposal.kind === 'plan'
  const done = turn.decision === 'approved' || turn.decision === 'rejected'
  return <div className="proposal">
    <h2>{revise ? 'Revise the architecture' : plan ? 'Revise a planned step' : 'Restore compliance'} · {done ? turn.decision : change ? turn.decision ?? 'proposed' : 'outdated'}</h2>
    <p><b>Likely origin</b> · {proposal.origin} · {proposal.reason}</p>
    <p><b>Evidence cited</b> · {proposal.evidence}</p>
    <p><b>Benefit</b> · {proposal.benefits}</p>
    <p><b>Risk</b> · {proposal.risks}</p>
    <p><b>Follow-up</b> · {proposal.followUp}</p>
    <p><b>Verify</b> · {proposal.verification}</p>
    {plan && <div className="changes">
      <strong>Step {proposal.stage}</strong>
      {change && <del>{[state.prompts[proposal.stage - 1].goal, state.prompts[proposal.stage - 1].work?.deliverable,
        proposal.provides && state.prompts[proposal.stage - 1].provides].filter(Boolean).join(' · ')}</del>}
      <ins>{[proposal.goal, proposal.deliverable, proposal.provides].filter(Boolean).join(' · ')}</ins>
    </div>}
    {change ? <>
      {revise && <Changes before={state.selected} after={change.selected}/>}
      <h3>Proposed scope</h3>
      {change.scope.map(({ stage, action, checks, requirements }) => <div key={stage}>
        <a href={'#prompt-' + stage}>Step {stage}</a> · {action === 'correct' ? 'Correct existing work' :
          action === 'review' ? 'Review possible impact' : 'Replace instructions'} · {state.prompts[stage - 1].title}
        <small>{[...requirements, ...checks ?? []].join(' · ')}</small>
      </div>)}
      <p>Other steps stay as they are. Dependencies can be incomplete. Review any additional impact.
        Approval {revise ? 'updates the approved design and flags these steps' : plan ? 'updates this plan and flags these steps' : 'flags these steps under the current design'}.
        Generate each prompt separately after review.</p>
      <div className="proposal-actions">
        <button className="secondary" onClick={() => decideFeedback(turn, 'rejected')}>Reject</button>
        {!turn.decision && <button className="secondary" onClick={() => decideFeedback(turn, 'deferred')}>Defer</button>}
        <button className="primary" onClick={() => decideFeedback(turn, 'approved')}>
          {revise ? 'Approve revision' : plan ? 'Approve plan edit' : 'Approve repair scope'}
        </button>
      </div>
    </> : <>
      {revise && <p>{proposal.ref} · {proposal.replacement}</p>}
      {turn.approvedScope && <p>Approved for design {turn.approvedScope.design} · Steps {turn.approvedScope.stages.join(', ')}</p>}
      {!done && <p>The project or evidence changed. Ask for a fresh review.</p>}
    </>}
  </div>
}

function Conversation({ turn }: { turn: Turn }) {
  return <>
    <div className="user"><strong>You · Step {turn.stage} · {turn.design}</strong>{turn.question}
      {!!turn.files.length && <small>{turn.files.join(' · ')}</small>}
    </div>
    <div className="review-message">
      <strong>Assistant analysis</strong>
      <div className="analysis-text">{turn.reply}</div>
      {turn.reportFacts && <p><b>Reported</b> · {turn.reportFacts}</p>}
      {turn.fileEvidence && <p><b>File observations</b> · {turn.fileEvidence}</p>}
      {turn.missing && <p><b>Unverified or missing</b> · {turn.missing}</p>}
      {turn.findings.map((f, i) => <div className="brief-gap" key={i}>
        <strong>{f.kind} · {f.certainty}</strong>
        {!!f.stages.length && <small>Steps {f.stages.join(', ')}</small>}
        <p>{f.concern}</p><p>Evidence · {f.evidence}</p><p>Suggested action · {f.action}</p>
      </div>)}
      <ProposalCard turn={turn}/>
    </div>
  </>
}

function Chat() {
  const state = useProject()
  const { projectId, selected, prompts, busy, storageError, key, feedback = emptyFeedback } = state
  const [index, select] = useState(0)
  const [draft, setDraft] = useState('')
  const [files, setFiles] = useState<Attachment[]>([])
  const [acceptedPlan, accept] = useState<typeof prompts>()
  const accepted = acceptedPlan === prompts
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const log = useRef<HTMLDivElement>(null)
  const question = draft.trim() || (files.length ? 'Analyze the attached evidence and recommend next steps.' : '')
  const input = useMemo(() => {
    try { return prepare(state, index, question, files) }
    catch (error) { return { error: error instanceof Error ? error.message : 'Check your attachments.' } }
  }, [state, index, question, files])
  if (!selected || !projectId || !prompts[index]) return null
  const snapshot = { projectId, selected, prompts }
  const matches = currentRecord(snapshot)
  const blocked = 'error' in input || !!(input.fresh.length ? !accepted : input.duplicates)
  function replace(next: Attachment[]) {
    setFiles(next)
    accept(undefined)
    setError('')
  }
  async function submit() {
    if (reading || busy || !question || blocked) return
    setError('')
    if (await sendFeedback(index, question, files, accepted)) {
      replace([])
      setDraft('')
      requestAnimationFrame(() => log.current?.lastElementChild?.scrollIntoView({ block: 'nearest' }))
    } else if (!useProject.getState().error) setError('Analysis cancelled. Your draft and files are ready to retry.')
  }
  return <fieldset className="discussion" disabled={!!busy || reading || !!storageError}>
    <div className="feedback-intro">
      <p>Ask about a step or share ta_report.md. The Architect can’t see your project files, enforce reporting or run checks.
        Agent claims and AI analysis need your verification.</p>
      <label htmlFor="assistant-step">Implementation step</label>
      <select id="assistant-step" value={index} onChange={e => { select(Number(e.target.value)); accept(undefined) }}>
        {prompts.map((p, i) => <option key={i} value={i}>{i + 1} · {p.title}</option>)}
      </select>
      <details className="attempt">
        <summary>Report format and step template</summary>
        <p>{reportRules}</p>
        <pre>{template(snapshot, index)}</pre>
      </details>
      {!!feedback.reports.length && <details className="attempt">
        <summary>Accepted attempts · {feedback.reports.length}</summary>
        {feedback.reports.map((record, i) => <div key={i}>
          <small>{matches(record) ? 'Current references' : 'Historical or uncertain references'}</small>
          <RecordDetails record={record}/>
        </div>)}
      </details>}
    </div>
    <div role="log" aria-label="Implementation discussion" ref={log}>
      {feedback.turns.map((turn, i) => <Conversation turn={turn} key={i}/>)}
    </div>
    <form onSubmit={e => { e.preventDefault(); submit() }}>
      <label htmlFor="assistant-input">Ask the implementation assistant</label>
      <textarea id="assistant-input" maxLength={4000} rows={3} value={draft}
        placeholder="What is blocking this step? Which checks should I run?"
        onChange={e => setDraft(e.target.value)}/>
      <label htmlFor="assistant-files">Attach report or project files</label>
      <small id="attachment-policy">Choose up to four UTF-8 text, source or configuration files. 48 KiB each, 64 KiB total.
        Remove secrets and personal data first. Detection can miss sensitive content.</small>
      <input id="assistant-files" type="file" multiple aria-describedby="attachment-policy" onChange={async e => {
        const chosen = Array.from(e.target.files ?? [])
        e.target.value = ''
        setReading(true)
        try { replace(await attach(files, chosen, key)) }
        catch (err) { setError(err instanceof Error ? err.message : 'Could not read files.') }
        finally { setReading(false) }
      }}/>
      {files.map(f => <div className="file-row" key={f.name}>
        <details><summary>{f.name} · {f.bytes} bytes</summary><pre>{f.text}</pre></details>
        <button type="button" className="delete" aria-label={'Remove ' + f.name}
          onClick={() => replace(files.filter(item => item !== f))}>Remove</button>
      </div>)}
      {error && <div role="alert">{error}</div>}
      {'error' in input ? <div role="alert">{input.error}</div> : <>
        {!!input.duplicates && <p>{input.duplicates} duplicate attempts excluded. {!input.fresh.length && 'Remove this report to continue.'}</p>}
        {!!input.fresh.length && <div className="brief-gap">
          {input.fresh.map((record, i) => <RecordDetails key={i} record={record}/>)}
          {input.warnings.map(warning => <p key={warning}>{warning}</p>)}
          <label><input type="checkbox" checked={accepted} onChange={e => accept(e.target.checked ? prompts : undefined)}/>
            I reviewed these attempts and accept them as agent claims for this project, including any uncertainties.</label>
        </div>}
        <small>Request size · {input.size.toLocaleString()} characters including project context</small>
      </>}
      <small>Send shares the question, project context, new report records and selected source text with {state.chatgpt ? 'ChatGPT' : '9router'}.
        Chat, filenames, analysis and accepted records are saved unencrypted in this browser. Replies may quote files.
        Raw files leave the form on success or navigation.</small>
      <div className="prompt-actions">
        {feedback.turns.length > 0 && <button type="button" className="delete" onClick={() => {
          if (!window.confirm('Clear all assistant messages, proposals and report records? Approved designs, flagged stages, attempt markers and prompt history remain.')) return
          update({ feedback: undefined, error: '' })
          replace([])
          setDraft('')
        }}>Clear feedback</button>}
        <button className="primary" type="submit" disabled={!question || blocked}>{reading ? 'Reading…' : 'Send to assistant'}</button>
      </div>
    </form>
  </fieldset>
}

export function ImplementationAssistant() {
  const [opened, setOpened] = useState(false)
  return <details className="assistant panel" onToggle={event => { if (event.currentTarget.open) setOpened(true) }}>
    <summary><strong>Implementation assistant</strong> <small>Optional · Ask a question or review ta_report.md</small></summary>
    {opened && <Chat/>}
  </details>
}
