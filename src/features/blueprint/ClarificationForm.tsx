import { useEffect, useRef } from 'react'
import { update, useProject } from '../../store'
import { answerContainsKey, answerLimit, answerText, readyToSubmit, requirements, type Answer, type Clarification, type Question } from './clarification'
import { generateBlueprints } from './generate'

function QuestionField({ question, number, answer, change }: {
  question: Question, number: number, answer?: Answer, change: (next?: Answer) => void,
}) {
  const { text, type, why, essential, delegable, id } = question
  const custom = answer?.kind === 'custom'
  const choices = type === 'boolean' ? [true, false] : type === 'text' ? [] : question.options
  const value = answer?.kind === 'choice' ? answer.value : undefined
  const multiple = Array.isArray(value) ? value : []
  const name = 'question-' + id

  return <fieldset className="question">
    <legend><span>{number}.</span> {text} <small>{essential ? 'Essential' : 'Optional'}</small></legend>
    {why && <p>{why}</p>}
    <div className="answer-options">
      {choices.map(option => {
        const checked = typeof option === 'string' && type === 'multiple' ? multiple.includes(option) : value === option
        return <label key={String(option)}>
          <input type={type === 'multiple' ? 'checkbox' : 'radio'} name={name} checked={checked} onChange={() => {
            if (type !== 'multiple' || typeof option !== 'string') return change({ id, kind: 'choice', value: option })
            const next = checked ? multiple.filter(item => item !== option) : [...multiple, option]
            change(next.length ? { id, kind: 'choice', value: next } : undefined)
          }}/>{answerText(option)}
        </label>
      })}
      {type !== 'text' && <label>
        <input type="radio" name={name} checked={custom} onChange={() => change({ id, kind: 'custom', value: '' })}/>
        Other
      </label>}
    </div>
    {(type === 'text' || custom) && <textarea rows={2} aria-label={'Your answer to ' + text}
      placeholder="Your answer" maxLength={answerLimit} value={custom ? answer.value : ''}
      onChange={event => change(event.target.value || type !== 'text' ? { id, kind: 'custom', value: event.target.value } : undefined)}/>}
    <div className="suggestions">
      {delegable && <button type="button" aria-pressed={answer?.kind === 'delegate'}
        onClick={() => change(answer?.kind === 'delegate' ? undefined : { id, kind: 'delegate' })}>
        Let The Architect Decide
      </button>}
      <button type="button" aria-pressed={answer?.kind === 'skip'}
        onClick={() => change(answer?.kind === 'skip' ? undefined : { id, kind: 'skip' })}>Skip question</button>
    </div>
  </fieldset>
}

export function ClarificationForm({ data, edit }: { data: Clarification, edit: () => void }) {
  const { idea, busy, error, key } = useProject()
  const heading = useRef<HTMLHeadingElement>(null)
  const ready = readyToSubmit(data)
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView({ block: 'start' })
  }, [])

  return <form className="clarification" onSubmit={event => {
    event.preventDefault()
    if (ready) generateBlueprints()
  }}>
    <p className="eyebrow">Step 02 / 04</p>
    <div className="field-heading">
      <h1 tabIndex={-1} ref={heading}>Clarify your idea</h1>
      <button type="button" onClick={edit}>Edit idea</button>
    </div>
    <p className="source-idea">{idea}</p>
    <p>Your answers replace any conflicting parts of this idea. Review AI suggestions before choosing a design.
      Keep secrets and personal details out of answers.</p>
    {data.questions.map((question, index) => <QuestionField question={question} number={index + 1} key={question.id}
      answer={data.answers.find(a => a.id === question.id)} change={next => {
        if (next && answerContainsKey(next, key)) {
          return update({ error: 'Keep the 9router API key out of your answers.' })
        }
        const answers = data.answers.filter(a => a.id !== question.id)
        if (next) answers.push(next)
        update({ clarification: { questions: data.questions, answers }, error: '' })
      }}/>)}
    {data.skipped && !busy && <p role="status">You skipped clarification. Your draft answers are still here if you want to use them.</p>}
    <p><small>{!ready && 'Answer, delegate or skip each essential question. Finish any custom answers. '}
      Unanswered questions stay open. Skip clarification ignores all answers.</small></p>
    <div className="clarification-actions">
      <button type="submit" className="primary" disabled={!ready}>
        {busy || (error && !data.skipped ? 'Retry with answers' : 'Continue with answers')}
      </button>
      <button type="button" className="secondary" onClick={() => generateBlueprints('skip')}>
        {error && data.skipped ? 'Retry without answers' : 'Skip clarification'}
      </button>
    </div>
    <small>Autosaves in this browser</small>
  </form>
}

export function RequirementsSummary({ data, historical = false }: { data: Clarification, historical?: boolean }) {
  const rows = requirements(data)
  return <div className="requirements">
    {!historical && data.conflicts?.map(({ id, original }) => {
      const row = rows.find(row => row.id === id)
      return row?.answer !== undefined && <p role="note" key={id}>
        <strong>Check this change</strong> Your answer to “{row.text}” replaces “{original}” with “{answerText(row.answer)}”.
      </p>
    })}
    <details>
      <summary>{historical ? 'Original clarification' : data.skipped ? 'Clarification skipped' : 'Your requirements'}</summary>
      {historical && <p>Applied changes take priority over these original answers.</p>}
      <dl>{rows.map(row => <div key={row.id}>
        <dt>{row.text}</dt>
        <dd>{row.answer !== undefined ? answerText(row.answer) : row.delegated ? 'Delegated to The Architect' : 'Skipped · open'}</dd>
      </div>)}</dl>
    </details>
  </div>
}
