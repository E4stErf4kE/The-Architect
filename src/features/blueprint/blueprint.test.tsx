import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { chatJSON, defaultUrl, proposalsFor, type Blueprint } from '../../lib/llm'
import { LOCAL_SCOPE } from '../../lib/llm/scope'
import { BlueprintCard, BlueprintDetails } from './BlueprintCard'
import { blueprintMessages } from './prompt'
import { flowchartImage } from './renderFlowchart'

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

afterEach(() => vi.unstubAllGlobals())

it('requests three to five blueprints by default and discards extras', () => {
  expect(blueprintMessages('Aplikasi POS', '', [])[0].content).toContain('3 to 5 blueprints')
  const proposals = proposalsFor('Auto')
  for (const n of [0, 1, 2, 3, 4, 5, 6]) {
    const result = proposals.safeParse({ blueprints: Array(n).fill(pos) })
    expect(result.success).toBe(n >= 3)
    if (result.success) expect(result.data.blueprints).toHaveLength(Math.min(n, 5))
  }
})

it.each([1, 2, 3, 4, 5] as const)('requests and validates exactly %i blueprints', count => {
  const [system] = blueprintMessages('Aplikasi POS', '', [], count)
  expect(system.content).toContain('exactly ' + count + ' blueprint')
  expect(system.content).not.toContain('3 to 5')
  expect(system.content.endsWith(LOCAL_SCOPE)).toBe(true)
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
  const [valid, invalid] = await Promise.all(result.blueprints.map(card => flowchartImage(card.flowchart)))
  expect(valid?.src).toMatch(/^data:image\/svg\+xml/)
  expect(invalid).toBeNull()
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
  expect(await flowchartImage(source, 'light')).toEqual(light)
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
  expect(await flowchartImage('sequenceDiagram\n A->>B: Hello')).toBeNull()
  expect(await flowchartImage('flowchart TD\n%%{init: {}}%%\n A --> B')).toBeNull()
  expect(await flowchartImage('flowchart TD\n' + nodes)).toBeNull()
})
