import { useEffect, useRef, useState } from 'react'
import { models, RouterError, type Connection } from '../../lib/llm'

type Props = {
  connection: Connection
  value: string
  onChange: (model: string) => void
}

const pageSize = 50

export function ModelPicker({ connection, value, onChange }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const request = useRef<AbortController | null>(null)
  const [choices, setChoices] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(-1)
  const [limit, setLimit] = useState(pageSize)
  const matches = query ? choices.filter(id => id.toLowerCase().includes(query)) : choices
  const canLoad = !loading && !!connection.key && !!connection.url

  useEffect(() => {
    setChoices([])
    setOpen(false)
    setError('')
    setLoading(false)
    return () => request.current?.abort()
  }, [connection.url, connection.key])

  useEffect(() => {
    if (open && active >= 0) {
      document.getElementById('model-' + active)?.scrollIntoView({ block: 'nearest' })
    }
  }, [open, active])

  function show(list = choices, text?: string) {
    const selected = text === undefined ? list.indexOf(value) : -1
    setQuery(text?.trim().toLowerCase() ?? '')
    setActive(selected)
    setLimit(Math.max(pageSize, selected + 1))
    setOpen(true)
  }

  async function load() {
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    setError('')
    try {
      const list = await models(connection, AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]))
      if (controller.signal.aborted) return
      setChoices(list)
      input.current?.focus()
      show(list)
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof RouterError ? err.message : 'Could not load models. Check the local URL or type a model ID.')
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  function choose(id: string) {
    onChange(id)
    setOpen(false)
  }

  function emptyMessage() {
    if (choices.length) return 'No matches. You can use the typed ID.'
    if (loading) return 'Loading models…'
    if (!connection.url) return 'Enter a valid local URL to load models.'
    if (!connection.key) return 'Enter your API key to load models.'
    return 'Click “Load models” to see available IDs.'
  }

  return <>
    <div className="field-heading">
      <label htmlFor="model">Model</label>
      <button type="button" disabled={!canLoad} onClick={load}>
        {loading ? 'Loading…' : choices.length ? 'Reload models' : 'Load models'}
      </button>
    </div>
    <div className="relative">
      <input id="model" ref={input} required maxLength={200} autoComplete="off" spellCheck={false}
        role="combobox" aria-autocomplete="list" aria-controls={open ? 'model-list' : undefined}
        aria-expanded={open} aria-activedescendant={open && active >= 0 ? 'model-' + active : undefined}
        placeholder="Search or type a model ID" value={value}
        onFocus={() => { if (choices.length) show() }}
        onClick={() => { if (!open && choices.length) show() }}
        onBlur={() => setOpen(false)}
        onChange={e => {
          onChange(e.target.value)
          if (choices.length) show(choices, e.target.value)
          else setOpen(false)
        }}
        onKeyDown={e => {
          if (e.key === 'Escape') setOpen(false)
          if (e.key === 'Enter' && open && active >= 0) {
            e.preventDefault()
            choose(matches[active])
          }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            if (!open) return show()
            const next = Math.min(matches.length - 1, Math.max(0, active + (e.key === 'ArrowDown' ? 1 : -1)))
            if (next >= limit) setLimit(limit + pageSize)
            setActive(next)
          }
        }}/>
      <button type="button" className="model-toggle" tabIndex={-1}
        aria-label={open ? 'Hide model list' : 'Show model list'} aria-expanded={open}
        onMouseDown={e => e.preventDefault()} onClick={() => {
          input.current?.focus()
          if (open) setOpen(false)
          else show()
        }}/>
      {open && <div id="model-list" role="listbox" tabIndex={-1} aria-label="9router models" key={query}
        onMouseDown={e => e.preventDefault()}
        onScroll={e => {
          const el = e.currentTarget
          if (el.scrollTop + el.clientHeight >= el.scrollHeight - 30 && limit < matches.length) setLimit(limit + pageSize)
        }}>
        {matches.slice(0, limit).map((id, i) =>
          <div key={id} id={'model-' + i} role="option" aria-selected={id === value}
            data-active={active === i || undefined} onClick={() => choose(id)}>{id}</div>)}
        {!matches.length && <small role="option" aria-disabled="true">{emptyMessage()}</small>}
      </div>}
    </div>
    {error && <small className="model-error" role="alert">{error}</small>}
  </>
}
