import { useState } from 'react'
import { critique, generate, tasks, type Blueprint } from '../../lib/llm'
import { downstream, run, update, useProject } from '../../store'
import { Flowchart } from './Flowchart'

function FeatureList({ title, items }: { title: string, items: string[] }) {
  return <div>
    <h4>{title}</h4>
    {items.length ? <ul>{items.map((item, i) => <li key={i}>{item}</li>)}</ul> : <p>None proposed</p>}
  </div>
}

export function BlueprintCard({ blueprint, number }: { blueprint: Blueprint, number: number }) {
  const { idea, selected, messages } = useProject()
  const [expanded, setExpanded] = useState<Blueprint | null>(null)
  const open = expanded === blueprint
  const current = selected === blueprint
  const resume = current && messages.length > 0

  function choose() {
    update({ step: 2, error: '', ...(!current && { ...downstream, selected: blueprint }) })
    window.scrollTo(0, 0)
    if (resume) return
    run('Reviewing blueprint…', async () => {
      const { reply } = await generate(tasks.discuss, { idea, selected: blueprint }, critique)
      return { messages: [{ role: 'assistant', content: reply }] }
    })
  }

  return <article className="blueprint panel" aria-labelledby={'blueprint-' + number}>
    <div className="blueprint-summary">
      <div>
        <h3 id={'blueprint-' + number}>{blueprint.name}</h3>
        <p className={open ? undefined : 'line-clamp-2'}>{blueprint.description}</p>
        <p className="angle"><strong>Angle</strong> {blueprint.angle}</p>
      </div>
      <div className="blueprint-comparison">
        <div className="blueprint-meta">
          <span className="difficulty">
            <span aria-hidden="true">{[1, 2, 3, 4, 5].map(n =>
              <span key={n} className={n <= blueprint.difficulty ? 'filled' : ''}/>)}</span>
            Difficulty {blueprint.difficulty}/5
          </span>
          <span className="estimate">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
              <circle cx="8" cy="8" r="6.6"/><path d="M8 4v4l3 1.5"/>
            </svg>
            <span className="sr-only">Estimated time</span>{blueprint.estimate}
          </span>
        </div>
        <ul className="tags" aria-label="Tech stack">
          {blueprint.techStack.slice(0, 3).map(({ name }, i) => <li key={i}>{name}</li>)}
        </ul>
        <div className="blueprint-actions">
          <button type="button" className="details-toggle" aria-expanded={open} aria-describedby={'blueprint-' + number}
            onClick={() => setExpanded(open ? null : blueprint)}>
            {open ? 'Show less' : 'Show more'}
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="m3 6 5 5 5-5"/>
            </svg>
          </button>
          <button type="button" className="primary" onClick={choose} aria-describedby={'blueprint-' + number}>
            {resume ? 'Continue discussion' : 'Choose'}
          </button>
        </div>
      </div>
    </div>
    {open && <BlueprintDetails blueprint={blueprint}/>}
  </article>
}

export function BlueprintDetails({ blueprint }: { blueprint: Blueprint }) {
  return (
    <div className="blueprint-body">
      <div className="blueprint-details">
        <div className="features">
          <FeatureList title="MVP features" items={blueprint.mvpFeatures}/>
          <FeatureList title="Optional features" items={blueprint.optionalFeatures}/>
        </div>
        <div>
          <h4>Tech stack</h4>
          <dl>{blueprint.techStack.map(({ name, reason }, i) =>
            <div key={i}><dt>{name}</dt><dd>{reason}</dd></div>)}</dl>
        </div>
        <div>
          <h4>Data model</h4>
          <dl>{blueprint.dataModel.map(({ entity, fields }, i) =>
            <div key={i}><dt>{entity}</dt><dd className="fields">{fields.join(', ')}</dd></div>)}</dl>
        </div>
        <div>
          <h4>Skills shown</h4>
          <ul className="tags">{blueprint.skillsShown.map((skill, i) => <li key={i}>{skill}</li>)}</ul>
        </div>
      </div>
      <Flowchart source={blueprint.flowchart} name={blueprint.name}/>
    </div>
  )
}
