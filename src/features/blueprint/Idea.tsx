import { useEffect, useState } from 'react'
import { drafts } from '../../lib/db/draft'
import { critique, generate, proposals, tasks } from '../../lib/llm/router'
import { downstream, run, update, useProject } from '../../store'

export function Idea() {
  const { idea, models, model, options, url, key, busy } = useProject()
  const [warning, warn] = useState(false)
  useEffect(() => {
    let active = true
    drafts.get('current').then(draft => {
      if (active && draft && !useProject.getState().idea) update({ idea: draft.idea })
    }).catch(() => warn(true))
    return () => { active = false }
  }, [])
  return <section>
    <p className="eyebrow">Step 02 / 04</p>
    <h1>What are you building?</h1>
    <p>Describe the people, the problem, and any constraints. Compare up to five blueprints.</p>
    <label htmlFor="model">9router model</label>
    <select id="model" value={model} onChange={e => update({ model: e.target.value, options: [], ...downstream })}>
      {models.map(id => <option key={id}>{id}</option>)}
    </select>
    <label htmlFor="idea">Project idea</label>
    <textarea id="idea" rows={4} maxLength={12000} value={idea} placeholder="A point-of-sale app for a small shop with unreliable internet…" onChange={e => {
      const idea = e.target.value
      update({ idea, options: [], ...downstream, error: '' })
      drafts.put({ id: 'current', idea }).catch(() => warn(true))
    }}/>
    <small>{warning ? 'Local draft storage unavailable.' : 'This draft is saved in this browser. Clear the field to erase it.'}</small>
    <div><button className="primary" disabled={!idea.trim()} onClick={() => run('Designing blueprints…', async () => ({
      options: (await generate({ url, key }, model, tasks.propose, { idea }, proposals)).blueprints, ...downstream,
    }))}>{busy || (options.length ? 'Regenerate blueprints' : 'Generate blueprints')}</button></div>
    {options.length > 0 && <h2>Choose a blueprint</h2>}
    {options.map((selected, i) => <button key={i} className="option" onClick={() => run('Reviewing blueprint…', async () => {
      const { reply } = await generate({ url, key }, model, tasks.discuss, { idea, selected }, critique)
      return { selected, messages: [{ role: 'assistant', content: reply }], prompts: [], step: 2 }
    })}>
      <strong>{i + 1}. {selected.title}</strong>
      <span>{selected.description}</span>
      <span><b>Tradeoff</b> · {selected.tradeoff}</span>
      <b className="text-orange-700">Discuss this blueprint →</b>
    </button>)}
  </section>
}
