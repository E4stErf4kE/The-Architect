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
    <div className="blueprint-meta">
      <span className="eyebrow">Blueprint 0{number}{current && ' · Selected'}</span>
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
    <h3 id={'blueprint-' + number}>{blueprint.name}</h3>
    <p>{blueprint.description}</p>
    <p className="angle"><strong>Angle</strong> {blueprint.angle}</p>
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
      </div>
      <Flowchart key={blueprint.flowchart} source={blueprint.flowchart} name={blueprint.name}/>
    </div>
    <div className="blueprint-footer">
      <div>
        <h4>Skills shown</h4>
        <ul>{blueprint.skillsShown.map((skill, i) => <li key={i}>{skill}</li>)}</ul>
      </div>
      <button className="primary" onClick={choose} aria-describedby={'blueprint-' + number}>
        {resume ? 'Continue discussion' : 'Choose blueprint'}
      </button>
    </div>
  </article>
}
