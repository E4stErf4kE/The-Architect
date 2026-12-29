import { createRoot } from 'react-dom/client'
import { Settings } from './features/settings/Settings'
import { Idea } from './features/blueprint/Idea'
import { Discuss } from './features/discuss/Discuss'
import { Prompts } from './features/prompts/Prompts'
import { update, useProject } from './store'
import './style.css'

const steps = ['Settings', 'Idea', 'Discuss', 'Prompts']

function App() {
  const { step, models, selected, prompts, busy, error } = useProject()
  const Screen = [Settings, Idea, Discuss, Prompts][step]
  const available = [true, models.length, selected, prompts.length]
  return <>
    <header>
      <div className="flex items-center gap-3">
        <svg width="36" height="38" viewBox="0 0 36 38" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round">
          <path d="M2 28L18 3L34 28L18 36Z M18 3V36M2 28L18 20L34 28"/>
          <path d="M10 24L18 12L26 24" stroke="#e95b20"/>
        </svg>
        The Architect
      </div>
      <small><i className={models.length ? 'connected' : ''}/>{models.length ? 'Connected' : 'Local workspace'}</small>
    </header>
    <main>
      <nav aria-label="Project steps">
        {steps.map((name, i) => <button key={name} disabled={!!busy || !available[i]}
          aria-current={step === i ? 'step' : undefined} onClick={() => update({ step: i, error: '' })}>
          <span>{i < step ? '✓' : i + 1}</span>{name}
        </button>)}
      </nav>
      <fieldset disabled={!!busy} className={step ? 'panel narrow' : 'panel'}>
        <Screen/>
        {error && <div role="alert">{error}</div>}
      </fieldset>
    </main>
  </>
}

createRoot(document.getElementById('root')!).render(<App/>)
