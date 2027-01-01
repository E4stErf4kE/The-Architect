import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { z } from '../zod'
import { update, useProject } from '../../store'
import { generateChecks, generatePrompts } from '../../features/prompts/generate'
import { review } from '../../features/discuss/review'
import { blueprintMessages } from '../../features/blueprint/prompt'
import { chat, chatJSON, proposalsFor } from './index'
import { errors, signOut } from './chatgpt'
import { LOCAL_SCOPE } from './scope'

const chatgpt = { id: crypto.randomUUID(), label: 'Workspace', slug: 'model-a', display_name: 'Model A' }
const mock = vi.fn<typeof fetch>()
const messages = [{ role: 'user', content: 'Question', ignored: 'private' }] as const
const blueprint = {
  name: 'Notes', description: 'Write notes', angle: 'Local', flowchart: '',
  techStack: [{ name: 'React', reason: 'UI' }], mvpFeatures: ['Save'], optionalFeatures: [],
  difficulty: 1, estimate: 'One day', skillsShown: ['Forms'], dataModel: [{ entity: 'Note', fields: ['text'] }],
}

beforeEach(() => {
  vi.stubGlobal('fetch', mock)
  update({ chatgpt, idea: 'Notes' })
})
afterEach(() => {
  update(useProject.getInitialState(), true)
  mock.mockReset()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('routes blueprints, discussion, planning and writing through the same selected ChatGPT account', async () => {
  const critique = { reply: 'How many notes?', verdict: 'agree', impact: 'Scope', proposal: null }
  for (const value of [{ blueprints: [blueprint] }, critique, { ...critique, reply: 'Great' },
    { steps: [{ title: 'Setup', goal: 'Start' }] }]) {
    mock.mockResolvedValueOnce(Response.json({ text: JSON.stringify(value) }))
  }
  mock.mockResolvedValueOnce(Response.json({ text: 'Build notes.\n===CHECKS===\nStart\nRead\nClick' }))
  const { blueprints } = await chatJSON(blueprintMessages('Notes', '', [], 1), proposalsFor(1))
  const selected = blueprints[0]
  const first = await review(selected, [], 'Notes')
  const next = await review(selected, [...first.messages, { role: 'user', content: 'Ten' }], 'Notes')
  update({ selected, messages: next.messages })
  await generatePrompts()
  expect(useProject.getState().prompts[0].result?.prompt).toBe('Build notes.')
  expect(mock).toHaveBeenCalledTimes(5)
  for (const [url, init] of mock.mock.calls) {
    expect(url).toBe('/api/chatgpt/chat')
    expect(init).toMatchObject({ method: 'POST', redirect: 'error', credentials: 'omit',
      headers: { 'X-Architect': '1', 'X-Architect-Account': chatgpt.id } })
    const body = JSON.parse(String(init?.body))
    expect(body.model).toBe(chatgpt.slug)
    expect(body.messages[0].content.endsWith(LOCAL_SCOPE)).toBe(true)
  }
  expect(JSON.parse(String(mock.mock.calls[2][1]?.body)).messages.slice(1)).toEqual([
    { role: 'assistant', content: critique.reply },
    { role: 'user', content: JSON.stringify({ idea: 'Notes', blueprint: selected, feedback: 'Ten' }) },
  ])
})

it.each(['usage_limit', 'signed_out', 'model_unavailable', 'incomplete', 'timeout'] as const)(
  'does not repair, fall back, or repeat an error for %s', async error => {
    mock.mockResolvedValueOnce(Response.json({ error, message: 'sensitive' }, { status: 429 }))
    await expect(chatJSON(messages, z.string())).rejects.toThrow(errors[error])
    expect(mock).toHaveBeenCalledOnce()
    expect(useProject.getState().chatgpt).toEqual(chatgpt)
  },
)

it('regenerates checks for one saved CLI step with only the selected architecture and current prompt', async () => {
  const selected = { ...blueprint, angle: 'CLI', techStack: [{ name: 'Node', reason: 'Portable CLI' }] }
  const step = { title: 'CLI', goal: 'Run from any directory' }
  const result = { prompt: 'Expose the notes command.', checks: [] }
  update({ selected, prompts: [{ ...step, result }, { title: 'Unrelated', goal: 'Skip' }] })
  mock.mockResolvedValueOnce(Response.json({ text: 'Install locally. Expect success.\nRun notes --help. Expect usage.\nRun notes list from another directory. Expect the same notes.' }))
  await generateChecks(0)
  expect(mock).toHaveBeenCalledOnce()
  const [url, init] = mock.mock.calls[0]
  expect(url).toBe('/api/chatgpt/chat')
  expect(init?.headers).toMatchObject({ 'X-Architect-Account': chatgpt.id })
  const [system, user] = JSON.parse(String(init?.body)).messages
  expect(system.content.endsWith(LOCAL_SCOPE)).toBe(true)
  const { description, angle, techStack, mvpFeatures, dataModel } = selected
  expect(JSON.parse(user.content)).toEqual({
    blueprint: { description, angle, techStack, mvpFeatures, dataModel }, step, prompt: result.prompt,
  })
  expect(useProject.getState().prompts[0].result?.checks).toHaveLength(3)
})

it('keeps JSON correction for a completed answer while omitting untrusted runtime fields', async () => {
  mock.mockResolvedValueOnce(Response.json({ text: 'invalid' })).mockResolvedValueOnce(Response.json({ text: '"answer"' }))
  expect(await chatJSON(messages, z.string())).toBe('answer')
  expect(JSON.parse(String(mock.mock.calls[0][1]?.body))).toEqual({
    model: 'model-a', messages: [{ role: 'user', content: 'Question' }],
  })
  expect(JSON.parse(String(mock.mock.calls[1][1]?.body)).messages[1]).toEqual({ role: 'assistant', content: 'invalid' })
})

it('cancels the local request and clears the timer when prompt generation is cancelled', async () => {
  vi.useFakeTimers()
  mock.mockImplementationOnce((_, init) => new Promise((_, reject) => {
    init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
  }))
  update({ selected: blueprint })
  const generation = generatePrompts()
  useProject.getState().generation?.controller.abort()
  await generation
  expect(mock.mock.calls[0][1]?.signal?.aborted).toBe(true)
  expect(useProject.getState()).toMatchObject({ error: '', busy: '', prompts: [] })
  expect(vi.getTimerCount()).toBe(0)
})

it('surfaces the fixed local sign-out warning without server diagnostics', async () => {
  mock.mockResolvedValueOnce(Response.json({ error: 'sign_out_unsaved', detail: 'private' }, { status: 500 }))
  await expect(signOut(chatgpt.id)).rejects.toThrow(errors.sign_out_unsaved)
  expect(errors.sign_out_unsaved).toContain('Credentials may remain on disk')
  expect(mock).toHaveBeenCalledOnce()
})

it('uses a 180 second deadline without exposing the underlying network error', async () => {
  vi.useFakeTimers()
  mock.mockImplementationOnce((_, init) => new Promise((_, reject) => {
    init?.signal?.addEventListener('abort', () => reject(Error('sensitive')))
  }))
  const result = expect(chat(messages)).rejects.toThrow(errors.timeout)
  await vi.advanceTimersByTimeAsync(180_000)
  await result
  expect(mock).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})
