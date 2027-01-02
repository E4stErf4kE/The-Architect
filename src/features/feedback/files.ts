import { parseReport, reportName, sensitive, type ReportRecord } from './report'

export type Attachment = { name: string, bytes: number, text: string, records?: ReportRecord[] }
const supported = /\.(md|txt|json|jsonc|toml|ya?ml|xml|csv|ini|[cm]?[jt]sx?|py|rs|go|java|kt|cs|cpp|c|h|rb|php|swift|sql|sh|css|html|vue|svelte)$/i
const unsafe = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/
const kib = 1024

export async function attach(existing: Attachment[], files: File[], key: string) {
  if (files.length + existing.length > 4 ||
    files.reduce((total, f) => total + f.size, existing.reduce((total, f) => total + f.bytes, 0)) > 64 * kib) {
    throw Error('Choose up to four files totaling at most 64 KiB.')
  }
  const list = [...existing]
  for (const file of files) {
    const { name, size } = file
    if (!supported.test(name) || unsafe.test(name) || name.length > 120 || /[\\/\r\n\t]/.test(name) ||
      /^(\.env\b|credentials\.|secrets?\.)/i.test(name)) throw Error('Unsupported or sensitive filename. Choose a text, source or configuration file.')
    if (!size || size > 48 * kib) throw Error('Each file must contain text and be at most 48 KiB.')
    if (list.some(item => item.name.toLowerCase() === name.toLowerCase())) throw Error('Remove the previous file with this name first.')
    let text: string
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()) }
    catch { throw Error('Could not read this file as UTF-8 text.') }
    if (!text.trim() || unsafe.test(text)) throw Error('Empty, binary or unsafe text. Use plain UTF-8.')
    if (sensitive(name, key) || sensitive(text, key)) throw Error('Possible credential. Redact before attaching.')
    const report = name.toLowerCase() === reportName
    if (!report && text.includes('```ta-report')) throw Error('Attach implementation reports as ta_report.md.')
    list.push({ name, bytes: size, text, records: report ? parseReport(text, key) : undefined })
  }
  return list
}
