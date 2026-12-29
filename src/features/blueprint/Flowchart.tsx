import { useEffect, useRef, useState } from 'react'
import type { flowchartImage } from './renderFlowchart'

export function Flowchart({ source, name }: { source: string, name: string }) {
  const [image, setImage] = useState<Awaited<ReturnType<typeof flowchartImage>>>()
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    let active = true
    import('./renderFlowchart').then(({ flowchartImage }) => flowchartImage(source))
      .catch(() => null)
      .then(result => { if (active) setImage(result) })
    return () => { active = false }
  }, [source])

  const alt = 'Flowchart for ' + name
  return <figure className="diagram">
    <figcaption>Flowchart
      {image && <button type="button" onClick={() => dialog.current?.showModal()}>Full size</button>}
    </figcaption>
    {image === undefined ? <small role="status">Drawing flowchart…</small>
      : image ? <>
          <img {...image} alt={alt} onError={() => setImage(null)}/>
          <dialog ref={dialog} aria-label={alt}>
            <div>
              <strong>{name}</strong>
              <button type="button" onClick={() => dialog.current?.close()}>Close</button>
            </div>
            <div className="overflow-auto"><img {...image} alt={alt}/></div>
          </dialog>
        </>
        : <div>
          <small>Unable to draw this flowchart. Showing Mermaid source.</small>
          <pre>{source || 'No source provided.'}</pre>
        </div>}
  </figure>
}
