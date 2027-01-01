import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Accounts } from './accounts.ts'
import { createApp } from './app.ts'

const local = fetch
const upstream = vi.fn<typeof fetch>()
const access = 'synthetic-access'
const refresh = 'synthetic-refresh'
const id = crypto.randomUUID()
const messages = [
  { role: 'system', content: 'First' }, { role: 'user', content: 'Question' },
  { role: 'assistant', content: 'Answer' }, { role: 'system', content: 'Second' },
  { role: 'user', content: 'Follow-up' },
]
const valid = { model: 'z', messages }
const visible = [{ slug: 'z', display_name: 'Zulu' }, { slug: 'a', display_name: 'Alpha' }]
const catalog = { models: [
  { ...visible[0], visibility: 'list', secret: refresh },
  { slug: 'other', visibility: 'hide' },
  { ...visible[1], visibility: 'list' },
] }
const headers = { 'Content-Type': 'application/json', 'X-Architect': '1', 'X-Architect-Account': id }
let origin: string
let server: ReturnType<typeof createApp>
let directory: string

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'architect-server-'))
  writeFileSync(join(directory, 'credentials.json'), JSON.stringify({
    host: 'urn:uuid:' + crypto.randomUUID(),
    accounts: [{ id, client: 'client', subject: 'subject', welcomed: true, tokens: {
      access, refresh, expires: Date.now() + 3_600_000, scopes: ['resource.invoke', 'chatgpt.tokens.use.direct'],
    } }],
  }))
  server = createApp(new Accounts(directory))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw Error()
  origin = 'http://localhost:' + address.port
  vi.stubGlobal('fetch', upstream)
  upstream.mockResolvedValueOnce(Response.json(catalog))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  upstream.mockReset()
  server.close()
  server.closeAllConnections()
  rmSync(directory, { recursive: true, force: true })
})

function call(path: string, options: RequestInit = {}) {
  return local(origin + '/api/chatgpt/' + path, { headers: { ...headers, origin }, ...options })
}

const send = (body: unknown = valid, signal?: AbortSignal) =>
  call('chat', { method: 'POST', body: JSON.stringify(body), signal })

const delta = (delta: string) => ({ type: 'response.output_text.delta', delta })
const completed = { type: 'response.completed', response: { status: 'completed' } }
const limit = 'subscription_sharing_usage_limit_exceeded'
const failed = (code: string) => ({ type: 'response.failed', response: { error: { code, message: refresh } } })

function stream(...events: unknown[]) {
  const data = events.map(e => 'data: ' + (typeof e === 'string' ? e : JSON.stringify(e)) + '\r\n\r\n').join('')
  const bytes = new TextEncoder().encode(data)
  return new Response(new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += 3) controller.enqueue(bytes.slice(i, i + 3))
      controller.close()
    },
  }), { headers: { 'Content-Type': 'text/event-stream' } })
}

it('returns only safe accounts and ordered list models, with no OAuth credentials', async () => {
  expect(await (await call('accounts')).json()).toEqual({
    accounts: [{ id, label: 'ChatGPT · 1', signedIn: true, enabled: true }],
  })
  expect(await (await call('models')).json()).toEqual({ models: visible })
  expect(upstream).toHaveBeenCalledWith('https://api.openai.com/v1/models', expect.objectContaining({
    method: 'GET', headers: { Authorization: 'Bearer ' + access }, redirect: 'error',
  }))
})

it('sends only supported fields and the entire history, then joins split UTF-8 deltas on completion', async () => {
  upstream.mockResolvedValueOnce(stream(delta('He'), delta('llo ✓'), completed, '[DONE]'))
  expect(await (await send()).json()).toEqual({ text: 'Hello ✓' })
  expect(upstream).toHaveBeenCalledTimes(2)
  const [url, init] = upstream.mock.calls[1]
  expect(String(url)).toBe('https://api.openai.com/v1/responses')
  expect(init).toMatchObject({ method: 'POST', redirect: 'error' })
  expect(new Headers(init?.headers).get('authorization')).toBe('Bearer ' + access)
  expect(JSON.parse(String(init?.body))).toEqual({
    model: 'z', instructions: 'First\n\nSecond', input: messages.filter(m => m.role !== 'system'),
    store: false, stream: true,
  })
})

it('uses the verified final message when the stream also contains deltas', async () => {
  upstream.mockResolvedValueOnce(stream(delta('part'), {
    type: 'response.completed', response: { status: 'completed', output: [
      { type: 'reasoning' },
      { type: 'message', status: 'completed', content: [{ type: 'output_text', text: 'full answer' }] },
    ] },
  }))
  expect(await (await send()).json()).toEqual({ text: 'full answer' })
})

it.each([
  [failed('server_error'), 'failed'], [failed(limit), 'usage_limit'],
  [failed('subscription_sharing_usage_unavailable'), 'usage_unavailable'],
  [failed('model_not_found'), 'model_unavailable'], [{ type: 'response.incomplete' }, 'incomplete'],
  [{ type: 'error', code: 'server_error' }, 'failed'], ['[DONE]', 'incomplete'],
  [{ type: 'response.completed' }, 'incomplete'],
  [{ type: 'response.completed', response: {} }, 'incomplete'],
  [{ type: 'response.completed', response: { status: 'completed', output: [
    { type: 'message', status: 'incomplete', content: [{ type: 'output_text', text: 'partial' }] },
  ] } }, 'incomplete'],
  [{ type: 'response.completed', response: { status: 'completed', output: [
    { type: 'message', content: [{ type: 'output_text', text: 'partial' }, { type: 'output_text' }] },
  ] } }, 'incomplete'],
  ['{malformed', 'incomplete'], [undefined, 'incomplete'],
] as const)('discards all partial output on %j without retries', async (event, error) => {
  upstream.mockResolvedValueOnce(stream(delta('partial'), ...(event ? [event] : [])))
  const result = await send()
  expect(result.ok).toBe(false)
  expect(await result.json()).toEqual({ error })
  expect(upstream).toHaveBeenCalledTimes(2)
})

it.each([[401, 'signed_out'], [429, 'usage_limit'], [403, 'ineligible'], [503, 'failed']] as const)(
  'sanitizes HTTP %i and never retries or changes account', async (status, error) => {
    upstream.mockResolvedValueOnce(Response.json({ detail: access, error: { message: refresh } }, { status }))
    const result = await send()
    expect(result.status).toBe(status)
    expect(await result.json()).toEqual({ error })
    expect(upstream).toHaveBeenCalledTimes(2)
  },
)

it('rejects credentials in output, malformed events, model names and diagnostics', async () => {
  const logs = (['error', 'warn', 'debug', 'info', 'log'] as const).map(key => vi.spyOn(console, key).mockImplementation(() => {}))
  upstream.mockResolvedValueOnce(stream(delta(access), completed))
    .mockResolvedValueOnce(stream(delta(refresh), completed))
    .mockResolvedValueOnce(stream('{' + refresh))
    .mockResolvedValueOnce(Response.json({ models: [{ ...visible[0], visibility: 'list', display_name: access }] }))
  for (const request of [send, send, send, () => call('models')]) {
    const result = await request()
    expect(result.ok).toBe(false)
    expect(await result.text()).not.toMatch(/synthetic-/)
  }
  expect(logs.flatMap(log => log.mock.calls)).toEqual([])
})

it('rejects invalid origins, host, content type, missing headers, session or hidden model', async () => {
  const rejected: HeadersInit[] = [headers, { ...headers, origin: 'https://evil.example' },
    { origin }, { ...headers, origin, 'sec-fetch-site': 'cross-site' }]
  for (const override of rejected) {
    expect((await call('chat', { method: 'POST', headers: override, body: JSON.stringify(valid) })).status).toBe(403)
  }
  expect((await local(origin.replace('localhost', '127.0.0.1') + '/api/chatgpt/accounts',
    { headers: { ...headers, origin } })).status).toBe(403)
  expect((await call('chat', { method: 'POST', headers: { ...headers, origin, 'Content-Type': 'text/plain' } })).status).toBe(415)
  expect((await call('models', { headers: { ...headers, origin, 'X-Architect-Account': 'unknown' } })).status).toBe(401)
  expect((await call('chat', { method: 'POST', body: '{' })).status).toBe(400)
  for (const body of [{}, { ...valid, temperature: 1 }, { ...valid, messages: [] },
    { ...valid, messages: [{ role: 'tool', content: 'x' }] },
    { ...valid, messages: [{ role: 'user', content: 'x', token: 'x' }] }]) {
    expect((await send(body)).status).toBe(400)
  }
  expect(upstream).not.toHaveBeenCalled()
  expect(await (await send({ ...valid, model: 'other' })).json()).toEqual({ error: 'model_unavailable' })
  expect(upstream).toHaveBeenCalledOnce()
})

it.each(['cancel', 'timeout'])('aborts the upstream stream and reader on %s', async cause => {
  let opened!: (signal: AbortSignal) => void
  const started = new Promise<AbortSignal>(resolve => { opened = resolve })
  const cancelled = vi.fn()
  const controller = new AbortController()
  upstream.mockImplementationOnce(async (_, init) => {
    opened(init!.signal!)
    return new Response(new ReadableStream({
      start(c) { c.enqueue(new TextEncoder().encode('data: ' + JSON.stringify(delta('partial')) + '\n\n')) },
      cancel: cancelled,
    }), { headers: { 'Content-Type': 'text/event-stream' } })
  })
  if (cause === 'timeout') vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const result = send(valid, controller.signal)
  const signal = await started
  expect(signal.aborted).toBe(false)
  if (cause === 'timeout') {
    await vi.advanceTimersByTimeAsync(179_999)
    expect(signal.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect((await result).status).toBe(504)
    expect(await (await result).json()).toEqual({ error: 'timeout' })
  } else {
    controller.abort()
    await expect(result).rejects.toMatchObject({ name: 'AbortError' })
  }
  await vi.waitFor(() => expect(cancelled).toHaveBeenCalledOnce())
  expect(signal.aborted).toBe(true)
})
