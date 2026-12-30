import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LOCAL_SCOPE } from '../../lib/llm/scope'
import { update, useProject } from '../../store'
import { agentsMarkdown, canExport, download, promptsMarkdown } from './downloads'
import { parseAnswer, plan } from './format'
import { generatePrompts, toggleCheck } from './generate'
import { PromptCard } from './Prompts'

const blueprint = {
  name: 'Catatan', description: 'Catatan pribadi', angle: 'Lokal',
  techStack: [{ name: 'React', reason: 'UI' }], flowchart: '', mvpFeatures: ['Tulis'],
  optionalFeatures: [], difficulty: 1, estimate: '1 hari', skillsShown: ['UI'],
  dataModel: [{ entity: 'Note', fields: ['text'] }],
}
const steps = [
  { title: 'Setup', goal: 'Create the project and AGENTS.md' },
  { title: 'Notes', goal: 'Edit notes' },
  { title: 'README', goal: 'Explain the architecture and how to run locally' },
]
const checks = '1. Jalankan npm test dan lihat semua lulus.\n- Klik Baru dan lihat editor.\nKlik Simpan dan lihat catatan.'
const answer = (prompt: string) => prompt + '\n===CHECKS===\n' + checks
const completion = (content: string) => Response.json({ choices: [{ message: { content } }] })
const state = useProject.getState

beforeEach(() => {
  update({ step: 2, key: 'router-test-key', model: 'demo', idea: 'Catatan', selected: blueprint })
})
afterEach(() => {
  update(useProject.getInitialState(), true)
  vi.unstubAllGlobals()
})

it('validates ordered steps without a fixed step count and rejects out-of-scope tasks', () => {
  const many = Array.from({ length: 42 }, (_, i) => ({ title: 'Task ' + i, goal: 'Run locally' }))
  expect(plan.parse({ steps: many }).steps).toEqual(many)
  for (const invalid of [[], [{ title: 'Setup' }], [{ ...steps[0], goal: ' ' }],
    [{ ...steps[1], goal: 'Deploy on Vercel' }], [{ ...steps[0], title: 'Hosting' }]]) {
    expect(plan.safeParse({ steps: invalid }).success).toBe(false)
  }
})

it('opens Prompts immediately, plans once, then writes in order with scoped context only', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(completion(JSON.stringify({ steps })))
  for (const step of steps) fetch.mockResolvedValueOnce(completion(answer(step.goal + '. Commit and stop.')))
  vi.stubGlobal('fetch', fetch)
  const run = generatePrompts()
  expect(state()).toMatchObject({ step: 3, busy: 'Planning build steps…' })
  await run
  await generatePrompts()
  expect(fetch).toHaveBeenCalledTimes(4)
  for (const [i, [, request]] of fetch.mock.calls.entries()) {
    const [system, user] = JSON.parse(request.body).messages
    expect(system.content.endsWith(LOCAL_SCOPE)).toBe(true)
    const context = JSON.parse(user.content)
    expect(context.blueprint).toEqual(blueprint)
    if (!i) {
      expect(system.content).toMatch(/^Plan the ordered build steps.*AGENTS.md.*README/)
    } else {
      expect(system.content).toMatch(/^You write prompts.*English.*===CHECKS===.*same language/)
      expect(context).toMatchObject({ plan: { steps }, stepNumber: i, step: steps[i - 1] })
      expect(context.plan.steps).toEqual(steps)
      if (i === 1) expect(context.agents).toContain(agentsMarkdown)
    }
  }
  expect(state().prompts.map(step => step.result?.prompt)).toEqual(steps.map(step => step.goal + '. Commit and stop.'))
})

it('keeps a bad answer isolated and regenerates only that step, preserving other results and ticks', async () => {
  update({ prompts: steps })
  const fetch = vi.fn()
    .mockResolvedValueOnce(completion(answer('Setup')))
    .mockResolvedValueOnce(completion('Missing separator'))
    .mockResolvedValueOnce(completion(answer('README')))
    .mockResolvedValueOnce(completion(answer('Editor')))
    .mockResolvedValueOnce(completion('Bad replacement'))
    .mockResolvedValueOnce(completion(answer('New setup')))
  vi.stubGlobal('fetch', fetch)
  await generatePrompts()
  toggleCheck(0, 1)
  const [first, failed, last] = state().prompts
  expect(failed.result).toBeUndefined()
  expect(renderToStaticMarkup(<PromptCard step={failed} index={1}/>)).toMatch(/Regenerate.*===CHECKS===/)
  await generatePrompts(1)
  expect(state().prompts[1].result?.prompt).toBe('Editor')
  expect(state().prompts[2]).toBe(last)
  expect(state().prompts[0]).toBe(first)
  await generatePrompts(0)
  expect(state().prompts[0].result?.checks[1].done).toBe(true)
  await generatePrompts(0)
  expect(state().prompts[0].result?.checks[1].done).toBe(false)
  expect(fetch).toHaveBeenCalledTimes(6)
})

it('aborts the in-flight request and resumes at the first missing prompt', async () => {
  update({ prompts: steps })
  const fetch = vi.fn()
    .mockResolvedValueOnce(completion(answer('Setup')))
    .mockImplementationOnce((_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason))
    }))
    .mockResolvedValueOnce(completion(answer('Edit')))
    .mockResolvedValueOnce(completion(answer('Explain')))
  vi.stubGlobal('fetch', fetch)
  const pending = generatePrompts()
  await vi.waitFor(() => expect(state().generation?.index).toBe(1))
  await generatePrompts()
  state().generation!.controller.abort()
  await pending
  expect(state().busy).toBe('')
  expect(state().prompts[1]).toEqual(steps[1])
  await generatePrompts()
  expect(fetch.mock.calls.map(([, req]) => JSON.parse(JSON.parse(req.body).messages[1].content).stepNumber))
    .toEqual([1, 2, 2, 3])
})

it('accepts real commands and CRLF, renders escaped text and exports checks outside the fences', () => {
  const prompt = 'Run npm test -- src/**/*.test.ts && npm run build.\nKeep <script> inert. Do not set up deployment.'
  const result = parseAnswer(answer(prompt).replaceAll('\n', '\r\n'))
  expect(result.prompt).toBe(prompt)
  expect(result.checks[0]).toEqual({ text: 'Jalankan npm test dan lihat semua lulus.', done: false })
  result.checks[1].done = true
  const step = { ...steps[0], result }
  const html = renderToStaticMarkup(<PromptCard step={step} index={0}/>)
  expect(html).toMatch(/<pre>[\s\S]*&lt;script&gt;[\s\S]*<\/pre>.*How to check/)
  expect(html).not.toContain('===CHECKS===')
  expect(html.match(/type="checkbox"/g)).toHaveLength(3)
  expect(promptsMarkdown([step])).toContain('```text\n' + prompt + '\n```\n\n### How to check')
  expect(promptsMarkdown([step])).toContain('- [x] Klik Baru dan lihat editor.')
  expect(agentsMarkdown).toContain('runs locally, stays ready to deploy and must not set up deployment')
})

it('renders generated HTML and links literally in prompts and checks', async () => {
  const image = '<img src=x onerror=window.executed=1>'
  const link = '<a href="javascript:window.executed=1">Open</a>'
  const prompt = 'Display ' + image + ' and ' + link
  const lines = [image, link, '<strong>Check this</strong>']
  update({ prompts: [steps[0]] })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(completion([prompt, '===CHECKS===', ...lines].join('\n'))))
  await generatePrompts()
  const [step] = state().prompts
  expect(step.result?.prompt).toBe(prompt)
  expect(step.result?.checks.map(check => check.text)).toEqual(lines)
  const html = renderToStaticMarkup(<PromptCard step={step} index={0}/>)
  expect(html).toContain('<pre>Display &lt;img')
  expect(html).toContain('<span>&lt;img src=x onerror=window.executed=1&gt;</span>')
  expect(html).toContain('<span>&lt;a href=&quot;javascript:window.executed=1&quot;&gt;Open&lt;/a&gt;</span>')
  expect(html).toContain('<span>&lt;strong&gt;Check this&lt;/strong&gt;</span>')
  expect(html).not.toMatch(/<img|<a\b|<strong>|<script/i)
})

it('blocks a key in restored prompt text or a Markdown download before creating a file', () => {
  const { key } = state()
  const result = parseAnswer(answer('Build using ' + key))
  expect(canExport(result.prompt)).toBe(false)
  update({ error: '' })
  download('PROMPTS.md', promptsMarkdown([{ ...steps[0], result }]))
  expect(state().error).toContain('Cannot export')
  expect(state().error).not.toContain(key)
  expect(canExport(agentsMarkdown)).toBe(true)
})

it('preserves local addresses, flags and the scope instruction about future readiness', () => {
  const prompt = 'Keep it ready for the user to deploy later. Never include deployment or hosting.'
  const lines = ['127.0.0.1:8080 should show the editor.', '--help should print usage.', '3. Open Notes and see a list.']
  const result = parseAnswer([prompt, '===CHECKS===', ...lines].join('\n'))
  expect(result.checks.map(check => check.text)).toEqual([lines[0], lines[1], 'Open Notes and see a list.'])
})

it.each(['No checks', 'Inline ===CHECKS===\na\nb\nc', answer(''), answer('Two') + '\n===CHECKS===',
  'Task\n===CHECKS===\na\nb', answer('Too many') + '\na\nb\nc\nd\ne',
  ...['# Heading', '**bold**', '_italics_', '`code`', '| a | b |', 'a → b', '✅', '-----',
    'Deploy the app', 'Set up hosting', 'Create a VPS'].map(answer),
])('rejects incomplete, decorated or nonlocal output %#', content => {
  expect(() => parseAnswer(content)).toThrow()
})
