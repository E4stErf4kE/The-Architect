import { containsKey } from '../../lib/llm/router'
import { update, useProject } from '../../store'
import type { PromptStep } from './format'

export const agentsMarkdown = `# Project instructions

This project runs locally, stays ready to deploy and must not set up deployment.

- Run any server on localhost. Do not configure hosting or deployment.
- Read configuration from environment variables. Keep .env.example up to date with safe placeholders.
- Never log or commit secrets. Keep local environment files out of version control.
- Keep the production build working and verify the changes locally.
- Complete only the requested step, check its acceptance criteria, commit and stop.
`

// Outside the fenced prompts, keep untrusted labels and checks literal in Markdown.
function literal(text: string) {
  return text.replace(/[\\`*_{}[\]()<>#+!|~&]/g, '\\$&')
}

export function promptsMarkdown(prompts: PromptStep[]) {
  return prompts.map(({ title, result }, index) => {
    if (!result) throw new Error('Finish all prompts before exporting.')
    // Keep even a prompt containing its own Markdown fences inside the text block.
    const longest = (result.prompt.match(/`+/g) ?? []).reduce((size, run) => Math.max(size, run.length), 2)
    const fence = '`'.repeat(longest + 1)
    const checks = result.checks.map(({ text, done }) => '- [' + (done ? 'x' : ' ') + '] ' + literal(text))
    return [
      '## ' + (index + 1) + '. ' + literal(title), '',
      fence + 'text', result.prompt, fence, '',
      ...(checks.length ? ['### How to check', '', ...checks, ''] : []),
    ].join('\n')
  }).join('\n')
}

// Check the final text too, including prompts restored from older projects.
export function canExport(text: string) {
  if (!containsKey(text, useProject.getState().key)) return true
  update({ error: 'Cannot export text containing your 9router API key.' })
  return false
}

export function download(filename: 'AGENTS.md' | 'PROMPTS.md', text: string) {
  if (!canExport(text)) return
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }))
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
