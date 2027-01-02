import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { chatJSON, defaultUrl, proposalsFor, type Blueprint } from '../../lib/llm'
import { LOCAL_SCOPE } from '../../lib/llm/scope'
import { update, useProject } from '../../store'
import { BlueprintCard, BlueprintDetails } from './BlueprintCard'
import { checkFlowchart } from './repairFlowchart'
import { blueprintMessages, FLOWCHART_RULES } from './prompt'
import { flowchartImage, parseFlowchart } from './renderFlowchart'

const pos: Blueprint = {
  name: 'Shop POS',
  description: 'Ring up sales during an outage.',
  angle: 'Offline checkout',
  techStack: [{ name: 'Dexie', reason: 'Queue transactions locally' }],
  flowchart: 'flowchart TD\n  A["Scan product"] --> B["Record sale"]',
  mvpFeatures: ['Scan products'],
  optionalFeatures: ['Print receipts'],
  difficulty: 2,
  estimate: 'One week',
  skillsShown: ['Offline storage'],
  dataModel: [{ entity: 'Sale', fields: ['id', 'amount'] }],
}

afterEach(() => {
  vi.unstubAllGlobals()
  update(useProject.getInitialState(), true)
})

it('requests three to five blueprints by default and discards extras', () => {
  expect(blueprintMessages('Aplikasi POS', '', [])[0].content).toContain('3 to 5 blueprints')
  const proposals = proposalsFor('Auto')
  for (const n of [0, 1, 2, 3, 4, 5, 6]) {
    const result = proposals.safeParse({ blueprints: Array(n).fill(pos) })
    expect(result.success).toBe(n >= 3)
    if (result.success) expect(result.data.blueprints).toHaveLength(Math.min(n, 5))
  }
})

it('uses the existing comparison fields for project-specific tradeoffs without requiring a database', () => {
  const [system, user] = blueprintMessages('Offline field guide for desktop', '', [], 2)
  expect(system.content).toContain('angle and tech stack reasons')
  expect(system.content).toContain('preserve offline use')
  expect(system.content).toContain('desktop packaging or CLI installation')
  expect(system.content).toContain('inputs or content in the data model')
  expect(JSON.parse(user.content)).toEqual({ idea: 'Offline field guide for desktop' })
})

it.each([1, 2, 3, 4, 5] as const)('requests and validates exactly %i blueprints', count => {
  const [system] = blueprintMessages('Aplikasi POS', '', [], count)
  expect(system.content).toContain('exactly ' + count + ' blueprint')
  expect(system.content).not.toContain('3 to 5')
  expect(system.content.endsWith(LOCAL_SCOPE)).toBe(true)
  expect(system.content).toContain(FLOWCHART_RULES)
  const expected = Array.from({ length: count }, (_, i) => ({ ...pos, name: 'POS ' + i }))
  const proposals = proposalsFor(count)
  expect(proposals.parse({ blueprints: [...expected, null, pos] }).blueprints).toEqual(expected)
  expect(proposals.safeParse({ blueprints: expected.slice(1) }).success).toBe(false)
})

it('accepts both difficulty endpoints', () => {
  for (const difficulty of [1, 5]) {
    expect(proposalsFor(1).safeParse({ blueprints: [{ ...pos, difficulty, optionalFeatures: [] }] }).success).toBe(true)
  }
})

it.each([
  { difficulty: 0 }, { difficulty: 6 }, { difficulty: 1.5 }, { difficulty: '2' },
  { name: '  ' }, { description: null }, { angle: undefined }, { flowchart: 10 },
  { techStack: [{ name: 'Tool' }] }, { mvpFeatures: [] }, { optionalFeatures: [1] },
  { estimate: 3 }, { skillsShown: [''] }, { dataModel: [{ entity: 'Sale', fields: [] }] },
])('rejects incomplete or malformed card data %o', invalid => {
  expect(proposalsFor(1).safeParse({ blueprints: [{ ...pos, ...invalid }] }).success).toBe(false)
})

it('keeps the idea and optional preferences out of the system message', () => {
  const blueprintPrompt = blueprintMessages('Aplikasi POS', '', [])[0].content
  const shape = JSON.parse(blueprintPrompt.slice(blueprintPrompt.indexOf('{'), blueprintPrompt.lastIndexOf('}') + 1))
  expect(proposalsFor(1).parse(shape).blueprints[0].flowchart).toContain('A["Start"]')
  expect(blueprintMessages('Aplikasi POS', '', [])[1].content).toBe('{"idea":"Aplikasi POS"}')
  expect(blueprintMessages('Aplikasi POS', 'Beginner', ['SQL'])).toEqual([
    { role: 'system', content: blueprintPrompt },
    { role: 'user', content: '{"idea":"Aplikasi POS","level":"Beginner","targetSkills":["SQL"]}' },
  ])
})

it('shows a blueprint mentioning hosting without requesting a repair', async () => {
  const card = { ...pos, techStack: [{ name: 'MySQL', reason: 'Hosted locally. Do not deploy.' }] }
  const content = JSON.stringify({ blueprints: [card] })
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ choices: [{ message: { content } }] }))
  vi.stubGlobal('fetch', fetch)
  const result = await chatJSON(blueprintMessages('Aplikasi POS', '', [], 1), proposalsFor(1), {
    connection: { url: defaultUrl, key: 'fixture', model: 'demo' },
  })
  expect(fetch).toHaveBeenCalledOnce()
  expect(result.blueprints).toEqual([card])
  expect(renderToStaticMarkup(<BlueprintDetails blueprint={result.blueprints[0]}/>)).toContain(card.techStack[0].reason)
})

it('keeps complete cards when one flowchart is broken, without requesting JSON repair', async () => {
  const broken = { ...pos, name: 'Inventory <script>', flowchart: 'flowchart TD\n A["Unclosed"' }
  const content = JSON.stringify({ blueprints: [pos, broken] })
  const fetch = vi.fn(async () => Response.json({ choices: [{ message: { content } }] }))
  vi.stubGlobal('fetch', fetch)
  const result = await chatJSON(blueprintMessages('Aplikasi POS', '', [], 2), proposalsFor(2), {
    connection: { url: defaultUrl, key: 'fixture', model: 'demo' },
  })
  expect(fetch).toHaveBeenCalledOnce()
  expect(result.blueprints).toEqual([pos, broken])
  expect((await flowchartImage(pos.flowchart)).src).toMatch(/^data:image\/svg\+xml/)
  await expect(flowchartImage(broken.flowchart)).rejects.toThrow(/Unclosed node label/)
})

const parentheses = 'flowchart TD\n  A["Start"] -->|Yes (accept)| B["Finish"]'
const keyword = 'flowchart TD\n  A["Start"] --> end["Finish"]'
const valid = 'flowchart TD\n  A["Start"] -->|"Yes (accept)"| B["Finish"]'

it.each([
  [parentheses, /got `\(`/],
  [keyword, /`end` is a keyword/],
] as const)('repairs just the invalid chart once and renders the result: %s', async (flowchart, diagnostic) => {
  const broken = { ...pos, flowchart }
  await expect(parseFlowchart(flowchart)).rejects.toThrow(diagnostic)
  await expect(flowchartImage(flowchart)).rejects.toThrow(diagnostic)
  update({ key: 'local-test-credential', model: 'demo' })
  const content = JSON.stringify({ flowchart: valid, name: 'Ignore this' })
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ choices: [{ message: { content } }] }))
  vi.stubGlobal('fetch', fetch)
  const result = await checkFlowchart(broken, new AbortController().signal)
  expect(fetch).toHaveBeenCalledOnce()
  const messages = JSON.parse(fetch.mock.calls[0][1].body).messages
  expect(messages).toHaveLength(2)
  expect(messages[0].content.endsWith(LOCAL_SCOPE)).toBe(true)
  expect(messages[0].content).toContain(FLOWCHART_RULES)
  expect(JSON.stringify(messages)).not.toContain(pos.name)
  expect(JSON.parse(messages[1].content)).toEqual({ flowchart, error: expect.stringMatching(diagnostic) })
  expect(result).toEqual({ ...pos, flowchart: valid })
  expect(decodeURIComponent((await flowchartImage(result.flowchart)).src)).toContain('Yes (accept)')
})

it('parses and draws a valid chart without a repair request', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const card = { ...pos, flowchart: valid }
  expect(await checkFlowchart(card, new AbortController().signal)).toBe(card)
  expect((await flowchartImage(valid)).width).toBeGreaterThan(0)
  expect(fetch).not.toHaveBeenCalled()
})

it('does not start a repair when generation is cancelled', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const signal = AbortSignal.abort()
  await expect(checkFlowchart({ ...pos, flowchart: keyword }, signal)).rejects.toBe(signal.reason)
  expect(fetch).not.toHaveBeenCalled()
})

it.each(['invalid JSON', 'invalid chart', 'HTTP 429'])('keeps the original after one failed repair (%s)', async failure => {
  const broken = { ...pos, flowchart: parentheses }
  update({ key: 'local-test-credential', model: 'demo' })
  const content = failure === 'invalid JSON' ? 'Oops' : JSON.stringify({ flowchart: keyword })
  const fetch = vi.fn().mockResolvedValueOnce(failure === 'HTTP 429' ? new Response(null, { status: 429 })
    : Response.json({ choices: [{ message: { content } }] }))
  vi.stubGlobal('fetch', fetch)
  expect(await checkFlowchart(broken, new AbortController().signal)).toBe(broken)
  expect(fetch).toHaveBeenCalledOnce()
})

it('starts with a compact summary and mounts the flowchart and complete details only on expansion', () => {
  const techStack = ['Dexie', 'React', 'Vite', 'Vitest'].map(name => ({ name, reason: 'Reason for ' + name }))
  const blueprint = { ...pos, name: 'Inventory <script>', techStack }
  const card = renderToStaticMarkup(<BlueprintCard blueprint={blueprint} number={2}/>)
  for (const text of ['Inventory &lt;script&gt;', pos.angle, pos.description, pos.estimate, 'Difficulty 2/5',
    'Dexie', 'React', 'Vite', 'Choose', 'Show more', 'aria-expanded="false"', 'line-clamp-2']) {
    expect(card).toContain(text)
  }
  const details = renderToStaticMarkup(<BlueprintDetails blueprint={blueprint}/>)
  for (const text of ['Vitest', 'Flowchart', ...techStack.map(tool => tool.reason), ...pos.mvpFeatures,
    ...pos.optionalFeatures, ...pos.skillsShown, pos.dataModel[0].entity, pos.dataModel[0].fields.join(', ')]) {
    expect(card).not.toContain(text)
    expect(details).toContain(text)
  }
})

function mockDarkTheme() {
  const colors: Record<string, string> = {
    '--bg': '#141210', '--surface': '#1d1a17', '--raised': '#26221e', '--border': '#38322c',
    '--text': '#f1ece6', '--muted': '#b0a79d', '--accent': '#e8a95b',
  }
  vi.stubGlobal('document', { documentElement: {} })
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (name: string) => colors[name] ?? '' }))
  return Object.values(colors)
}

it('renders independent light and dark Mermaid images for the same open chart', async () => {
  const colors = mockDarkTheme()
  const source = 'flowchart TD\n subgraph Shop\n A[Scan] -->|Ready| B[Save]\n end'
  const [light, dark] = await Promise.all([flowchartImage(source, 'light'), flowchartImage(source, 'dark')])
  expect(decodeURIComponent(light!.src)).toContain('#ffffff')
  const svg = decodeURIComponent(dark!.src)
  for (const color of colors) expect(svg).toContain(color)
  const again = await flowchartImage(source, 'light')
  const ids = [light, dark, again].map(image => decodeURIComponent(image.src).match(/<svg [^>]*id="([^"]+)"/)?.[1])
  expect(new Set(ids).size).toBe(3)
  expect(again.width).toBe(light.width)
  expect(decodeURIComponent(again.src)).toContain('#ffffff')
})

it('keeps chart style overrides from replacing dark colors or changing labels', async () => {
  mockDarkTheme()
  const source = 'flowchart TD\n A["Use #123456"] --> B:::custom\n classDef custom fill:#000,color:white\n style A stroke:red\n linkStyle 0 stroke:blue'
  const dark = decodeURIComponent((await flowchartImage(source, 'dark'))!.src)
  expect(dark).toContain('Use #123456')
  expect(dark).not.toMatch(/(?:fill|stroke)="(?:#000|white|red|blue)"/)
  expect(decodeURIComponent((await flowchartImage(source))!.src)).toContain('fill="#000"')
})

it('keeps HTML in AI card text and Mermaid labels inert', async () => {
  const label = '<img src=x onerror=window.executed=1>'
  const flowchart = 'flowchart TD\n  A["' + label + '"] --> B["Done"]'
  const { blueprints: [blueprint] } = proposalsFor(1).parse({
    blueprints: [{ ...pos, description: label, flowchart }],
  })
  const card = renderToStaticMarkup(<BlueprintCard blueprint={blueprint} number={1}/>)
  expect(card).toContain('&lt;img src=x onerror=window.executed=1&gt;')
  expect(card).not.toContain('<img')

  const image = await flowchartImage(blueprint.flowchart)
  expect(image?.src).toMatch(/^data:image\/svg\+xml;charset=utf-8,/)
  const svg = decodeURIComponent(image!.src)
  expect(svg).toContain('&lt;img')
  expect(svg).not.toMatch(/<(?:script|img|image|foreignObject|a)\b|<[^>]+\son\w+\s*=/i)
})

it('falls back for unsupported diagrams, embedded directives and more than 12 nodes', async () => {
  const nodes = Array.from({ length: 13 }, (_, i) => 'N' + i).join(' --> ')
  for (const check of [parseFlowchart, flowchartImage]) {
    await expect(check('sequenceDiagram\n A->>B: Hello')).rejects.toThrow(/flowchart TD/)
    await expect(check('flowchart TD\n%%{init: {}}%%\n A --> B')).rejects.toThrow(/directives/)
    await expect(check('flowchart TD\n' + nodes)).rejects.toThrow(/Node limit exceeded/)
  }
})

it('keeps optional project contracts visible and rejects ambiguous names or malformed rules', () => {
  const entry = { kind: 'interface', name: 'POST /sales', rule: 'Reject a repeated sale id.' }
  const architecture = { contracts: [entry], openQuestions: ['Refund policy?'], delegated: ['Internal filenames'] }
  const parse = (contracts: unknown[]) => proposalsFor(1).safeParse({
    blueprints: [{ ...pos, architecture: { ...architecture, contracts } }],
  })
  const result = parse([entry])
  expect(result.success).toBe(true)
  const html = renderToStaticMarkup(<BlueprintDetails blueprint={result.data!.blueprints[0]}/>)
  for (const value of [entry.name, entry.rule, 'Refund policy?', 'Internal filenames']) expect(html).toContain(value)
  for (const items of [[entry, { ...entry, rule: 'Accept duplicates.' }], [{ ...entry, name: ' ' }],
    [{ ...entry, kind: 'admin' }], [{ ...entry, rule: null }]]) expect(parse(items).success).toBe(false)
  expect(renderToStaticMarkup(<BlueprintDetails blueprint={pos}/>)).not.toContain('Technical contracts')
})
