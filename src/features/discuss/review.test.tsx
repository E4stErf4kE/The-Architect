import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { critique, type Blueprint, type Message } from '../../lib/llm'
import { LOCAL_SCOPE } from '../../lib/llm/scope'
import { update, useProject } from '../../store'
import { FLOWCHART_RULES } from '../blueprint/prompt'
import { flowchartImage } from '../blueprint/renderFlowchart'
import { ReviewMessage } from './Discuss'
import { decide, review, type DiscussionMessage, type Review } from './review'

const pos: Blueprint = {
  name: 'Shop POS', description: 'Ring up sales.', angle: 'Offline checkout',
  techStack: [{ name: 'Dexie', reason: 'Local transactions' }],
  flowchart: 'flowchart TD\n  A["Scan"] --> B["Sell"]',
  mvpFeatures: ['Scan items'], optionalFeatures: ['Receipts'],
  difficulty: 2, estimate: 'One week', skillsShown: ['Offline storage'],
  dataModel: [{ entity: 'Sale', fields: ['id', 'amount'] }],
}
const audit = { ...pos, estimate: 'Two weeks', mvpFeatures: [...pos.mvpFeatures, 'Audit log'] }
const alternative: Review = {
  role: 'assistant', base: pos, verdict: 'alternative', impact: 'Adds one table.',
  reply: '**Skip blockchain.** Consensus adds latency. Use a local audit log instead.', proposal: audit,
}
const completion = (value: unknown) => Response.json({ choices: [{ message: { content: JSON.stringify(value) } }] })

afterEach(() => {
  update(useProject.getInitialState())
  vi.unstubAllGlobals()
})

it('validates the verdict, short impact and complete blueprint or null', () => {
  for (const verdict of ['agree', 'caution', 'alternative']) {
    expect(critique.safeParse({ ...alternative, verdict, proposal: null }).success).toBe(true)
  }
  expect(critique.parse(alternative).proposal).toEqual(audit)
  for (const invalid of [
    { reply: '  ' }, { verdict: 'yes' }, { impact: '' }, { impact: 'x'.repeat(201) },
    { proposal: undefined }, { proposal: { name: 'Patch only' } },
  ]) {
    expect(critique.safeParse({ ...alternative, ...invalid }).success).toBe(false)
  }
})

it('opens with a critical same-language review and ignores an unchanged proposal', async () => {
  update({ key: 'test-connection', model: 'demo' })
  const fetch = vi.fn().mockResolvedValue(completion({ ...alternative, proposal: pos }))
  vi.stubGlobal('fetch', fetch)
  const { messages } = await review(pos, [], 'Aplikasi kasir')
  const [system, user] = JSON.parse(fetch.mock.calls[0][1].body).messages
  expect(system.content).toMatch(/^You are a critical technical reviewer/)
  expect(system.content).toContain('explain why and offer a better option')
  expect(system.content).toContain('Preserve all unrelated approved choices')
  expect(system.content).toContain('in the updated blueprint itself')
  expect(system.content).toContain("Reply in the user's language. Respond with JSON only.")
  expect(system.content).toContain('Format reply as GitHub-flavored Markdown.')
  expect(system.content).toContain('at most 4 columns, one row per line and a blank line before and after')
  expect(system.content).toContain('Never draw tables with other characters.')
  expect(system.content).toContain(FLOWCHART_RULES)
  expect(system.content).toContain('"proposal":null')
  expect(system.content.endsWith(LOCAL_SCOPE)).toBe(true)
  expect(system.content).not.toContain(pos.name)
  expect(user.role).toBe('user')
  expect(JSON.parse(user.content)).toEqual({ idea: 'Aplikasi kasir', blueprint: pos })
  expect(messages).toEqual([{ ...alternative, proposal: null }])
})

it('shows a review and proposal mentioning deployment without requesting a repair', async () => {
  update({ key: 'test-connection', model: 'demo' })
  const reply = 'Use MySQL on localhost. Do not deploy.'
  const proposal = { ...pos, angle: 'Hosted locally' }
  const fetch = vi.fn().mockResolvedValueOnce(completion({ ...alternative, reply, proposal }))
  vi.stubGlobal('fetch', fetch)
  const { messages } = await review(pos, [], 'Shop POS')
  expect(fetch).toHaveBeenCalledOnce()
  expect(messages).toEqual([{ ...alternative, reply, proposal }])
  expect(renderToStaticMarkup(<ReviewMessage entry={messages[0] as Review} current/>)).toContain(reply)
})

it('sends the approved version and at most ten recent messages, even when repairing a malformed proposal', async () => {
  update({ key: 'test-connection', model: 'demo' })
  const history: DiscussionMessage[] = Array.from({ length: 13 }, (_, i) => i % 2
    ? { ...alternative, reply: 'review ' + i, decision: 'applied' }
    : { role: 'user', content: 'question ' + i })
  history.push({ role: 'user', content: 'Deploy it to a VPS' })
  const declined = { reply: 'Deployment is outside the scope of The Architect.', verdict: 'caution', impact: 'No change.', proposal: null }
  const fetch = vi.fn()
    .mockResolvedValueOnce(completion({ ...declined, proposal: { name: 'Missing fields' } }))
    .mockResolvedValueOnce(completion(declined))
  vi.stubGlobal('fetch', fetch)
  const result = await review(audit, history, 'Shop POS')
  expect(result.messages).toEqual([...history, { role: 'assistant', base: audit, ...declined }])
  expect(fetch).toHaveBeenCalledTimes(2)
  for (const [index, [, request]] of fetch.mock.calls.entries()) {
    const [system, ...chat]: Message[] = JSON.parse(request.body).messages
    expect(system.content.endsWith(LOCAL_SCOPE)).toBe(true)
    expect(system.content).not.toContain(audit.name)
    expect(system.content).toContain('omit those tasks even if the user insists')
    expect(chat).toHaveLength(10)
    expect(chat[0].content).toBe(index ? 'question 6' : 'question 4')
    const latest = chat[index ? 7 : 9]
    expect(latest.role).toBe('user')
    expect(JSON.parse(latest.content)).toEqual({ idea: 'Shop POS', blueprint: audit, feedback: 'Deploy it to a VPS' })
    expect(chat[1]).toEqual({ role: 'assistant', content: expect.stringContaining('Proposal applied') })
  }
})

it('rejects without touching the blueprint or plan and never applies a rejected proposal', () => {
  const prompts = [{ title: 'Build', goal: 'Build the POS' }]
  update({ selected: pos, messages: [alternative], prompts })
  decide(alternative, 'rejected')
  const rejected = useProject.getState().messages[0]
  expect(rejected).toMatchObject({ decision: 'rejected' })
  if (rejected.role === 'assistant') decide(rejected, 'applied')
  expect(useProject.getState().selected).toBe(pos)
  expect(useProject.getState().prompts).toBe(prompts)
})

it('applies only to the reviewed version, invalidates old prompts and undoes changes in reverse order', async () => {
  const competing = { ...alternative, proposal: { ...pos, name: 'Other' } }
  update({ selected: pos, messages: [alternative, competing], prompts: [{ title: 'Old', goal: 'Old' }] })
  await decide(alternative, 'applied')
  await decide(competing, 'applied')
  expect(useProject.getState().selected).toBe(audit)
  expect(useProject.getState().prompts).toEqual([])
  const next = { ...alternative, base: audit, proposal: { ...audit, difficulty: 3 } }
  update(state => ({ messages: [...state.messages, next] }))
  await decide(next, 'applied')
  const [first, , second] = useProject.getState().messages as Review[]
  decide(first, 'undone')
  expect(useProject.getState().selected).toBe(next.proposal)
  decide(second, 'undone')
  expect(useProject.getState().selected).toBe(audit)
  decide(first, 'undone')
  expect(useProject.getState().selected).toBe(pos)
})

it('repairs an applied proposal once, shares its corrected version with history and supports Undo', async () => {
  const flowchart = 'flowchart TD\n A["Scan"] --> end["Done"]'
  const fixed = 'flowchart TD\n A["Scan"] --> Z["Done"]'
  const pending = { ...alternative, proposal: { ...audit, flowchart } }
  update({ selected: pos, messages: [pending], key: 'local-test-credential', model: 'demo' })
  const fetch = vi.fn().mockResolvedValueOnce(completion({ flowchart: fixed }))
  vi.stubGlobal('fetch', fetch)
  await Promise.all([decide(pending, 'applied'), decide(pending, 'applied')])
  expect(fetch).toHaveBeenCalledOnce()
  const { messages } = JSON.parse(fetch.mock.calls[0][1].body)
  expect(JSON.parse(messages[1].content)).toEqual({ flowchart, error: expect.stringContaining('keyword') })
  const applied = useProject.getState().messages[0] as Review
  expect(applied.proposal).toBe(useProject.getState().selected)
  expect(applied.proposal).toEqual({ ...audit, flowchart: fixed })
  expect((await flowchartImage(applied.proposal!.flowchart)).height).toBeGreaterThan(0)
  decide(applied, 'undone')
  expect(useProject.getState().selected).toBe(pos)
})

it('renders Markdown, verdict and changes without raw HTML, external images or actions on past proposals', () => {
  const entry = { ...alternative, reply: alternative.reply + '\n\n<script>bad()</script>\n\n![tracker](https://example.org/pixel)' }
  const html = renderToStaticMarkup(<ReviewMessage entry={entry} current/>)
  for (const text of ['<strong>Skip blockchain.</strong>', 'Alternative', entry.impact,
    'One week', 'Two weeks', 'Audit log', 'Apply', 'Reject']) expect(html).toContain(text)
  expect(html).not.toMatch(/<script|bad\(\)|<img|example\.org|Scan items/)
  expect(renderToStaticMarkup(<ReviewMessage entry={entry} current={false}/>)).not.toContain('<button')
  expect(renderToStaticMarkup(<ReviewMessage entry={{ ...entry, decision: 'rejected' }} current/>)).not.toContain('<button')
  expect(renderToStaticMarkup(<ReviewMessage entry={{ ...entry, proposal: null }} current/>)).not.toContain('Proposed changes')
})

it('renders GFM table cells and surrounding Markdown while ignoring raw HTML', () => {
  const reply = [
    '### Storage options', '',
    '| Option | API | Notes |',
    '| --- | --- | --- |',
    '| **IndexedDB** | `open()` | Local <script>window.executed=1</script> |',
    '| **Storage** | `getItem()` | Synchronous |', '',
    '- Read the [guide](https://example.org/docs)', '',
    '```', 'load()', '```',
  ].join('\n')
  const html = renderToStaticMarkup(<ReviewMessage entry={{ ...alternative, reply, proposal: null }} current/>)
  for (const text of ['<h3>Storage options</h3>', '<table>', '<thead>', '<th>Option</th>', '<tbody>',
    '<td><strong>IndexedDB</strong></td>', '<td><code>open()</code></td>', '<td>Synchronous</td>',
    '<li>Read the <a href="https://example.org/docs">guide</a></li>', '<pre><code>load()']) {
    expect(html).toContain(text)
  }
  expect(html).not.toMatch(/<script|&lt;script/i)
})

it('keeps the label of an unsafe link without making it clickable or loading an image', () => {
  const reply = [
    '<img src=x onerror=window.executed=1>',
    '[Unsafe](javascript:window.executed=1) and [Docs](https://example.org/docs)',
  ].join('\n\n')
  const entry = { ...alternative, reply, proposal: null }
  const html = renderToStaticMarkup(<ReviewMessage entry={entry} current/>)
  expect(html).toContain('<p>Unsafe and <a href="https://example.org/docs">Docs</a></p>')
  expect(html).not.toMatch(/<img|onerror|javascript:|window\.executed/i)
})

it('shows changed reasons, data fields, reordered features and diagram source as text', () => {
  const proposal = {
    ...audit, techStack: [{ name: 'Dexie', reason: 'Atomic sales' }],
    dataModel: [{ entity: 'Sale', fields: ['id', 'amount', 'cashier'] }],
    mvpFeatures: [...audit.mvpFeatures].reverse(), flowchart: 'flowchart TD\n  A["<script>"] --> B["Save"]',
  }
  const html = renderToStaticMarkup(<ReviewMessage entry={{ ...alternative, base: audit, proposal }} current/>)
  for (const text of ['Local transactions', 'Atomic sales', 'Sale (id, amount)', 'Sale (id, amount, cashier)',
    'MVP features', 'Flowchart', '&lt;script&gt;']) expect(html).toContain(text)
  expect(html).not.toMatch(/<script>|Estimate|Optional features|Skills shown/)
})

it('shows contract removals and resolutions before Apply and restores them on Undo', async () => {
  const base = { ...pos, architecture: { openQuestions: ['Which storage?'], delegated: ['Pick a cache size'] } }
  const proposal = { ...pos, architecture: { contracts: [
    { kind: 'config' as const, name: 'STORE_PATH', rule: 'Use a local directory <script>' },
  ] } }
  const entry = { ...alternative, base, proposal }
  const html = renderToStaticMarkup(<ReviewMessage entry={entry} current/>)
  expect(html).toContain('Which storage?')
  expect(html).toContain('Pick a cache size')
  expect(html).toContain('STORE_PATH')
  expect(html).toContain('&lt;script&gt;')
  update({ selected: base, messages: [entry] })
  await decide(entry, 'applied')
  expect(useProject.getState().selected?.architecture).toEqual(proposal.architecture)
  decide(useProject.getState().messages[0] as Review, 'undone')
  expect(useProject.getState().selected).toBe(base)
})
