import { z } from '../zod'

export const defaultUrl = 'http://localhost:20128/v1'
export const endpoint = z.string().trim().transform(s => s.replace(/\/+$/, '')).refine(s =>
  /^https?:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?(\/[^?#\\\s]*)?$/i.test(s) && URL.canParse(s))
export type Connection = { url: string, key: string }
export type Message = { role: 'system' | 'user' | 'assistant', content: string }
export type ChatConnection = Connection & { model: string }

export class RouterError extends Error {}

// A message can contain plain text or a JSON string embedded in another request.
export function containsKey(text: string, key: string) {
  if (!key) return false
  if (text.includes(key)) return true
  const escaped = JSON.stringify(key).slice(1, -1)
  return escaped !== key && text.includes(escaped)
}

export function deadline(signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(120_000)
  return signal ? AbortSignal.any([signal, timeout]) : timeout
}

function backoff(ms: number, signal: AbortSignal) {
  signal.throwIfAborted()
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel)
      resolve()
    }, ms)
    function cancel() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
  })
}

async function httpError(response: Response) {
  const { status } = response
  if (status === 401) return new RouterError('The 9router API key is missing or incorrect (401). Check your key.')
  if (status === 404 && /no active credentials/i.test(await response.text())) {
    return new RouterError('The provider for this model is not connected (404). Connect it in 9router or choose another model.')
  }
  if (status === 429) return new RouterError('9router rate limit reached (429). Wait a moment and try again.')
  return new RouterError('9router returned HTTP ' + status + '. Check the base URL and model configuration.')
}

async function request({ url, key }: Connection, signal: AbortSignal, body?: string, retry = true): Promise<unknown> {
  const base = endpoint.safeParse(url)
  if (!base.success) throw new RouterError('Use a local 9router URL on localhost or 127.0.0.1.')
  if (!key.trim()) throw new RouterError('Enter your 9router API key.')
  if (base.data.includes(key)) throw new RouterError('Enter the API key only in the API key field.')

  const path = body ? '/chat/completions' : '/models'
  const init: RequestInit = {
    method: body ? 'POST' : 'GET',
    headers: body
      ? { 'x-api-key': key, Accept: 'application/json', 'Content-Type': 'application/json' }
      : { 'x-api-key': key },
    body, signal, credentials: 'omit', redirect: 'error', cache: 'no-store',
  }
  try {
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted()
      const response = await fetch(base.data + path, init)
      if (response.ok) return await response.json()
      const retryable = response.status === 429 || (response.status >= 500 && response.status < 600)
      if (!retry || !retryable || attempt >= 2) throw await httpError(response)
      await response.body?.cancel()
      await backoff(500 * 2 ** attempt, signal)
    }
  } catch (error) {
    if (signal.aborted) {
      if (signal.reason?.name === 'TimeoutError') throw new RouterError('9router timed out. Try again or choose another model.')
      throw signal.reason
    }
    if (error instanceof RouterError) throw error
    if (error instanceof SyntaxError) throw new RouterError('9router returned invalid JSON. Check the base URL.')
    throw new RouterError('Could not reach 9router. Check that it is running and the base URL is correct.')
  }
}

const line = z.string().trim().min(1).max(200)

export async function models(connection: Connection, signal?: AbortSignal) {
  const result = z.object({ data: z.array(z.object({ id: line })).min(1) })
    .safeParse(await request(connection, deadline(signal)))
  if (!result.success) throw new RouterError('No usable models found. Configure a model in 9router.')
  const ids = result.data.data.map(m => m.id)
  if (ids.some(id => id.includes(connection.key))) throw new RouterError('9router returned an invalid model ID.')
  return [...new Set(ids)]
}

const completion = z.object({ choices: z.array(z.object({
  finish_reason: z.string().nullish(),
  message: z.object({ content: z.string().max(250000).nullable() }).optional(),
})).min(1) })

export async function complete(connection: ChatConnection, messages: readonly Message[], signal: AbortSignal, retry = true) {
  const model = line.safeParse(connection.model)
  if (!model.success) throw new RouterError('Choose a model or enter a model ID.')
  if (containsKey(model.data, connection.key) || messages.some(m => containsKey(m.content, connection.key))) {
    throw new RouterError('Enter the API key only in the API key field.')
  }
  const body = JSON.stringify({
    model: model.data,
    messages: messages.map(({ role, content }) => ({ role, content })),
    stream: false,
  })
  const result = completion.safeParse(await request(connection, signal, body, retry))
  const choice = result.data?.choices[0]
  if (choice?.finish_reason === 'length') {
    throw new RouterError('The response was cut off. Shorten your request or choose another model.')
  }
  // Some compatible routers omit the reason. Never save a known non-text or interrupted finish.
  if (choice?.finish_reason != null && choice.finish_reason !== 'stop') {
    throw new RouterError('The response was incomplete. Retry or choose another model.')
  }
  const content = choice?.message?.content
  if (!content?.trim() || containsKey(content, connection.key)) {
    throw new RouterError('The model returned an invalid response. Retry or choose another model.')
  }
  return content
}
