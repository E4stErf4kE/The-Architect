import { useEffect, useMemo, useState } from 'react'
import { useProject } from '../../store'
import { ConnectionError } from '../settings/ChatGPT'
import { agentsMarkdown, architectureMarkdown, canExport, copyText, download, promptsMarkdown } from './downloads'
import { checkId, stageIds, type Check, type PromptStep } from './format'
import { generateChecks, generatePrompts, recordOutcome, toggleCheck } from './generate'
import { RequirementMap, EarlierResults } from './RequirementMap'
import { checkKinds, outcomes } from './coverage'
import { deploymentNote, reviewPrompt } from './quality'
import './prompts.css'

function DownloadIcon() {
  return <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M10 2v11m-4-4 4 4 4-4M3 13v4h14v-4"/>
  </svg>
}

function Copy({ index }: { index: number }) {
  const [status, setStatus] = useState('Copy')
  useEffect(() => {
    if (status === 'Copy') return
    const timer = setTimeout(() => setStatus('Copy'), 2500)
    return () => clearTimeout(timer)
  }, [status])

  return <button type="button" className="secondary" aria-live="polite" onClick={async () => {
    const { prompts, selected, projectId } = useProject.getState()
    const prompt = selected && copyText(prompts, index, selected, projectId)
    if (!prompt || !canExport(prompt)) return
    try {
      await navigator.clipboard.writeText(prompt)
      setStatus('Copied')
    } catch {
      setStatus('Copy failed. Select the text to copy.')
    }
  }}>
    <svg width="15" height="16" viewBox="0 0 18 19" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <rect x="6" y="6" width="10" height="11" rx="2"/><path d="M3.5 13H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v.5"/>
    </svg>
    {status}
  </button>
}

export function PromptCard({ step, index }: { step: PromptStep, index: number }) {
  const { result, error, title, goal } = step
  const generation = useProject(state => state.generation)
  const blueprint = useProject(state => state.selected)
  const count = useProject(state => state.prompts.length)
  const { deploy, notes } = useMemo(() => reviewPrompt(step, index, count, blueprint), [step, index, count, blueprint])
  const writing = generation?.index === index
  const ids = blueprint?.trace && stageIds(step, blueprint)
  const missing = ids?.some(id => !result?.checks.some(c => c.link?.requirements.includes(id)))
  const id = 'prompt-' + (index + 1)
  return <article className="panel prompt" aria-labelledby={id}>
    <div className="prompt-row">
      <h2 id={id}><span>{String(index + 1).padStart(2, '0')}</span>{title}</h2>
      <div className="prompt-actions">
        {writing && <small>Writing…</small>}
        {!writing && (result || error) && <button type="button" className="regenerate" disabled={!!generation}
          onClick={() => generatePrompts(index)}>Regenerate</button>}
        {result && <Copy key={result.prompt} index={index}/>}
      </div>
    </div>
    {!result && <p>{goal}</p>}
    {ids && <div className="trace-links">{ids.length ? ids.map(id => <b key={id}>{id}</b>) : <small>Foundation or supporting work</small>}</div>}
    {step.work && <small>Deliverable — {step.work.deliverable}
      {step.work.dependsOn.length > 0 && ' · Requires ' + step.work.dependsOn.join(', ')}</small>}
    {error && !writing && <ConnectionError message={error} previous={!!result}/>}
    {result && <>
      <pre>{result.prompt}</pre>
      {deploy && <small className="scope-warning" role="note">{deploymentNote}</small>}
      <small>Update ta_report.md after every attempt. Copy and PROMPTS.md include this step’s report template.</small>
      {notes.length > 0 && <div className="prompt-review" role="note">
        <span>Review before use</span>
        <ul>{notes.map(note => <li key={note}>{note}</li>)}</ul>
      </div>}
      {step.provides && <small>Planned interface — {step.provides}</small>}
      {result.checks.length ? <fieldset className="checks">
        <legend>How to check <small>{result.checks.filter(check => check.done).length} / {result.checks.length}</small></legend>
        {result.receipt && <p className="trace-note">Ticks record progress. After checking, you can record the outcome for the linked requirements.</p>}
        {result.checks.map(({ text, done, link, outcome }, i) => {
          const id = result.receipt && checkId(index + 1, result, i)
          return <div className="check-item" id={id} tabIndex={id ? -1 : undefined} key={id ?? i}>
            {id && <small>{id} · {link ? checkKinds[link.kind] : 'Manual'} · {link?.requirements.join(', ') || 'Unmapped'}</small>}
            <label>
              <input type="checkbox" checked={done} disabled={writing} onChange={() => toggleCheck(index, i)}/>
              <span>{text}{link && ' Expected — ' + link.expected}</span>
            </label>
            {done && !!link?.requirements.length && <select aria-label={'Outcome for ' + id}
              value={outcome ?? ''} disabled={writing}
              onChange={e => recordOutcome(index, i, e.target.value as Check['outcome'] || undefined)}>
              <option value="">Progress only</option>
              {Object.entries(outcomes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>}
          </div>
        })}
      </fieldset> : null}
      {(!result.checks.length || missing) && <div className="prompt-actions">
        <button type="button" className="secondary" disabled={!!generation} onClick={() => generateChecks(index)}>
          {result.checks.length ? 'Regenerate checks' : 'Generate checks'}
        </button>
        {!!result.checks.length && <small>Some assignments have no linked check here. Replacing checks archives ticked progress.</small>}
      </div>}
      <EarlierResults step={step}/>
    </>}
  </article>
}

export function Prompts() {
  const { prompts, selected, generation, busy, error, idea, projectId } = useProject()
  const ready = prompts.filter(step => step.result).length
  const complete = !!ready && ready === prompts.length
  const checks = prompts.flatMap(step => step.result?.checks ?? [])
  const firstError = prompts.findIndex(step => step.error)
  if (!selected) return null

  return <>
    <div className="prompt-row">
      <div>
        <p className="eyebrow">Step 04 / 04</p>
        <h1>Implementation prompts</h1>
        <p>{selected.name}</p>
      </div>
      <div className="prompt-actions downloads">
        <button type="button" disabled={!complete || !!generation} onClick={() => download('PROMPTS.md', promptsMarkdown(prompts, selected, projectId))}>
          <DownloadIcon/><span className="sr-only">Download </span>PROMPTS.md
        </button>
        <button type="button" onClick={() => download('AGENTS.md', agentsMarkdown(selected))}>
          <DownloadIcon/><span className="sr-only">Download </span>AGENTS.md
        </button>
        <button type="button" onClick={() => download('ARCHITECTURE.md', architectureMarkdown(selected))}>
          <DownloadIcon/><span className="sr-only">Download </span>ARCHITECTURE.md
        </button>
      </div>
    </div>
    <RequirementMap selected={selected} prompts={prompts} idea={idea}/>
    <div className="prompt-progress">
      <div className="prompt-row">
        <div role="status">
          <strong>{generation ? busy : complete ? 'All prompts ready' : error ? 'Planning failed' : 'Generation paused'}</strong>
          {prompts.length > 0 && <small>{complete && checks.length
            ? `${checks.filter(check => check.done).length} of ${checks.length} checks complete`
            : `${ready} of ${prompts.length} prompts ready`}</small>}
          {firstError >= 0 && !generation && <a href={'#prompt-' + (firstError + 1)}>Review step {firstError + 1}</a>}
        </div>
        {generation
          ? <button type="button" className="secondary" onClick={() => generation.controller.abort()}>Cancel</button>
          : !complete && <button type="button" className="primary" onClick={() => generatePrompts()}>Resume</button>}
      </div>
      {error && <ConnectionError message={error}/>}
      {!!prompts.length && <progress aria-label="Prompts ready" value={ready} max={prompts.length}/>}
    </div>
    {prompts.map((step, i) => <PromptCard key={i} step={step} index={i}/>)}
  </>
}
