import { useState } from 'react'
import { critique, generate, plan, tasks } from '../../lib/llm'
import { run, useProject } from '../../store'

export function Discuss() {
  const { idea, selected, messages, busy } = useProject()
  const [draft, setDraft] = useState('')
  if (!selected) return null
  const context = { idea, selected, messages }
  return <section>
    <p className="eyebrow">Step 03 / 04</p>
    <h1>{selected.name}</h1>
    <p>{selected.description}</p>
    {!messages.length && busy && <article role="status">{busy}</article>}
    {messages.map(({ role, content }, i) => <article key={i} className={role}>
      <strong>{role === 'user' ? 'You' : 'Design review'}</strong>
      <div className="whitespace-pre-wrap">{content}</div>
    </article>)}
    <label htmlFor="feedback">Your feedback</label>
    <textarea id="feedback" rows={3} maxLength={8000} value={draft} onChange={e => setDraft(e.target.value)} placeholder="Challenge a recommendation or clarify a requirement…"/>
    <div className="flex flex-wrap gap-4">
      <button className="secondary" disabled={!draft.trim()} onClick={() => run('Reviewing…', async () => {
        const history = [...messages, { role: 'user' as const, content: draft }]
        const { reply } = await generate(tasks.discuss, { ...context, messages: history }, critique)
        setDraft('')
        return { messages: [...history, { role: 'assistant', content: reply }], prompts: [] }
      })}>Send feedback</button>
      <button className="primary" disabled={!!draft.trim()} onClick={() => run('Writing prompts…', async () => ({
        ...await generate(tasks.plan, context, plan), step: 3,
      }))}>{busy || 'Generate prompts'}</button>
    </div>
  </section>
}
