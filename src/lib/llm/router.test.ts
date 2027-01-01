import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { z } from '../zod'
import { useProject } from '../../store'
import { chat, chatJSON, defaultUrl, models } from './index'

const connection = { url: defaultUrl, key: 'fixture', model: 'demo' }
const messages = [{ role: 'user', content: 'Review this idea.' }] as const
const reply = z.object({ reply: z.string().trim() })
const completion = (content: string, finish_reason = 'stop') =>
  Response.json({ choices: [{ message: { content }, finish_reason }] })

beforeEach(() => { useProject.setState(connection) })
afterEach(() => {
  useProject.setState(useProject.getInitialState())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('posts only model, messages and stream, with the key in x-api-key', async () => {
  const fetch = vi.fn().mockResolvedValue(completion('OK'))
  vi.stubGlobal('fetch', fetch)
  const restored = { ...messages[0], key: connection.key, internalId: 'draft' }
  expect(await chat([restored])).toBe('OK')
  expect(fetch).toHaveBeenCalledWith(defaultUrl + '/chat/completions', expect.objectContaining({
    method: 'POST', redirect: 'error', credentials: 'omit',
    headers: { 'x-api-key': connection.key, Accept: 'application/json', 'Content-Type': 'application/json' },
    signal: expect.any(AbortSignal),
  }))
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toStrictEqual({ model: 'demo', messages, stream: false })
})

it.each(['{"reply":" OK "}', '```json\n{"reply":" OK "}\n```', '```\n{"reply":" OK "}\n```'])(
  'validates and returns the parsed Zod result for %s', async content => {
    const fetch = vi.fn().mockResolvedValue(completion(content))
    vi.stubGlobal('fetch', fetch)
    expect(await chatJSON(messages, reply)).toEqual({ reply: 'OK' })
    expect(fetch).toHaveBeenCalledOnce()
  },
)

it.each([
  ['{"reply":', /invalid JSON/i],
  ['{"reply":7}', /reply/],
] as const)('sends feedback about %s once and validates the correction', async (broken, feedback) => {
  const fetch = vi.fn().mockResolvedValueOnce(completion(broken)).mockResolvedValueOnce(completion('{"reply":"OK"}'))
  vi.stubGlobal('fetch', fetch)
  expect(await chatJSON(messages, reply)).toEqual({ reply: 'OK' })
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(JSON.parse(fetch.mock.calls[1][1].body).messages).toEqual([
    ...messages,
    { role: 'assistant', content: broken },
    { role: 'user', content: expect.stringMatching(feedback) },
  ])
})

it('reports truncation without sending a partial answer back for correction', async () => {
  const fetch = vi.fn().mockResolvedValue(completion('{"reply":', 'length'))
  vi.stubGlobal('fetch', fetch)
  await expect(chatJSON(messages, reply)).rejects.toThrow(/response was cut off/)
  expect(fetch).toHaveBeenCalledOnce()
})

it.each([
  [401, 'Unauthorized', /API key is missing or incorrect.*401/],
  [404, '{"error":{"message":"No active credentials for provider"}}', /provider.*not connected.*404/],
  [404, 'Unknown route', /HTTP 404/],
  [400, 'Bad request', /HTTP 400/],
] as const)('does not retry HTTP %i (%s)', async (status, body, error) => {
  const fetch = vi.fn().mockResolvedValue(new Response(body, { status }))
  vi.stubGlobal('fetch', fetch)
  await expect(chatJSON(messages, reply)).rejects.toThrow(error)
  expect(fetch).toHaveBeenCalledOnce()
})

it.each(['content_filter', 'tool_calls', 'error'])('discards partial text on %s without correction', async reason => {
  const fetch = vi.fn().mockResolvedValue(completion('{"reply":"partial"}', reason))
  vi.stubGlobal('fetch', fetch)
  await expect(chatJSON(messages, reply)).rejects.toThrow(/incomplete/)
  expect(fetch).toHaveBeenCalledOnce()
})

it('reports an unreachable router without retrying', async () => {
  const fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
  vi.stubGlobal('fetch', fetch)
  await expect(chat(messages)).rejects.toThrow(/9router.*running/)
  expect(fetch).toHaveBeenCalledOnce()
})

it('backs off on 429 and 5xx before succeeding', async () => {
  vi.useFakeTimers()
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(completion('OK'))
  vi.stubGlobal('fetch', fetch)
  const result = chat(messages)
  await vi.advanceTimersByTimeAsync(499)
  expect(fetch).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(1000)
  expect(fetch).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(1)
  expect(await result).toBe('OK')
})

it('reports rate limiting after two retries', async () => {
  vi.useFakeTimers()
  const fetch = vi.fn(async () => new Response(null, { status: 429 }))
  vi.stubGlobal('fetch', fetch)
  const result = expect(chatJSON(messages, reply)).rejects.toThrow(/rate limit.*429/)
  await vi.runAllTimersAsync()
  await result
  expect(fetch).toHaveBeenCalledTimes(3)
})

it('cancels backoff when the caller aborts', async () => {
  vi.useFakeTimers()
  const controller = new AbortController()
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 503 }))
  vi.stubGlobal('fetch', fetch)
  const result = chat(messages, { signal: controller.signal })
  await vi.advanceTimersByTimeAsync(1)
  controller.abort()
  await expect(result).rejects.toMatchObject({ name: 'AbortError' })
  expect(fetch).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

it('keeps the 120-second timeout with an external signal', async () => {
  const timer = new AbortController()
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timer.signal)
  const fetch = vi.fn((_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason))
  }))
  vi.stubGlobal('fetch', fetch)
  const caller = new AbortController()
  const result = chat(messages, { signal: caller.signal })
  expect(timeout).toHaveBeenCalledWith(120_000)
  timer.abort(new DOMException('Timeout', 'TimeoutError'))
  await expect(result).rejects.toThrow(/timed out/)
  expect(caller.signal.aborted).toBe(false)
  expect(fetch).toHaveBeenCalledOnce()
})

it.each([
  'https://example.org/v1', 'http://localhost.evil/v1', 'http://localhost@evil/v1',
  'http://localhost:80000/v1', 'http://[::1]/v1', 'http://localhost/v1?token=test',
  'http://127.1/v1', 'http://user@localhost/v1', 'http://localhost/v1#fragment',
])('rejects %s before sending credentials', async url => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  await expect(models({ ...connection, url })).rejects.toThrow()
  expect(fetch).not.toHaveBeenCalled()
})

it('loads unique model IDs from the local router without following redirects', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ data: [{ id: 'a' }, { id: 'a' }] }))
  vi.stubGlobal('fetch', fetch)
  expect(await models(connection)).toEqual(['a'])
  expect(fetch).toHaveBeenCalledWith(defaultUrl + '/models', expect.objectContaining({
    method: 'GET', redirect: 'error', headers: { 'x-api-key': connection.key },
  }))
})

it('accepts the loopback address and trims trailing slashes', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ data: [{ id: 'a' }] }))
  vi.stubGlobal('fetch', fetch)
  await models({ ...connection, url: 'http://127.0.0.1:20128/v1/' })
  expect(fetch).toHaveBeenCalledWith('http://127.0.0.1:20128/v1/models', expect.anything())
})

it('does not request a URL containing the key', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  await expect(models({ ...connection, url: defaultUrl + '/' + connection.key })).rejects.toThrow()
  expect(fetch).not.toHaveBeenCalled()
})

it('rejects credentials echoed in model IDs or exportable prompts', async () => {
  const content = 'Build with ' + connection.key
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(Response.json({ data: [{ id: connection.key }] }))
    .mockResolvedValueOnce(Response.json({ choices: [{ message: { content } }] })))
  await expect(models(connection)).rejects.toThrow(/invalid model ID/)
  await expect(chat(messages)).rejects.toThrow(/invalid response/)
})

it('blocks keys that need JSON escaping in outgoing messages and decoded replies', async () => {
  const key = 'fixture"with\\escapes'
  const options = { connection: { ...connection, key } }
  const fetch = vi.fn().mockResolvedValue(completion(JSON.stringify({ reply: key })))
  vi.stubGlobal('fetch', fetch)
  await expect(chat([{ role: 'user', content: 'Review ' + key }], options)).rejects.toThrow(/API key field/)
  await expect(chat([{ role: 'user', content: JSON.stringify({ idea: key }) }], options)).rejects.toThrow(/API key field/)
  expect(fetch).not.toHaveBeenCalled()
  await expect(chatJSON(messages, reply, options)).rejects.toThrow(/invalid response/)
  expect(fetch).toHaveBeenCalledOnce()
})

it('rejects keys that only appear after decoding structured output', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(completion('{"reply":"fixt\\u0075re"}')))
  await expect(chatJSON(messages, reply)).rejects.toThrow(/invalid response/)
})

it('does not repeat a credential from an HTTP error, invalid JSON or network failure', async () => {
  const echoed = 'Bad credentials: ' + connection.key
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(new Response(echoed, { status: 404 }))
    .mockResolvedValueOnce(new Response(echoed))
    .mockRejectedValueOnce(new TypeError(echoed)))
  for (const expected of [/HTTP 404/, /invalid JSON/, /Could not reach/]) {
    const result = chat(messages)
    await expect(result).rejects.toThrow(expected)
    await expect(result).rejects.not.toThrow(connection.key)
  }
})

it('rejects malformed model content without echoing it', async () => {
  const fetch = vi.fn(async () => completion('<script>'))
  vi.stubGlobal('fetch', fetch)
  await expect(chatJSON(messages, reply)).rejects.toThrow(/^The model returned an invalid response/)
  expect(fetch).toHaveBeenCalledTimes(2)
})
