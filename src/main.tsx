import { createRoot } from 'react-dom/client'
import { Settings } from './features/settings/Settings'
import { Idea } from './features/blueprint/Idea'
import { Discuss } from './features/discuss/Discuss'
import { Prompts } from './features/prompts/Prompts'
import { lock, update, useProject } from './store'
import './style.css'

const steps = ['Settings', 'Idea', 'Discuss', 'Prompts']

function App() {
  const { step, key, selected, prompts, busy, error } = useProject()
  const Screen = [Settings, Idea, Discuss, Prompts][step]
  const available = [true, key, key && selected, key && prompts.length]
  return <>
    <header>
      <div className="flex items-center gap-3">
        <svg width="36" height="38" viewBox="0 0 36 38" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round">
          <path d="M2 28L18 3L34 28L18 36Z M18 3V36M2 28L18 20L34 28"/>
          <path d="M10 24L18 12L26 24" stroke="#e95b20"/>
        </svg>
        The Architect
      </div>
      <small>
        <i className={key ? 'connected' : ''}/>
        {key ? <>
          <span className="hidden sm:inline">Key unlocked</span>
          <button className="lock" disabled={!!busy} onClick={lock}>
            <svg width="14" height="16" viewBox="0 0 16 18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <rect x="2" y="8" width="12" height="9" rx="2"/><path d="M4.5 8V5a3.5 3.5 0 017 0V8M8 11v3"/>
            </svg>Lock
          </button>
        </> : 'Local workspace'}
      </small>
    </header>
    <main>
      <nav aria-label="Project steps">
        {steps.map((name, i) => <button key={name} disabled={!!busy || !available[i]}
          aria-current={step === i ? 'step' : undefined} onClick={() => update({ step: i, error: '' })}>
          <span>{i < step ? '✓' : i + 1}</span>{name}
        </button>)}
      </nav>
      <fieldset disabled={!!busy} className={step === 1 ? 'idea-page' : step ? 'panel narrow' : 'panel'}>
        <Screen/>
        {error && step !== 1 && <div role="alert">{error}</div>}
      </fieldset>
    </main>
  </>
}

createRoot(document.getElementById('root')!).render(<App/>)
