import { useState } from 'react'
import { useProject } from '../../store'

export function Prompts() {
  const { prompts, selected } = useProject()
  const [copied, setCopied] = useState<number>()
  return <section>
    <p className="eyebrow">Step 04 / 04</p>
    <h1>Implementation prompts</h1>
    <p>{selected?.name} · Review each prompt before sending it to your coding agent in order.</p>
    {prompts.map(({ title, prompt }, i) => <article key={i}>
      <div className="flex justify-between gap-4">
        <strong>{i + 1}. {title}</strong>
        <button className="text-orange-700 dark:text-orange-300 font-semibold" onClick={async () => {
          try { await navigator.clipboard.writeText(prompt); setCopied(i) }
          catch { setCopied(-1) }
        }}>{copied === i ? 'Copied' : 'Copy'}</button>
      </div>
      <div className="whitespace-pre-wrap select-text">{prompt}</div>
    </article>)}
    {copied === -1 && <p role="alert">Select the prompt text and copy it manually.</p>}
  </section>
}
