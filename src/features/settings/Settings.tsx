import { useState } from 'react'
import { endpoint, models } from '../../lib/llm/router'
import { downstream, run, update, useProject } from '../../store'
import { Drawing } from './Drawing'

export function Settings() {
  const { url, key, model, busy } = useProject()
  const [visible, show] = useState(false)
  function edit(change: { key: string } | { url: string }) {
    update({ ...change, models: [], options: [], ...downstream, error: '' })
  }
  return <div className="settings">
    <form onSubmit={event => {
      event.preventDefault()
      const base = endpoint.safeParse(url)
      if (!base.success) return update({ error: 'Use a local HTTP URL ending in /v1, such as http://localhost:20128/v1.' })
      run('Connecting…', async () => {
        const list = await models({ url: base.data, key: key.trim() })
        return { url: base.data, key: key.trim(), models: list, model: list.includes(model) ? model : list[0], step: 1 }
      })
    }}>
      <p className="eyebrow">Step 01 / 04</p>
      <h1>Connect to 9router</h1>
      <p>Set up your local AI connection to start planning your project.</p>
      <label htmlFor="url">9router base URL</label>
      <input id="url" required type="url" spellCheck={false} value={url} onChange={e => edit({ url: e.target.value })}/>
      <label htmlFor="key">API key</label>
      <div className="relative">
        <input id="key" className="pr-14!" required type={visible ? 'text' : 'password'} autoComplete="off" spellCheck={false}
          value={key} placeholder="Enter your 9router API key" onChange={e => edit({ key: e.target.value })}/>
        <button type="button" className="eye" aria-label={visible ? 'Hide API key' : 'Show API key'} onClick={() => show(!visible)}>
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>
            {visible && <path d="M3 3L21 21"/>}
          </svg>
        </button>
      </div>
      <small className="flex items-center gap-2 mt-3">
        <svg width="15" height="16" viewBox="0 0 16 18" fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="2" y="8" width="12" height="9" rx="2"/><path d="M4.5 8V5a3.5 3.5 0 017 0V8M8 11v3"/>
        </svg>
        Your key stays in memory until you reload or close this tab.
      </small>
      <button className="primary w-full" disabled={!key.trim()}>{busy || 'Connect & continue'}</button>
    </form>
    <Drawing/>
  </div>
}
