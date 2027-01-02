import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { hasDeploymentCommand, LOCAL_SCOPE, PROJECT_RULES } from '../../lib/llm/scope'
import { update, useProject } from '../../store'
import { decide, type Review } from '../discuss/review'
import { isSavedProject, openProject, projectData } from '../history/projects'
import { agentsMarkdown, canExport, download, promptsMarkdown } from './downloads'
import { parseAnswer, planFor } from './format'
import { generateChecks, generatePrompts, toggleCheck } from './generate'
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
const plan = planFor(blueprint)
function scheduled<T extends { title: string }>(items: T[]) {
  return items.map((step, i) => ({
    ...step, work: { deliverable: step.title, dependsOn: i ? [i] : [], covers: [1], uses: [] },
  }))
}
const routed = (step: number, text: string) => JSON.stringify({ step, uses: [] }) + '\n' + text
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

it('validates ordered step structure without filtering the subject or fixing a step count', () => {
  const many = Array.from({ length: 42 }, (_, i) => ({ title: 'Task ' + i, goal: 'Run locally' }))
  many.push({ title: 'Hosting', goal: 'Deploy on Vercel' })
  expect(plan.parse({ steps: scheduled(many) }).steps).toEqual(scheduled(many))
  for (const invalid of [[], [{ title: 'Setup' }], [{ ...steps[0], goal: ' ' }], [{ ...steps[0], title: 'Two\nlines' }]]) {
    expect(plan.safeParse({ steps: scheduled(invalid) }).success).toBe(false)
  }
})

it('rejects excessive automatic writing before sending any step for either malformed plan', async () => {
  const content = JSON.stringify({ steps: scheduled(Array(51).fill(steps[0])) })
  const fetch = vi.fn(async () => completion(content))
  vi.stubGlobal('fetch', fetch)
  await generatePrompts()
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(state().prompts).toEqual([])
  expect(state().error).toMatch(/invalid response/)
  expect(state().busy).toBe('')
})

it('shares conditional portability rules with the coding agent without flagging them as deployment commands', () => {
  expect(LOCAL_SCOPE).toContain(PROJECT_RULES)
  const instructions = agentsMarkdown(blueprint)
  expect(instructions).toContain(PROJECT_RULES)
  expect(PROJECT_RULES).toContain('only when explicitly requested or justified by project requirements')
  expect(PROJECT_RULES).toContain('When using environment variables, provide a safe .env.example')
  expect(PROJECT_RULES).toContain('Where applicable, include database initialization and migrations')
  expect(PROJECT_RULES).toContain('Do not set up or run deployment')
  expect(PROJECT_RULES).toContain('Never claim deployment or production readiness without implementing and verifying')
  expect(hasDeploymentCommand(instructions)).toBe(false)
  expect(instructions).not.toContain('Bind development servers to localhost.')
  expect(instructions).toContain('configurable service URLs')
})

it('also warns about commands found only in manual checks, preserving the instructions', () => {
  const result = parseAnswer('Review the local build.\n===CHECKS===\nRun tests\nRun vercel deploy\nRead output')
  const step = { ...steps[0], result }
  const html = renderToStaticMarkup(<PromptCard step={step} index={0}/>)
  expect(html).toContain('deployment command')
  expect(html).toContain('Run vercel deploy')
  expect(promptsMarkdown([step], blueprint)).toContain('Run vercel deploy')
})

it('finishes a local MySQL POS plan with one call per prompt and no scope warnings', async () => {
  const pos = {
    ...blueprint, name: 'Shop POS', description: 'Record sales', mvpFeatures: ['Checkout'],
    techStack: [{ name: 'MySQL', reason: 'Hosted locally' }], dataModel: [{ entity: 'Sale', fields: ['id', 'total'] }],
  }
  const tasks = [steps[0], { title: 'Sales', goal: 'Save sales with MySQL hosted on localhost' }, steps[2]]
  const prompts = [
    'Create AGENTS.md and explain that npm run dev starts a server.',
    'Use MySQL on localhost. Run migrations and seed data with Docker Compose.',
    'Document the production build and state clearly: do not deploy to a VPS.',
  ]
  update({ idea: 'POS app with local MySQL', selected: pos })
  const fetch = vi.fn().mockResolvedValueOnce(completion(JSON.stringify({ steps: scheduled(tasks) })))
  for (const [i, prompt] of prompts.entries()) fetch.mockResolvedValueOnce(completion(routed(i + 1, answer(prompt))))
  vi.stubGlobal('fetch', fetch)
  await generatePrompts()
  expect(fetch).toHaveBeenCalledTimes(1 + tasks.length)
  expect(state().prompts.map(step => step.result?.prompt)).toEqual(prompts)
  for (const [index, step] of state().prompts.entries()) {
    const html = renderToStaticMarkup(<PromptCard step={step} index={index}/>)
    expect(html).toContain('<pre>' + prompts[index] + '</pre>')
    expect(html).not.toMatch(/scope-warning|role="alert"/)
  }
})

it('shows a deployment command with a warning and keeps the prompt available without retrying', async () => {
  update({ prompts: [steps[0]] })
  const prompt = 'Run `vercel deploy`.'
  const fetch = vi.fn().mockResolvedValueOnce(completion(answer(prompt)))
  vi.stubGlobal('fetch', fetch)
  await generatePrompts()
  await generatePrompts()
  expect(fetch).toHaveBeenCalledOnce()
  expect(state().prompts[0].result?.prompt).toBe(prompt)
  const html = renderToStaticMarkup(<PromptCard step={state().prompts[0]} index={0}/>)
  expect(html).toContain('Copy')
  expect(html).toContain('<pre>' + prompt + '</pre><small class="scope-warning"')
  expect(html).toContain('deployment command')
  expect(html).not.toContain('role="alert"')
  expect(promptsMarkdown(state().prompts, blueprint)).toContain(prompt)
})

it.each(['vercel deploy', 'netlify deploy --prod', 'fly deploy', 'docker push registry.example/app',
  'certbot', 'sudo certbot renew', 'ssh root@server', 'ssh -p 2222 admin@example.org', 'ssh 192.0.2.1',
  'ssh -i key user@remote', 'ssh remote-host', 'ssh 2001:db8::1',
])('warns about %s', text => {
  expect(hasDeploymentCommand(text)).toBe(true)
})

it.each(['docker compose up', 'Vercel deployment', 'npm run deploy', 'mysql -h localhost', 'SSH keys',
  'ssh localhost', 'ssh -p 2222 user@localhost', 'ssh user@127.0.0.1', 'ssh root@[::1]', 'ssh ::1',
  'Certbot is optional', 'Install certbot', 'ssh -v localhost', 'ssh to a remote host',
  'ssh -V', 'ssh -T root@localhost', 'ssh user@pos.localhost', 'ssh -i ./key user@127.0.0.1',
])('does not warn about %s', text => {
  expect(hasDeploymentCommand(text)).toBe(false)
})

it('opens Prompts immediately, plans once, then writes in order with scoped context only', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(completion(JSON.stringify({ steps: scheduled(steps) })))
  for (const [j, step] of steps.entries()) fetch.mockResolvedValueOnce(completion(routed(j + 1, answer(step.goal + '. Commit and stop.'))))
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
    if (i !== 1) expect(context.blueprint).toEqual(blueprint)
    if (!i) {
      expect(system.content).toMatch(/^Plan the ordered build steps.*AGENTS.md.*README/)
      expect(system.content).toContain('verify the documented setup from scratch')
      expect(system.content).toContain('known production limitations')
    } else {
      expect(system.content).toMatch(/^You write prompts.*English.*===CHECKS===.*same language/)
      expect(system.content).toContain('The approved blueprint takes precedence over the plan')
      expect(system.content).toContain('plan.steps identified by stepNumber')
      expect(system.content).toContain('exact names in provides')
      expect(system.content).toContain('same language as the approved project description')
      expect(system.content).toContain('A single step has both duties')
      expect(system.content).toContain('observable expected result')
      expect(context.idea).toBe('Catatan')
      expect(system.content).toContain('Keep optional features out of the MVP')
      expect(system.content).toContain('final step')
      expect(system.content).toContain('AGENTS.md')
      expect(context.stepNumber).toBe(i)
      expect(context).not.toHaveProperty('step')
      expect(context.plan.steps).toEqual(scheduled(steps).map((step, index) => index === i - 1
        ? step : { title: step.title, deliverable: step.work.deliverable }))
      if (i === 1) {
        expect(context.agents).toBe(agentsMarkdown(blueprint))
        expect(context).not.toHaveProperty('blueprint')
      } else expect(context).not.toHaveProperty('agents')
    }
  }
  expect(state().prompts.map(step => step.result?.prompt)).toEqual(steps.map(step => step.goal + '. Commit and stop.'))
})

it('reuses planned interfaces across restore, resume, regeneration and checks without passing earlier answers', async () => {
  const provides = 'src/notes.ts exports saveNote(text) returning Note'
  const longGoal = 'Create the notes module. ' + 'details '.repeat(90) + 'End of goal.'
  const tasks = [{ ...steps[0], goal: longGoal, provides }, steps[1]]
  const fetch = vi.fn()
    .mockResolvedValueOnce(completion(JSON.stringify({ steps: scheduled(tasks) })))
    .mockResolvedValueOnce(completion(routed(1, answer('Private writer output'))))
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(completion(routed(2, answer('Second writer output'))))
    .mockResolvedValueOnce(completion(routed(1, 'New setup without checks')))
    .mockResolvedValueOnce(completion(checks))
  vi.stubGlobal('fetch', fetch)
  await generatePrompts()
  const saved = structuredClone({ ...projectData(state()), id: 'notes', step: 3 as const, updatedAt: 1 })
  expect(isSavedProject(saved)).toBe(true)
  expect(isSavedProject({ ...saved, prompts: [{ ...tasks[0], provides: {} }] })).toBe(false)
  update(openProject(saved))
  await generatePrompts()
  toggleCheck(1, 0)
  await generatePrompts(0)
  await generateChecks(0)
  expect(fetch).toHaveBeenCalledTimes(6)
  const inputs = fetch.mock.calls.map(([, request]) => {
    const [system, user] = JSON.parse(request.body).messages
    expect(system.content).not.toContain(provides)
    expect(user.content).not.toMatch(/writer output|Jalankan|router-test-key/)
    return JSON.parse(user.content)
  })
  expect(inputs.slice(1, 5).map(input => input.stepNumber)).toEqual([1, 2, 2, 1])
  expect(inputs[1].plan.steps[0]).toEqual(scheduled(tasks)[0])
  expect(inputs[2].plan.steps[0]).not.toHaveProperty('goal')
  expect(inputs[2].plan.steps[0].provides).toBe(provides)
  expect(inputs[3]).toEqual(inputs[2])
  expect(inputs[4]).toEqual(inputs[1])
  expect(inputs[5].step).toEqual(scheduled(tasks)[0])
  expect(inputs[5]).not.toHaveProperty('plan')
  expect(state().prompts[1].result?.checks[0].done).toBe(true)
})

it('drops malformed optional interface hints locally without correcting or losing the plan', async () => {
  const tasks = steps.map((step, i) => ({ ...step, provides: [{}, 'a\nb', 'a'.repeat(181)][i] }))
  const fetch = vi.fn().mockResolvedValueOnce(completion(JSON.stringify({ steps: scheduled(tasks) })))
  for (const [i, step] of steps.entries()) fetch.mockResolvedValueOnce(completion(routed(i + 1, answer(step.goal))))
  vi.stubGlobal('fetch', fetch)
  await generatePrompts()
  expect(fetch).toHaveBeenCalledTimes(4)
  expect(state().prompts.every(step => !step.provides && step.result)).toBe(true)
})

it('carries an applied offline design through finalization, restore, regenerated checks and export', async () => {
  const approved = {
    ...blueprint, angle: 'Offline desktop app', flowchart: 'flowchart TD\n A["Edit"] --> B["Save"]',
    techStack: [{ name: 'SQLite', reason: 'Use a configurable file per workspace' }],
    mvpFeatures: ['Save without a network'], optionalFeatures: ['Export PDF'],
  }
  const change: Review = {
    role: 'assistant', base: blueprint, proposal: approved, impact: 'Local storage',
    verdict: 'agree', reply: 'Review text that must stay out of the plan',
  }
  update({ idea: 'Web notes', messages: [change], prompts: steps })
  await decide(change, 'applied')
  expect(state().prompts).toEqual([])

  const planSteps = [steps[0], { title: 'Storage', goal: 'Persist notes offline' }, steps[2]]
  const prompt = 'Use SQLite. Save a note offline and reopen the workspace.'
  const localChecks = ['Disable networking and save a note. Expect success.',
    'Reopen the workspace. Expect the saved note.', 'Switch to an empty workspace. Expect no notes.']
  const fetch = vi.fn()
    .mockResolvedValueOnce(completion(JSON.stringify({ steps: scheduled(planSteps) })))
    .mockResolvedValueOnce(completion(routed(1, answer('Set up the desktop app.'))))
    .mockResolvedValueOnce(completion(routed(2, prompt)))
    .mockResolvedValueOnce(completion(routed(3, answer('Explain packaging and offline limitations.'))))
    .mockResolvedValueOnce(completion(localChecks.join('\n')))
  vi.stubGlobal('fetch', fetch)
  await generatePrompts()
  const saved = structuredClone({ ...projectData(state()), id: 'offline', updatedAt: 1, step: 3 as const })
  update(openProject(saved))
  await generatePrompts()
  await generateChecks(1)

  expect(fetch).toHaveBeenCalledTimes(5)
  for (const [i, [, request]] of fetch.mock.calls.entries()) {
    const [system, user] = JSON.parse(request.body).messages
    expect(system.content.endsWith(LOCAL_SCOPE)).toBe(true)
    expect(request.body).not.toContain(change.reply)
    const context = JSON.parse(user.content)
    if (i === 1) expect(context.agents).toBe(agentsMarkdown(approved))
    else if (i < 4) expect(context.blueprint).toEqual(approved)
    if (i === 0) {
      expect(context.idea).toBe('Web notes')
      expect(system.content).toContain('approved blueprint over any conflicting details')
    }
    if (i === 4) {
      expect(context.blueprint.techStack).toEqual(approved.techStack)
      expect(context.blueprint.mvpFeatures).toEqual(approved.mvpFeatures)
      expect(context.step).toEqual(scheduled(planSteps)[1])
    }
  }
  const exported = promptsMarkdown(state().prompts, state().selected!)
  const instructions = agentsMarkdown(state().selected!)
  for (const text of [instructions, exported]) {
    expect(text).toContain('Offline desktop app')
    expect(text).toContain('SQLite — Use a configurable file per workspace')
    expect(text).toContain('Note (text)')
    expect(text).toContain('Save without a network')
    expect(text).toContain('Deferred features outside the MVP\n- Export PDF')
    expect(text).not.toMatch(/Web notes|Review text|React|router-test-key/)
  }
  expect(instructions).not.toContain(approved.flowchart)
  expect(exported).toContain(approved.flowchart)
  expect(exported).toContain('Persist notes offline')
  expect(exported).toContain(prompt)
  for (const check of localChecks) expect(exported).toContain('- [ ] ' + check)
  expect(exported).not.toContain(change.reply)
})

it('saves a prompt without a separator, finishes the plan and only requests checks on demand', async () => {
  update({ prompts: steps })
  const prompt = 'Set up MySQL on localhost. Commit and stop.'
  const fetch = vi.fn()
    .mockResolvedValueOnce(completion(answer('Setup')))
    .mockResolvedValueOnce(completion(prompt))
    .mockResolvedValueOnce(completion(answer('README')))
    .mockResolvedValueOnce(completion(checks))
  vi.stubGlobal('fetch', fetch)
  await generatePrompts()
  await generatePrompts()
  expect(fetch).toHaveBeenCalledTimes(3)
  toggleCheck(0, 1)
  const [first, middle, last] = state().prompts
  expect(middle.result).toEqual({ prompt, checks: [] })
  const html = renderToStaticMarkup(<PromptCard step={middle} index={1}/>)
  expect(html).toContain('<pre>' + prompt + '</pre>')
  expect(html).toContain('Generate checks')
  expect(html).not.toMatch(/role="alert"|How to check/)
  expect(promptsMarkdown([middle], blueprint)).toContain(prompt)
  expect(promptsMarkdown([middle], blueprint)).not.toContain('How to check')

  await generateChecks(1)
  await generateChecks(1)
  expect(fetch).toHaveBeenCalledTimes(4)
  const [system, user] = JSON.parse(fetch.mock.calls[3][1].body).messages
  expect(system.content).toMatch(/^Return only 3 to 7 manual checks/)
  expect(system.content.endsWith(LOCAL_SCOPE)).toBe(true)
  expect(system.content).toContain('observable expected result')
  expect(JSON.parse(user.content)).toEqual({
    idea: 'Catatan', blueprint, step: steps[1], prompt,
  })
  expect(state().prompts[0]).toBe(first)
  expect(state().prompts[2]).toBe(last)
  expect(state().prompts[1].result).toEqual(parseAnswer(answer(prompt)))
  expect(renderToStaticMarkup(<PromptCard step={state().prompts[1]} index={1}/>)).not.toContain('Generate checks')
})

it('keeps the prompt after failed and cancelled checks requests and lets the user try again', async () => {
  const result = parseAnswer('Keep this prompt.')
  update({ prompts: [{ ...steps[0], result }] })
  const fetch = vi.fn()
    .mockResolvedValueOnce(completion('Only one line'))
    .mockImplementationOnce((_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason))
    }))
    .mockResolvedValueOnce(completion(checks))
  vi.stubGlobal('fetch', fetch)
  await generateChecks(0)
  expect(fetch).toHaveBeenCalledOnce()
  expect(state().prompts[0].error).toContain('Generate checks')
  expect(state().prompts[0].result).toBe(result)
  const pending = generateChecks(0)
  await generateChecks(0)
  state().generation!.controller.abort()
  await pending
  expect(state().busy).toBe('')
  expect(state().prompts[0].result).toBe(result)
  await generateChecks(0)
  expect(state().prompts[0].error).toBeUndefined()
  expect(state().prompts[0].result).toEqual(parseAnswer(answer(result.prompt)))
  expect(fetch).toHaveBeenCalledTimes(3)
})

it('blocks a router key in restored architecture fields before requesting checks', async () => {
  const result = parseAnswer('Verify the project configuration.')
  const selected = { ...blueprint, techStack: [{ name: 'Tool', reason: state().key }] }
  update({ selected, prompts: [{ ...steps[0], result }] })
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  await generateChecks(0)
  expect(fetch).not.toHaveBeenCalled()
  expect(state().prompts[0].result).toBe(result)
  expect(state().prompts[0].error).toMatch(/API key field/)
  expect(state().prompts[0].error).not.toContain(state().key)
})

it('keeps an empty response isolated and regenerates only that step, preserving other results and ticks', async () => {
  update({ prompts: steps })
  const fetch = vi.fn()
    .mockResolvedValueOnce(completion(answer('Setup')))
    .mockResolvedValueOnce(completion(answer('')))
    .mockResolvedValueOnce(completion(answer('README')))
    .mockResolvedValueOnce(completion(answer('Editor')))
    .mockResolvedValueOnce(completion(answer('')))
    .mockResolvedValueOnce(completion(answer('New setup')))
  vi.stubGlobal('fetch', fetch)
  await generatePrompts()
  toggleCheck(0, 1)
  const [first, failed, last] = state().prompts
  expect(failed.result).toBeUndefined()
  expect(renderToStaticMarkup(<PromptCard step={failed} index={1}/>)).toMatch(/Regenerate.*empty prompt/)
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
  expect(promptsMarkdown([step], blueprint)).toContain('```text\n' + prompt + '\n```\n\n### How to check')
  expect(promptsMarkdown([step], blueprint)).toContain('- [x] Klik Baru dan lihat editor.')
  expect(agentsMarkdown(blueprint)).toContain('runs locally, stays ready to deploy and must not set up deployment')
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
  download('PROMPTS.md', promptsMarkdown([{ ...steps[0], result }], blueprint))
  expect(state().error).toContain('Cannot export')
  expect(state().error).not.toContain(key)
  expect(canExport(agentsMarkdown(blueprint))).toBe(true)
  const restored = { ...blueprint, angle: key }
  download('AGENTS.md', agentsMarkdown(restored))
  download('PROMPTS.md', promptsMarkdown([{ ...steps[0], result: parseAnswer('Save.') }], restored))
  expect(state().error).toContain('Cannot export')
  expect(state().error).not.toContain(key)
})

it('blocks the active key even after a restored plan field is escaped for Markdown', () => {
  const key = 'synthetic_secret#key'
  update({ key })
  const text = promptsMarkdown([{ ...steps[0], provides: key, result: parseAnswer('Save.') }], blueprint)
  expect(text).not.toContain(key)
  expect(canExport(text)).toBe(false)
  expect(state().error).not.toContain(key)
})

it('preserves local addresses, flags and the scope instruction about future readiness', () => {
  const prompt = 'Keep it ready for the user to deploy later. Never include deployment or hosting.'
  const lines = ['127.0.0.1:8080 should show the editor.', '--help should print usage.', '3. Open Notes and see a list.']
  const result = parseAnswer([prompt, '===CHECKS===', ...lines].join('\n'))
  expect(result.checks.map(check => check.text)).toEqual([lines[0], lines[1], 'Open Notes and see a list.'])
})

it.each(['No checks', 'Inline ===CHECKS===\na\nb\nc', answer('Two') + '\n===CHECKS===',
  'Task\n===CHECKS===\na\nb', answer('Too many') + '\na\nb\nc\nd\ne', 'Empty\n===CHECKS===\n',
])('keeps the prompt when the checklist is missing or malformed %#', content => {
  expect(parseAnswer(content)).toEqual({ prompt: content.split('\n===CHECKS===')[0], checks: [] })
})

it('preserves prompt formatting as inert text inside the exported Markdown fence', () => {
  const prompt = '# Setup\n```sh\nnpm run dev\n```\n<script>test()</script>'
  const result = parseAnswer(answer(prompt))
  expect(result.prompt).toBe(prompt)
  expect(promptsMarkdown([{ ...steps[0], result }], blueprint)).toContain('````text\n' + prompt + '\n````')
})

it('contains hostile project fields and diagram source inside literal blocks and keeps plan hints separate', () => {
  const hostile = {
    ...blueprint, name: 'Name\n## Not a heading', angle: 'X\n```\n<img src=x>',
    flowchart: 'flowchart TD\n````\n<script>alert(1)</script>',
  }
  const task = { ...steps[0], provides: 'notes.save(text)', result: parseAnswer('Edit notes.') }
  const file = promptsMarkdown([task], hostile)
  expect(file).toContain('`````text\n' + hostile.flowchart + '\n`````')
  expect(file).toContain('**Planned interface** — notes.save\\(text\\)')
  for (const text of [agentsMarkdown(hostile), file]) {
    expect(text).toContain('````text\nProject — Name ## Not a heading')
    expect(text).toContain('X ``` <img src=x>')
    expect(text).not.toContain('\n## Not a heading')
  }
  expect(agentsMarkdown(hostile)).not.toContain(task.provides)
  expect(() => promptsMarkdown(steps, hostile)).toThrow('Finish all prompts')
})
