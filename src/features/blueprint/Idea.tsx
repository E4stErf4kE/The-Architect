import { lazy, useEffect, useRef, useState } from 'react'
import { blueprintCounts } from '../../lib/llm'
import { update, useProject } from '../../store'
import { containsKey } from '../../lib/llm/router'
import { editIdea as edit, generateBlueprints } from './generate'
import { BlueprintCard } from './BlueprintCard'
import { PlanDrawing } from './PlanDrawing'
import { ConnectionError } from '../settings/ChatGPT'
import './idea.css'

const levels = ['', 'Beginner', 'Intermediate', 'Advanced']
const suggestions = ['UI design', 'APIs', 'SQL', 'Testing', 'DevOps']
const ClarificationForm = lazy(() => import('./ClarificationForm').then(module => ({ default: module.ClarificationForm })))
const RequirementsSummary = lazy(() => import('./ClarificationForm').then(module => ({ default: module.RequirementsSummary })))

export function Idea() {
  const { idea, level, targetSkills, blueprintCount, model, chatgpt, key, options, busy, error,
    clarification, selected, request } = useProject()
  const results = useRef<HTMLHeadingElement>(null)
  const [cancelled, setCancelled] = useState(false)
  const [editing, setEditing] = useState(false)
  const [generation, setGeneration] = useState(0)
  const asking = clarification && !options.length && !editing
  const returning = clarification && !options.length && editing
  const skills = targetSkills.split(',').map(skill => skill.trim()).filter(Boolean)

  useEffect(() => setCancelled(false), [idea, clarification, selected])

  useEffect(() => {
    if (!request) return
    setCancelled(false)
    const onCancel = () => setCancelled(true)
    request.signal.addEventListener('abort', onCancel)
    return () => request.signal.removeEventListener('abort', onCancel)
  }, [request])

  useEffect(() => {
    if (options.length) {
      results.current?.focus({ preventScroll: true })
      results.current?.scrollIntoView({ block: 'start' })
    }
  }, [generation, options.length])

  async function submit(direct = false) {
    if (!idea.trim() || busy) return
    if (returning) {
      setEditing(false)
      return
    }
    if (selected && !window.confirm('Generate a new set of blueprints? This design and its progress will stay in History.')) return
    setEditing(false)
    await generateBlueprints(direct ? 'direct' : 'generate')
    if (options.length && options !== useProject.getState().options) setGeneration(n => n + 1)
  }

  return <>
    <div className="panel">
      {asking ? <ClarificationForm data={clarification} edit={() => setEditing(true)}/> : <div className="idea-editor">
        <form onSubmit={event => {
          event.preventDefault()
          submit()
        }}>
          <p className="eyebrow">Step 02 / 04</p>
          <h1>What are you building?</h1>
          <p>Start with a short idea. If a choice could change the design, you’ll get a few questions first.</p>
          <div className="field-heading">
            <label htmlFor="idea">Project idea</label>
            <small id="draft-note">Autosaves in this browser</small>
          </div>
          <textarea id="idea" rows={4} required maxLength={12000} value={idea} aria-describedby="draft-note"
            placeholder="A point-of-sale app for a small shop with unreliable internet…"
            onChange={event => {
              const text = event.target.value
              if (containsKey(text, key)) {
                update({ error: 'Keep the 9router API key out of your idea draft.' })
                return
              }
              edit({ idea: text })
            }}/>
          <fieldset className="experience">
            <legend>Experience level <small>Optional</small></legend>
            <div>
              {levels.map(value => <label key={value}>
                <input type="radio" name="level" value={value} checked={level === value}
                  onChange={() => edit({ level: value })}/>
                {value || 'Any level'}
              </label>)}
            </div>
          </fieldset>
          <div className="idea-preferences">
            <div>
              <label htmlFor="skills">Target skills <small>Optional</small></label>
              <input id="skills" placeholder="e.g. SQL, APIs" maxLength={500}
                value={targetSkills} onChange={event => {
                  const text = event.target.value
                  if (containsKey(text, key)) return update({ error: 'Keep the 9router API key out of your target skills.' })
                  edit({ targetSkills: text })
                }}/>
            </div>
            <div>
              <label htmlFor="blueprint-count">Blueprints</label>
              <select id="blueprint-count" value={blueprintCount}
                onChange={event => edit({ blueprintCount: blueprintCounts[event.currentTarget.selectedIndex] })}>
                {blueprintCounts.map(count => <option key={count} value={count}>
                  {count === 'Auto' ? 'Auto (3–5)' : count}
                </option>)}
              </select>
            </div>
          </div>
          <div className="suggestions">
            {suggestions.map(skill => {
              const matches = (item: string) => item.toLowerCase() === skill.toLowerCase()
              const active = skills.some(matches)
              const next = (active ? skills.filter(item => !matches(item)) : [...skills, skill]).join(', ')
              return <button key={skill} type="button" aria-pressed={active} disabled={next.length > 500}
                onClick={() => edit({ targetSkills: next })}>
                <span aria-hidden="true">{active ? '✓' : '+'}</span> {skill}
              </button>
            })}
          </div>
          <button className="primary w-full" disabled={!idea.trim()} aria-live="polite">
            {busy || (returning ? 'Back to questions' : options.length ? 'Regenerate blueprints' : 'Generate blueprints')}
          </button>
          {error && !clarification && !options.length && <button type="button" className="secondary w-full"
            disabled={!idea.trim()} onClick={() => submit(true)}>Skip clarification and generate</button>}
          <small className="idea-model">Model · {chatgpt?.display_name ?? model}
            <button type="button" onClick={() => update({ step: 0, error: '' })}>Change</button>
          </small>
        </form>
        <PlanDrawing/>
      </div>}
      {error && <ConnectionError message={error}/>}
      {cancelled && !busy && !error && <p role="status" className="px-6 pb-5">Generation cancelled. You can try again.</p>}
    </div>
    {options.length > 0 && <>
      <h2 ref={results} tabIndex={-1}>Choose a blueprint</h2>
      {clarification && <div className="comparison-brief panel">
        <RequirementsSummary data={clarification}/>
        <button className="details-toggle" type="button" onClick={() => edit('answers')}>Edit answers</button>
      </div>}
      {options.map((option, i) => <BlueprintCard key={generation + '-' + i} blueprint={option} number={i + 1}/>)}
    </>}
  </>
}
