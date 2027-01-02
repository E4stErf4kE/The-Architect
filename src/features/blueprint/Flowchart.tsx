import { useContext, useEffect, useRef, useState } from 'react'
import { RouterError, type Blueprint } from '../../lib/llm'
import { run, useProject } from '../../store'
import { ThemeContext } from '../../theme'
import { canExport } from '../prompts/exportSafety'
import { errorMessage, repairFlowchart, replaceFlowchart } from './repairFlowchart'
import type { flowchartImage } from './renderFlowchart'

function Failure({ blueprint, error }: { blueprint: Blueprint, error: string }) {
  const busy = useProject(state => state.busy)
  const [copy, setCopy] = useState('')
  const [notice, setNotice] = useState('')

  async function copyDetails() {
    try {
      const details = blueprint.flowchart + '\n\n' + error
      if (!canExport(details)) return
      await navigator.clipboard.writeText(details)
      setCopy('Copied')
    } catch {
      setCopy('Copy failed. Select the source and error to copy them.')
    }
  }

  function fix() {
    setNotice('')
    run('Fixing flowchart…', async signal => {
      try {
        const source = await repairFlowchart(blueprint.flowchart, error, signal)
        return replaceFlowchart(useProject.getState(), blueprint, source)
      } catch (failure) {
        if (!signal.aborted) setNotice(failure instanceof RouterError ? failure.message :
          'The repair failed validation. The original source is unchanged.')
        return {}
      }
    })
  }

  return <div className="diagram-failure">
    <small>Unable to draw this flowchart. Showing Mermaid source.</small>
    <pre>{blueprint.flowchart || 'No source provided.'}</pre>
    <details>
      <summary>Details</summary>
      <pre>{error}</pre>
      <button type="button" onClick={copyDetails}>Copy source and error</button>
      {copy && <small role="status">{copy}</small>}
    </details>
    <button type="button" onClick={fix} disabled={!!busy}>Fix flowchart</button>
    {notice && <small role="alert">{notice}</small>}
  </div>
}

type Drawing = Awaited<ReturnType<typeof flowchartImage>> | { error: string }

export function Flowchart({ blueprint }: { blueprint: Blueprint }) {
  const { name } = blueprint
  const theme = useContext(ThemeContext)
  const [drawing, setDrawing] = useState<Drawing>()
  const figure = useRef<HTMLElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    let active = true
    async function draw() {
      const card = figure.current?.closest('.blueprint')
      const animations = card?.getAnimations?.({ subtree: true }).filter(animation =>
        animation.playState === 'running' && Number.isFinite(animation.effect?.getComputedTiming().endTime)) ?? []
      const [{ flowchartImage }] = await Promise.all([
        import('./renderFlowchart'), document.fonts?.ready,
        Promise.allSettled(animations.map(animation => animation.finished)),
      ])
      if (!active || !figure.current?.isConnected) return
      const image = await flowchartImage(blueprint.flowchart, theme)
      if (active) setDrawing(image)
    }
    const frame = requestAnimationFrame(() => {
      draw().catch(error => { if (active) setDrawing({ error: errorMessage(error) }) })
    })
    return () => {
      active = false
      cancelAnimationFrame(frame)
    }
  }, [blueprint, theme])

  const alt = 'Flowchart for ' + name
  return <figure className="diagram" ref={figure}>
    <figcaption>Flowchart
      {drawing && 'src' in drawing && <button type="button" onClick={() => dialog.current?.showModal()}>Full size</button>}
    </figcaption>
    {!drawing ? <small role="status">Drawing flowchart…</small>
      : 'error' in drawing ? <Failure blueprint={blueprint} error={drawing.error}/>
      : <>
          <img {...drawing} alt={alt} onError={() => setDrawing(current => current === drawing
            ? { error: 'The browser could not decode the SVG image returned by Mermaid.' } : current)}/>
          <dialog ref={dialog} aria-label={alt}>
            <div>
              <strong>{name}</strong>
              <button type="button" onClick={() => dialog.current?.close()}>Close</button>
            </div>
            <div className="overflow-auto"><img {...drawing} alt={alt}/></div>
          </dialog>
        </>}
  </figure>
}
