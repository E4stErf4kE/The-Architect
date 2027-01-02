import { lazy, Suspense } from 'react'
import { Settings } from './features/settings/Settings'
import { Idea } from './features/blueprint/Idea'
import { History } from './features/history/History'
import { connected, lock, update, useProject } from './store'
import { Usage } from './features/settings/ChatGPT'
import { ThemeContext, useTheme } from './theme'

const steps = ['Settings', 'Idea', 'Discuss', 'Prompts']
const Discuss = lazy(() => import('./features/discuss/Discuss').then(module => ({ default: module.Discuss })))
const Prompts = lazy(() => import('./features/prompts/Prompts').then(module => ({ default: module.Prompts })))
const layouts = ['panel', 'idea-page', 'discuss-page', 'prompts-page']

export function App() {
  const { theme, toggleTheme } = useTheme()
  const project = useProject()
  const { step, key, chatgpt, selected, prompts, busy, error, projectId, storageError, request } = project
  const ready = connected(project)
  const Screen = [Settings, Idea, Discuss, Prompts][step]
  const available = [true, ready, ready && selected, ready && (prompts.length || step === 3)]
  return <ThemeContext value={theme}>
    <header>
      <div className="flex items-center gap-3">
        <svg width="36" height="38" viewBox="0 0 36 38" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round">
          <path d="M2 28L18 3L34 28L18 36Z M18 3V36M2 28L18 20L34 28"/>
          <path d="M10 24L18 12L26 24" stroke="light-dark(#e95b20, var(--accent))"/>
        </svg>
        The Architect
      </div>
      <small>
        <i className={ready ? 'connected' : ''}/>
        {ready ? <>
          <span className="hidden sm:inline">{chatgpt ? 'ChatGPT' : 'Key unlocked'}</span>
          <History/>
          {key && <button className="lock" disabled={!!busy} onClick={lock}>
            <svg width="14" height="16" viewBox="0 0 16 18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <rect x="2" y="8" width="12" height="9" rx="2"/><path d="M4.5 8V5a3.5 3.5 0 017 0V8M8 11v3"/>
            </svg>Lock
          </button>}
        </> : <span className="workspace-label">Local workspace</span>}
        <button type="button" className="theme-toggle" onClick={toggleTheme} aria-label="Dark mode"
          aria-pressed={theme === 'dark'} title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
          <svg className="dark:hidden" width="19" height="19" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 13A9 9 0 0111 3a9 9 0 1010 10Z"/>
          </svg>
          <svg className="hidden dark:block" width="19" height="19" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="4"/>
            <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>
          </svg>
        </button>
      </small>
    </header>
    <main>
      <nav aria-label="Project steps">
        {steps.map((name, i) => <button key={name} disabled={!!busy || !available[i]}
          aria-current={step === i ? 'step' : undefined} onClick={() => update({ step: i, error: '' })}>
          <span>{i < step ? '✓' : i + 1}</span>{name}
        </button>)}
      </nav>
      {chatgpt && step > 0 && <small className="plan-status">
        Using ChatGPT plan · {chatgpt.label} · {chatgpt.display_name} <Usage/>
      </small>}
      {ready && storageError && <div role="alert" className="mb-4 rounded-lg">{storageError}</div>}
      {request && <div className="cancel-request" role="status">{busy}
        <button className="secondary" onClick={() => request.abort()}>Cancel</button>
      </div>}
      <fieldset disabled={!!busy && step < 2} className={layouts[step]}>
        <Suspense fallback={<p role="status">Loading…</p>}><Screen key={step >= 2 ? projectId : undefined}/></Suspense>
        {error && step === 0 && <div role="alert">{error}</div>}
      </fieldset>
    </main>
  </ThemeContext>
}
