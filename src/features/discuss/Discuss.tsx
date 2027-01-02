import { memo, useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { generatePrompts } from '../prompts/generate'
import { affectedStages } from '../prompts/coverage'
import { ArchivedPlan, RequirementMap } from '../prompts/RequirementMap'
import { run, useProject } from '../../store'
import { CompactBlueprint } from '../blueprint/BlueprintCard'
import { RequirementsSummary } from '../blueprint/ClarificationForm'
import { Changes } from './Changes'
import { ConnectionError } from '../settings/ChatGPT'
import { decide, review, type Review } from './review'
import './discuss.css'

const verdicts = { agree: 'Agree', caution: 'Caution', alternative: 'Alternative' }
const decisions = { applied: 'Applied', rejected: 'Rejected', undone: 'Undone' }

export const ReviewMessage = memo(function ReviewMessage({ entry, current }: { entry: Review, current: boolean }) {
  const { reply, verdict, impact, base, proposal, decision } = entry
  const steps = useProject(state => state.prompts)
  const affected = proposal && current && !decision ? affectedStages(base, proposal, steps) : []
  const changes = proposal && <Changes before={base} after={proposal}/>
  return <div className="review-message">
    <div className="review-heading">
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 18 12 2l10 16-10 5zM12 2v21M2 18l10-5 10 5"/>
      </svg>
      <strong>Design reviewer</strong>
      <span className={'verdict ' + verdict}>{verdicts[verdict]}</span>
    </div>
    <div className="review-text">
      <Markdown remarkPlugins={[remarkGfm]} skipHtml disallowedElements={['img']} components={{
        // Markdown clears unsafe URLs. An empty href would still reload the page.
        a: ({ href, title, children }) => href ? <a href={href} title={title}>{children}</a> : children,
        table: ({ children }) => (
          <div className="review-table" role="region" aria-label="Review table" tabIndex={0}>
            <table>{children}</table>
          </div>
        ),
      }}>{reply}</Markdown>
    </div>
    <p className="impact"><strong>Impact</strong> {impact}</p>
    {proposal && (decision || !current
      ? <details className="past-proposal">
          <summary>{decision ? decisions[decision] : 'Outdated'} · View changes</summary>
          {changes}
        </details>
      : <div className="proposal">
          <h2>Proposed changes</h2>
          {changes}
          {!!steps.length && <p>Apply archives the current plan and checks. Finalize again for a new plan.
            {!!affected.length && ' Changed requirements affect steps ' + affected.join(', ') + '.'}</p>}
          <div className="proposal-actions">
            <button type="button" className="primary" onClick={() => decide(entry, 'applied')}>Apply</button>
            <button type="button" className="secondary" onClick={() => decide(entry, 'rejected')}>Reject</button>
          </div>
        </div>)}
    {entry.beforePlan && <ArchivedPlan design={base} steps={entry.beforePlan}/>}
    {entry.afterPlan && proposal && <ArchivedPlan design={proposal} steps={entry.afterPlan}/>}
  </div>
})

export function Discuss() {
  const { idea, clarification, selected, messages, busy, error } = useProject()
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const applied = messages.findLast(entry => entry.role === 'assistant' && entry.decision === 'applied')

  useEffect(() => {
    if (pending || messages.length > 1) log.current?.lastElementChild?.scrollIntoView({ block: 'nearest' })
  }, [pending, messages.length])

  if (!selected) return null

  async function send() {
    const content = draft.trim()
    if (!content || !selected || busy) return
    setPending(content)
    await run('Reviewing…', async signal => {
      const result = await review(selected, [...messages, { role: 'user', content }], idea, signal, clarification)
      setDraft('')
      return result
    })
    setPending('')
    input.current?.focus({ preventScroll: true })
  }

  return <>
    <div className="discussion-heading">
      <div>
        <p className="eyebrow">Step 03 / 04</p>
        <h1>Discuss your blueprint</h1>
      </div>
      <button className="primary" disabled={!!busy || !!draft.trim()} onClick={() => {
        window.scrollTo(0, 0)
        generatePrompts()
      }}>Finalize</button>
    </div>
    {clarification && <RequirementsSummary data={clarification} historical/>}
    <RequirementMap selected={selected} idea={idea}/>
    <CompactBlueprint blueprint={selected} id="current-blueprint">
      <button className="undo" type="button" disabled={!!busy || !applied} title="Undo the last applied change"
        onClick={() => {
          if (applied?.role !== 'assistant') return
          if (applied.implementation && !window.confirm('Restore the earlier design, plan and checks? The current plan will be archived. Review any implementation since approval.')) return
          decide(applied, 'undone')
        }}>
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m7 3-5 5 5 5M2 8h10a5 5 0 0 1 0 10H9"/>
        </svg>
        Undo
      </button>
    </CompactBlueprint>
    <fieldset className="panel discussion" disabled={!!busy}>
      <div role="log" aria-label="Blueprint discussion" ref={log}>
        {messages.map((entry, i) => entry.role === 'user'
          ? <div className="user" key={i}><strong>You</strong>{entry.content}</div>
          : <ReviewMessage key={i} entry={entry} current={entry.base === selected}/>)}
        {pending && <div className="user"><strong>You</strong>{pending}</div>}
        {busy && <p role="status">{busy}</p>}
      </div>
      {error && <ConnectionError message={error}/>}
      {!messages.length && !busy && <button type="button" className="secondary retry"
        onClick={() => run('Reviewing blueprint…', signal => review(selected, [], idea, signal, clarification))}>Retry review</button>}
      <form className="composer" onSubmit={event => { event.preventDefault(); send() }}>
        <label htmlFor="feedback" className="sr-only">Your feedback</label>
        <textarea ref={input} id="feedback" rows={2} maxLength={8000} value={pending ? '' : draft}
          placeholder="Suggest a change or ask a question…"
          onChange={event => setDraft(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              send()
            }
          }}/>
        <button type="submit" className="primary" disabled={!draft.trim()}>
          Send
          <svg width="17" height="17" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m3 8 6-6 6 6M9 2v14"/>
          </svg>
        </button>
      </form>
    </fieldset>
  </>
}
