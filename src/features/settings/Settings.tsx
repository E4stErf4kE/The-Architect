import { useEffect, useRef, useState } from 'react'
import { decryptKey, encryptKey } from '../../lib/crypto/key'
import { deleteSettings, readSettings, saveSettings, updateSettings, type SavedSettings } from '../../lib/db'
import { chat, defaultUrl, endpoint, RouterError } from '../../lib/llm'
import { downstream, run, update, useProject } from '../../store'
import { resumeWorkspace } from '../history/projects'
import { Drawing } from './Drawing'
import { ModelPicker } from './ModelPicker'
import { ChatGPT } from './ChatGPT'

export function Settings() {
  const { key, chatgpt } = useProject()
  const [callback, setCallback] = useState(() => new URLSearchParams(location.hash.slice(1)))
  const [provider, setProvider] = useState(chatgpt || callback.has('chatgpt') ? 'ChatGPT' : '9router')
  useEffect(() => {
    if (callback.has('chatgpt')) history.replaceState(null, '', location.pathname)
  }, [callback])
  return <div className="settings">
    <section>
      <p className="eyebrow">Step 01 / 04</p>
      <div role="group" aria-label="AI provider" className="providers">
        {['9router', 'ChatGPT'].map(name => <button type="button" key={name} aria-pressed={provider === name}
          onClick={() => {
            setCallback(new URLSearchParams())
            setProvider(name)
            update({ error: '' })
          }}>{name}</button>)}
      </div>
      {provider === 'ChatGPT' ? <ChatGPT callback={callback}/> : key ? <ConnectionForm/> : <LoadSettings/>}
    </section>
    <Drawing/>
  </div>
}

function LoadSettings() {
  const [saved, setSaved] = useState<SavedSettings | null>()
  const [failed, setFailed] = useState(false)
  const busy = useProject(state => state.busy)
  const passphrase = useRef<HTMLInputElement>(null)

  useEffect(() => {
    readSettings().then(value => setSaved(value ?? null)).catch(() => setFailed(true))
  }, [])

  if (failed) return <section>
    <h1>Settings unavailable</h1>
    <p>Allow this browser to use IndexedDB, then reload the page.</p>
    <button className="secondary" onClick={() => location.reload()}>Reload</button>
  </section>
  if (saved === undefined) return <section role="status">Reading settings…</section>
  if (!saved) return <ConnectionForm/>

  return <form autoComplete="off" onSubmit={event => {
    event.preventDefault()
    run('Unlocking…', async () => {
      const key = await decryptKey(saved, passphrase.current!.value)
      return { key, chatgpt: undefined, url: endpoint.parse(saved.url), model: saved.model, ...await resumeWorkspace() }
    }, 'Could not unlock the key. Check your passphrase and try again.')
  }}>
    <h1>Unlock your API key</h1>
    <p>Enter your passphrase to use the 9router key saved in this browser.</p>
    <label htmlFor="passphrase">Passphrase</label>
    <input type="password" id="passphrase" ref={passphrase} required autoComplete="off" autoFocus/>
    <button className="primary w-full">{busy || 'Unlock'}</button>
    <div className="key-actions">
      <small>Forgot your passphrase? Delete the saved key to start over.</small>
      <DeleteKey onDelete={() => setSaved(null)}/>
    </div>
  </form>
}

function DeleteKey({ onDelete }: { onDelete?: () => void }) {
  return <button type="button" className="delete" onClick={() => {
    if (!window.confirm('Delete the saved API key, base URL and model from this browser? Your idea draft will stay.')) return
    run('Deleting…', async () => {
      await deleteSettings()
      onDelete?.()
      const reset = useProject.getState().chatgpt ? {} : { options: [], ...downstream }
      return { key: '', url: defaultUrl, model: '', ...reset }
    }, 'Could not delete the saved key. Please try again.')
  }}>Delete key</button>
}

function ConnectionForm() {
  const project = useProject()
  const [url, setUrl] = useState(project.url)
  const [model, setModel] = useState(project.model)
  const [newKey, setNewKey] = useState('')
  const [visible, show] = useState(false)
  const [test, setTest] = useState<{ status: 'testing' | 'success' | 'error', message: string }>()
  const request = useRef<AbortController | null>(null)
  const passphrase = useRef<HTMLInputElement>(null)
  const key = project.key || newKey.trim()
  const base = endpoint.safeParse(url)

  useEffect(() => {
    setTest(undefined)
    return () => request.current?.abort()
  }, [url, key, model])

  async function testConnection() {
    if (test?.status === 'testing') {
      request.current?.abort()
      setTest(undefined)
      return
    }
    update({ error: '' })
    if (!key) return setTest({ status: 'error', message: 'Enter your 9router API key.' })

    const controller = new AbortController()
    request.current = controller
    setTest({ status: 'testing', message: 'Waiting for the model to respond…' })
    try {
      await chat([{ role: 'user', content: 'Reply with only OK.' }], {
        connection: { url, key, model }, signal: controller.signal,
      })
      if (!controller.signal.aborted) setTest({ status: 'success', message: 'Connection successful. The model responded.' })
    } catch (error) {
      if (!controller.signal.aborted) setTest({
        status: 'error',
        message: error instanceof RouterError ? error.message : 'Could not test the connection. Try again.',
      })
    }
  }

  function save() {
    if (!base.success) return update({ error: 'Use a local URL on localhost or 127.0.0.1, such as ' + defaultUrl + '.' })
    if (!key || !model.trim()) return update({ error: 'Enter an API key and model ID.' })
    if (base.data.includes(key) || model.includes(key)) return update({ error: 'Keep your API key out of the base URL and model ID.' })
    const phrase = passphrase.current?.value ?? ''
    if (!project.key && Array.from(phrase).length < 8) return update({ error: 'Use at least 8 characters for your passphrase.' })

    run('Saving…', async () => {
      const settings = { url: base.data, model: model.trim() }
      if (project.key) {
        if (!await updateSettings(settings.url, settings.model)) {
          return { key: '', error: 'The saved key was deleted. Set up your connection again.' }
        }
      } else {
        await saveSettings({ ...settings, ...await encryptKey(key, phrase) })
      }
      return { ...settings, key, chatgpt: undefined, ...await resumeWorkspace() }
    }, 'Could not save settings. Check that this browser allows local storage and try again.')
  }

  return <form autoComplete="off" onSubmit={event => { event.preventDefault(); save() }}>
    <h1>{project.key ? 'Connection settings' : 'Connect to 9router'}</h1>
    <label htmlFor="url">9router base URL</label>
    <input id="url" required type="url" spellCheck={false} value={url} onChange={e => setUrl(e.target.value)}/>
    {!project.key && <>
      <label htmlFor="key">9router API key</label>
      <div className="relative">
        <input id="key" className="pr-14!" required type={visible ? 'text' : 'password'} autoComplete="off" spellCheck={false}
          placeholder="From the 9router dashboard" onChange={e => setNewKey(e.target.value)}/>
        <button type="button" className="eye" aria-label={visible ? 'Hide API key' : 'Show API key'} onClick={() => show(!visible)}>
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>
            {visible && <path d="M3 3L21 21"/>}
          </svg>
        </button>
      </div>
    </>}
    <ModelPicker connection={{ url: base.success ? base.data : '', key }} value={model} onChange={setModel}/>
    {!project.key && <>
      <label htmlFor="passphrase">Create a passphrase</label>
      <input type="password" id="passphrase" ref={passphrase} required minLength={8} autoComplete="new-password"
        placeholder="At least 8 characters" aria-describedby="privacy"/>
      <small id="privacy">Your key is encrypted in this browser. You’ll need this passphrase after a reload or when you lock the key.</small>
    </>}
    <div className="connection-actions">
      <button type="button" className="secondary" onClick={testConnection}>
        {test?.status === 'testing' ? 'Cancel test' : 'Test connection'}
      </button>
      <button className="primary" disabled={test?.status === 'testing'}>{project.busy || 'Save & continue'}</button>
    </div>
    {test && <small role={test.status === 'error' ? 'alert' : 'status'} className={'connection-result ' + test.status}>
      {test.message}
    </small>}
    {project.key && <div className="key-actions">
      <small>To replace the API key, delete the saved key first.</small>
      <DeleteKey/>
    </div>}
  </form>
}
