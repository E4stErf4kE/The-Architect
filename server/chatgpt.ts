import OpenAI from 'openai'
import { z } from 'zod'
import { resource, type Credentials } from './auth.ts'
import { checkForSecrets } from './accounts.ts'
import { Problem, signedOut } from './errors.ts'

export const timeout = 180_000
const name = z.string().min(1).max(200).refine(s => s.trim() === s)
const model = z.object({ slug: name, display_name: name })
const catalog = z.object({ models: z.array(z.object({ visibility: z.string().optional() }).passthrough()) })
const choices = new WeakMap<Credentials, Set<string>>()

export const chatBody = z.strictObject({
  model: name,
  messages: z.array(z.strictObject({
    role: z.enum(['system', 'assistant', 'user']), content: z.string().min(1).max(1_000_000),
  })).min(1).max(100).refine(items => items.some(m => m.role === 'user' && m.content.trim())),
})

function failure(status?: number, code?: unknown, param?: unknown) {
  if (code === 'subscription_sharing_usage_limit_exceeded' || status === 429) return new Problem('usage_limit', 429)
  if (code === 'subscription_sharing_usage_unavailable') return new Problem('usage_unavailable', 503)
  if (status === 401 || code === 'subscription_sharing_invalid_user' ||
      code === 'invalid_token' || code === 'token_expired') return signedOut()
  if (code === 'model_not_found' || code === 'model_not_available' ||
      param === 'model' || status === 404) return new Problem('model_unavailable', 400)
  if (status === 403 || code === 'subscription_sharing_user_not_eligible') return new Problem('ineligible', 403)
  return new Problem('failed', status ?? 502)
}

export async function models(tokens: Credentials, signal: AbortSignal) {
  choices.delete(tokens)
  const response = await fetch(resource + '/models', {
    method: 'GET', headers: { Authorization: 'Bearer ' + tokens.access }, redirect: 'error', signal,
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw failure(response.status, data?.error?.code)
  const list = catalog.parse(data).models.filter(m => m.visibility === 'list').map(m => model.parse(m))
  for (const item of list) {
    checkForSecrets(item.slug, tokens)
    checkForSecrets(item.display_name, tokens)
  }
  choices.set(tokens, new Set(list.map(item => item.slug)))
  return { models: list }
}

const eventSchema = z.object({
  type: z.string(), delta: z.string().optional(), code: z.string().nullish(), param: z.string().nullish(),
  response: z.object({
    status: z.string().optional(),
    error: z.object({ code: z.string().nullish(), param: z.string().nullish() }).nullish(),
    output: z.array(z.object({
      type: z.string(), status: z.string().optional(),
      content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
    })).optional(),
  }).optional(),
})

export async function chat(tokens: Credentials, { model, messages }: z.infer<typeof chatBody>, signal: AbortSignal) {
  if (!choices.has(tokens)) await models(tokens, signal)
  if (!choices.get(tokens)?.has(model)) throw new Problem('model_unavailable', 400)
  const instructions = messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n')
  const input = messages.filter(m => m.role !== 'system')
  const client = new OpenAI({
    apiKey: tokens.access, baseURL: resource, adminAPIKey: null, project: null, organization: null,
    maxRetries: 0, timeout, logLevel: 'off', fetchOptions: { redirect: 'error' },
  })

  let text = ''
  try {
    const stream = await client.responses.create({
      model, input, ...(instructions && { instructions }), store: false, stream: true,
    }, { signal })
    // Leaving the SDK iterator cancels the reader, including on a terminal event before EOF.
    for await (const raw of stream) {
      signal.throwIfAborted()
      const event = eventSchema.parse(raw)
      const { response } = event
      switch (event.type) {
        case 'response.output_text.delta':
          if (event.delta === undefined) throw new Problem('incomplete')
          text += event.delta
          if (text.length > 250_000) throw new Problem('incomplete')
          break
        case 'response.failed':
        case 'error':
          throw failure(undefined, response?.error?.code ?? event.code, response?.error?.param ?? event.param)
        case 'response.incomplete':
          throw new Problem('incomplete')
        case 'response.completed': {
          if (response?.error) throw failure(undefined, response.error.code, response.error.param)
          if (response?.status !== 'completed') throw new Problem('incomplete')
          const full = response.output?.filter(item => item.type === 'message').map(item => {
            if ((item.status && item.status !== 'completed') || !item.content?.length) throw new Problem('incomplete')
            return item.content.map(part => {
              if (part.type !== 'output_text' || part.text === undefined) throw new Problem('incomplete')
              return part.text
            }).join('')
          }).join('')
          const content = full ?? text
          if (!content.trim() || content.length > 250_000) throw new Problem('incomplete')
          checkForSecrets(content, tokens)
          return { text: content }
        }
      }
    }
  } catch (error) {
    if (error instanceof Problem) throw error
    if (error instanceof OpenAI.APIConnectionTimeoutError) throw new Problem('timeout', 504)
    if (error instanceof OpenAI.APIError) throw failure(error.status, error.code, error.param)
  }
  throw new Problem('incomplete')
}
