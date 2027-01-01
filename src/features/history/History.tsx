import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { deleteProject, projects, type SavedProject } from '../../lib/db'
import { blankProject, update, useProject } from '../../store'
import { isSavedProject, openProject } from './projects'
import './history.css'

const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export function History() {
  const { projectId, busy } = useProject()
  const dialog = useRef<HTMLDialogElement>(null)
  const [items, setItems] = useState<SavedProject[]>([])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function show() {
    setPending(true)
    setError('')
    dialog.current?.showModal()
    try {
      const records = await projects.orderBy('updatedAt').reverse().toArray()
      const valid = records.filter(isSavedProject)
      setItems(valid)
      if (valid.length !== records.length) setError('Some saved projects could not be read. They remain in browser storage.')
    } catch {
      setError('Could not read projects from this browser.')
    } finally {
      setPending(false)
    }
  }

  function open(project?: SavedProject) {
    dialog.current?.close()
    update(project ? openProject(project) : { ...blankProject, step: 1, error: '' })
    window.scrollTo(0, 0)
  }

  async function remove(project: SavedProject) {
    if (!window.confirm(`Delete “${project.selected?.name}” and all its discussion, prompts and checks from this browser?`)) return
    setPending(true)
    setError('')
    try {
      await deleteProject(project.id)
      setItems(list => list.filter(item => item.id !== project.id))
      if (project.id === projectId) update({ ...blankProject, step: 1, error: '' })
    } catch {
      setError('Could not delete this project. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return <>
    <button className="lock history-button" type="button" aria-label="History" title="History" disabled={!!busy}
      aria-haspopup="dialog" onClick={show}>
      <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor"
        strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 3v5h5M2.5 8a7.6 7.6 0 1 1 .8 6M10 6v4l3 2"/>
      </svg>
      <span>History</span>
    </button>
    {createPortal(<dialog className="history panel" ref={dialog} aria-labelledby="history-title" onClose={() => setItems([])}>
      <div className="history-heading">
        <h2 id="history-title">History</h2>
        <button className="lock" type="button" onClick={() => dialog.current?.close()}>Close</button>
      </div>
      <fieldset disabled={pending}>
        <div className="history-heading">
          <p>Projects saved in this browser</p>
          <button type="button" className="secondary" onClick={() => open()}>New project</button>
        </div>
        {error && <div role="alert">{error}</div>}
        {!error && !items.length && <p role="status">{pending ? 'Loading…' : 'Choose a blueprint to save your first project.'}</p>}
        <ul>
          {items.map(project => {
            const { id, updatedAt, selected, prompts, idea } = project
            const ready = prompts.filter(step => step.result).length
            return <li key={id}>
              <div>
                <h3>{selected?.name} {id === projectId && <span>Current</span>}</h3>
                <p className="line-clamp-2">{idea}</p>
                <small>{date.format(updatedAt)} · {prompts.length ? `${ready}/${prompts.length} prompts` :
                  project.step === 3 ? 'Planning paused' : 'Discussion'}</small>
              </div>
              <div className="history-actions">
                <button className="lock" type="button" onClick={() => open(project)}>Open</button>
                <button className="delete" type="button" onClick={() => remove(project)}>Delete</button>
              </div>
            </li>
          })}
        </ul>
      </fieldset>
    </dialog>, document.body)}
  </>
}
