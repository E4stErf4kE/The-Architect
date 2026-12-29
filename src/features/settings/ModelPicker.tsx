import { useEffect, useRef, useState } from 'react'
import { models, RouterError, type Connection } from '../../lib/llm/router'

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
  const expanded = open && choices.length > 0

  useEffect(() => {
    setChoices([])
    setError('')
    setLoading(false)
    return () => request.current?.abort()
  }, [connection.url, connection.key])

  useEffect(() => {
    if (expanded && active >= 0) {
      document.getElementById('model-' + active)?.scrollIntoView({ block: 'nearest' })
    }
  }, [expanded, active])

  function show(text = '') {
    setQuery(text.trim().toLowerCase())
    setActive(-1)
    setLimit(pageSize)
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
      show()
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

  return <>
    <div className="field-heading">
      <label htmlFor="model">Model</label>
      <button type="button" disabled={loading || !connection.key || !connection.url} onClick={load}>
        {loading ? 'Loading…' : choices.length ? 'Reload models' : 'Load models'}
      </button>
    </div>
    <div className="relative">
      <input id="model" ref={input} required maxLength={200} autoComplete="off" spellCheck={false}
        role="combobox" aria-autocomplete="list" aria-controls={expanded ? 'model-list' : undefined}
        aria-expanded={expanded} aria-activedescendant={expanded && active >= 0 ? 'model-' + active : undefined}
        placeholder="Search or type a model ID" value={value}
        onFocus={() => show()} onClick={() => { if (!expanded) show() }} onBlur={() => setOpen(false)}
        onChange={e => { onChange(e.target.value); show(e.target.value) }}
        onKeyDown={e => {
          if (e.key === 'Escape') setOpen(false)
          if (e.key === 'Enter' && expanded && active >= 0) {
            e.preventDefault()
            choose(matches[active])
          }
          if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && choices.length) {
            e.preventDefault()
            if (!expanded) return show()
            const next = Math.min(matches.length - 1, Math.max(0, active + (e.key === 'ArrowDown' ? 1 : -1)))
            if (next >= limit) setLimit(limit + pageSize)
            setActive(next)
          }
        }}/>
      {choices.length > 0 && <span className="chevron" aria-hidden="true"/>}
      {expanded && <div id="model-list" role="listbox" aria-label="9router models" key={query}
        onScroll={e => {
          const el = e.currentTarget
          if (el.scrollTop + el.clientHeight >= el.scrollHeight - 30 && limit < matches.length) setLimit(limit + pageSize)
        }}>
        {matches.slice(0, limit).map((id, i) =>
          <div key={id} id={'model-' + i} role="option" aria-selected={active === i}
            onMouseDown={e => e.preventDefault()} onClick={() => choose(id)}>{id}</div>)}
        {!matches.length && <small>No matches. You can use the typed ID.</small>}
      </div>}
    </div>
    {error && <small className="model-error" role="alert">{error}</small>}
  </>
}
