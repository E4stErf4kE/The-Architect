import { containsKey } from '../../lib/llm/router'
import { update, useProject } from '../../store'

export function line(text: string) {
  return text.replace(/[\r\n\u2028\u2029]+/g, ' ')
}

// Outside the fenced prompts, keep untrusted labels and checks literal in Markdown.
export function literal(text: string) {
  return line(text).replace(/[\\`*_{}[\]()<>#+!|~&]/g, '\\$&')
}

// Block common credential forms even in restored text or when a different provider is selected.
// This is an extra safeguard. No pattern can identify arbitrary secret values in prose.
const credential = /\b(?:sk-(?:proj-)?[\w-]{16,}|gh[pousr]_[\w-]{20,}|github_pat_[\w-]{20,}|AKIA[A-Z0-9]{16}|eyJ[\w-]+\.[\w-]+\.[\w-]+)\b|-----BEGIN [\w ]*PRIVATE KEY-----|:\/\/[^/\s:@]+:[^/\s@]+@|\b(?:Bearer(?!\s+authentication\b)|Authorization:\s*Basic)\s+[\w.+/-]{12,}/i
const assigned = /\b(?:[\w-]{1,64}[_-])?(?:api[_ -]?key|(?:access[_ -]?|refresh[_ -]?)?token|(?:client[_ -]?)?secret|pass(?:word|phrase)|passwd)["']?\s*[:=]\s*["']?(?!string\b|process\.env\.|os\.getenv|example\b|placeholder\b|redacted\b|your[_-])[a-z0-9][^\s"',;]{3,}/i

export function possibleCredential(text: string) {
  return credential.test(text) || assigned.test(text)
}

export function canExport(text: string) {
  const { key } = useProject.getState()
  const raw = text.replace(/\\([\\`*_{}[\]()<>#+!|~&])/g, '$1')
  if (containsKey(text, key) || containsKey(text, literal(key)) || containsKey(raw, key)) {
    update({ error: 'Cannot export text containing your 9router API key.' })
    return false
  }
  if (possibleCredential(raw)) {
    update({ error: 'Cannot export a possible credential. Replace secret values with placeholders in the project or regenerate the affected step.' })
    return false
  }
  return true
}
