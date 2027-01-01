import { useEffect, useRef, useState } from 'react'
import { blueprintCounts, chatJSON, proposalsFor, type BlueprintCount } from '../../lib/llm'
import { downstream, run, update, useProject } from '../../store'
import { containsKey } from '../../lib/llm/router'
import { blueprintMessages } from './prompt'
import { checkFlowchart } from './repairFlowchart'
import { BlueprintCard } from './BlueprintCard'
import { PlanDrawing } from './PlanDrawing'
import { ConnectionError } from '../settings/ChatGPT'
import './idea.css'

const levels = ['', 'Beginner', 'Intermediate', 'Advanced']
const suggestions = ['UI design', 'APIs', 'SQL', 'Testing', 'DevOps']

function edit(changes: { idea: string } | { level: string } | { targetSkills: string } | { blueprintCount: BlueprintCount }) {
  update({ ...changes, options: [], ...downstream, error: '' })
}

export function Idea() {
  const { idea, level, targetSkills, blueprintCount, model, chatgpt, key, options, busy, error } = useProject()
  const results = useRef<HTMLHeadingElement>(null)
  const [generation, setGeneration] = useState(0)
  const skills = targetSkills.split(',').map(skill => skill.trim()).filter(Boolean)

  useEffect(() => {
    if (options.length) {
      results.current?.focus({ preventScroll: true })
      results.current?.scrollIntoView({ block: 'start' })
    }
  }, [generation, options.length])

  return <>
    <div className="panel">
      <div className="idea-editor">
        <form onSubmit={event => {
          event.preventDefault()
          if (!idea.trim()) return
          run('Designing blueprints…', async signal => {
            const messages = blueprintMessages(idea, level, skills, blueprintCount)
            const data = await chatJSON(messages, proposalsFor(blueprintCount), { signal })
            const options = await Promise.all(data.blueprints.map(card => checkFlowchart(card, signal)))
            signal.throwIfAborted()
            setGeneration(value => value + 1)
            return { options, ...downstream }
          })
        }}>
          <p className="eyebrow">Step 02 / 04</p>
          <h1>What are you building?</h1>
          <p>Describe your idea to compare up to five project blueprints.</p>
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
            {busy || (options.length ? 'Regenerate blueprints' : 'Generate blueprints')}
          </button>
          <small className="idea-model">Model · {chatgpt?.display_name ?? model}
            <button type="button" onClick={() => update({ step: 0, error: '' })}>Change</button>
          </small>
        </form>
        <PlanDrawing/>
      </div>
      {error && <ConnectionError message={error}/>}
    </div>
    {options.length > 0 && <>
      <h2 ref={results} tabIndex={-1}>Choose a blueprint</h2>
      {options.map((option, i) => <BlueprintCard key={generation + '-' + i} blueprint={option} number={i + 1}/>)}
    </>}
  </>
}
