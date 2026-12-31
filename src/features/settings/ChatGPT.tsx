import { useEffect, useRef, useState } from 'react'
import { accounts, errors, planModels, signIn, signOut, usageUrl, type Account, type Model } from '../../lib/llm/chatgpt'
import { RouterError } from '../../lib/llm'
import { run, update, useProject } from '../../store'
import { resumeWorkspace } from '../history/projects'
import logo from './chatgpt-logo-white.svg'

export function Usage() {
  return <a className="usage" href={usageUrl} target="_blank" rel="noreferrer">Manage usage</a>
}

function login(id?: string) {
  update({ step: 0 })
  run('Opening ChatGPT…', async () => {
    await signIn(id)
    return {}
  })
}

export function ConnectionError({ message, previous }: { message: string, previous?: boolean }) {
  const plan = useProject(state => state.chatgpt)
  return <div role="alert">
    {message}{previous && ' Your previous prompt is still available.'}{' '}
    {message === errors.usage_limit && <Usage/>}
    {plan && (message === errors.signed_out || message === errors.authorization_failed) &&
      <button type="button" className="usage" onClick={() => login(plan.id)}>Sign in again</button>}
    {plan && (message === errors.model_unavailable || message === errors.permission) &&
      <button type="button" className="usage" onClick={() => update({ step: 0, error: '' })}>Open Settings</button>}
  </div>
}

function Welcome({ dismiss }: { dismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} className="panel welcome" aria-labelledby="welcome" onClose={dismiss}>
    <h2 id="welcome">You’re using your ChatGPT plan</h2>
    <p>Requests for blueprints, reviews and prompts use your plan or credits. <Usage/></p>
    <button className="secondary" onClick={() => dialog.current?.close()}>Got it</button>
  </dialog>
}

function explain(error: unknown) {
  return error instanceof RouterError ? error.message : errors.failed
}

export function ChatGPT({ callback }: { callback: URLSearchParams }) {
  const project = useProject()
  const returned = callback.get('chatgpt')
  const [welcome, setWelcome] = useState(callback.has('welcome'))
  const [id, setId] = useState(returned === 'failed' ? '' : returned ?? project.chatgpt?.id ?? '')
  const [items, setItems] = useState<Account[]>()
  const [notice, setNotice] = useState(returned === 'failed' ? 'ChatGPT sign-in was cancelled or failed. Please sign in again.' : '')
  const [error, setError] = useState('')
  const current = items?.find(item => item.id === id)

  useEffect(() => {
    const controller = new AbortController()
    accounts(controller.signal).then(result => {
      if (!controller.signal.aborted) setItems(result.accounts)
    }).catch(error => {
      if (!controller.signal.aborted) setError(explain(error))
    })
    return () => controller.abort()
  }, [])

  function disconnect(id: string) {
    run('Signing out…', async () => {
      const { revoked } = await signOut(id)
      setItems(items?.map(a => a.id === id ? { ...a, signedIn: false, enabled: false } : a))
      setNotice(revoked ? 'Signed out of ChatGPT.' :
        'Signed out locally. Revocation was not confirmed. Disconnect The Architect in ChatGPT Settings.')
      return project.chatgpt?.id === id ? { chatgpt: undefined } : {}
    })
  }

  return <div>
    <h1>Use your ChatGPT plan</h1>
    <p>Requires ChatGPT Plus or Pro. AI requests use your plan or available credits. <Usage/></p>
    {notice && <p role="status" className="mt-4">{notice}</p>}
    {error ? <ConnectionError message={error}/> : !items ? <p role="status">Checking accounts…</p> : <>
      {!!items.length && <>
        <label htmlFor="account">ChatGPT account</label>
        <select id="account" value={id} onChange={event => {
          setId(event.target.value)
          setNotice('')
          update({ error: '' })
        }}>
          <option value="">Add an account or workspace</option>
          {items.map(item => <option key={item.id} value={item.id}>
            {item.label}{item.id === project.chatgpt?.id ? ' (active)' : !item.signedIn ? ' (signed out)' : ''}
          </option>)}
        </select>
      </>}
      {current?.enabled ? <PlanPicker key={current.id} account={current}/> : <>
        {current?.signedIn && <p className="mt-4">Allow plan usage to enable AI requests.</p>}
        <button type="button" className="siwc" data-oai-siwc-button="" onClick={() => login(current?.id)}>
          <img src={logo} width="21" height="21" alt="" className="dark:invert"/>
          {current?.signedIn ? 'Enable ChatGPT plan usage' : 'Continue with ChatGPT'}
        </button>
      </>}
      {current?.signedIn && <div className="key-actions">
        <button type="button" className="usage" onClick={() => login(current.id)}>Sign in again</button>
        <button type="button" className="delete" onClick={() => disconnect(current.id)}>Sign out</button>
      </div>}
      {current?.enabled && welcome && current.id === returned && <Welcome dismiss={() => setWelcome(false)}/>}
    </>}
  </div>
}

function PlanPicker({ account }: { account: Account }) {
  const active = useProject(state => state.chatgpt)
  const [slug, setSlug] = useState(active?.id === account.id ? active.slug : '')
  const [choices, setChoices] = useState<Model[]>()
  const [error, setError] = useState('')
  const choice = choices?.find(m => m.slug === slug)
  useEffect(() => {
    const controller = new AbortController()
    planModels(account.id, controller.signal).then(({ models }) => {
      if (controller.signal.aborted) return
      setChoices(models)
      if (!models.length) setError(errors.model_unavailable)
      setSlug(previous => models.some(m => m.slug === previous) ? previous : models[0]?.slug ?? '')
    }).catch(error => {
      if (!controller.signal.aborted) setError(explain(error))
    })
    return () => controller.abort()
  }, [account.id])

  if (error) return <div role="alert" className="mt-4">{error} {error === errors.usage_limit && <Usage/>}</div>
  if (!choices) return <p role="status" className="mt-4">Loading ChatGPT models…</p>
  return <>
    <label htmlFor="plan-model">Model</label>
    <select id="plan-model" value={slug} onChange={event => setSlug(event.target.value)}>
      {choices.map(item => <option key={item.slug} value={item.slug}>{item.display_name}</option>)}
    </select>
    <button type="button" className="primary w-full" disabled={!choice} onClick={() => {
      if (!choice) return
      run('Opening project…', async () => {
        const chatgpt = { ...choice, id: account.id, label: account.label }
        return { ...await resumeWorkspace(), key: '', chatgpt }
      })
    }}>Save &amp; continue</button>
  </>
}
