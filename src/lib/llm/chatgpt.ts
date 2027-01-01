import { z } from '../zod'
import { RouterError, type Message } from './router'

export const usageUrl = 'https://chatgpt.com/settings/usage'
export const errors = {
  signed_out: 'You’re not signed in to ChatGPT or your session expired.',
  sign_out_unsaved: 'Sign-out could not be saved. Credentials may remain on disk. Disconnect the app in ChatGPT Settings and check local file permissions.',
  permission: 'Enable ChatGPT plan usage in Settings to continue.',
  usage_limit: 'ChatGPT usage limit reached for your plan or this app.',
  usage_unavailable: 'ChatGPT could not check your usage. Try again later.',
  model_unavailable: 'This model is not available. Choose another ChatGPT model in Settings.',
  ineligible: 'ChatGPT plan usage is unavailable for this account, workspace or region.',
  incomplete: 'The ChatGPT response was incomplete. No partial answer was saved.',
  timeout: 'ChatGPT timed out after 180 seconds.',
  failed: 'ChatGPT could not complete this request.',
  invalid_request: 'ChatGPT could not accept this request. Check the model and shorten your input.',
  invalid_response: 'ChatGPT returned an invalid response.',
  authorization_failed: 'ChatGPT could not renew your session. Sign in again.',
}
const account = z.object({ id: z.uuid(), label: z.string(), signedIn: z.boolean(), enabled: z.boolean() })
const model = z.object({ slug: z.string().min(1), display_name: z.string().min(1) })
export type Account = z.infer<typeof account>
export type Model = z.infer<typeof model>
export type Plan = Model & Pick<Account, 'id' | 'label'>

async function request<T>(path: string, schema: z.ZodType<T>, options: {
  body?: object, id?: string, signal?: AbortSignal
} = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 180_000)
  const signal = options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal
  try {
    signal.throwIfAborted()
    const response = await fetch('/api/chatgpt/' + path, {
      method: options.body ? 'POST' : 'GET',
      headers: {
        'X-Architect': '1',
        ...(options.id && { 'X-Architect-Account': options.id }),
        ...(options.body && { 'Content-Type': 'application/json' }),
      },
      body: JSON.stringify(options.body), credentials: 'omit', redirect: 'error', cache: 'no-store', signal,
    })
    const data = await response.json()
    signal.throwIfAborted()
    if (!response.ok) {
      const code = data?.error
      const known = typeof code === 'string' && Object.hasOwn(errors, code)
      throw new RouterError(known ? errors[code as keyof typeof errors] : errors.failed)
    }
    const result = schema.safeParse(data)
    if (!result.success) throw new RouterError(errors.invalid_response)
    return result.data
  } catch (error) {
    options.signal?.throwIfAborted()
    if (controller.signal.aborted) throw new RouterError(errors.timeout)
    if (error instanceof RouterError) throw error
    throw new RouterError('Could not reach the local ChatGPT server. Run npm start and open http://localhost:4173.')
  } finally {
    clearTimeout(timer)
  }
}

export const accounts = (signal: AbortSignal) =>
  request('accounts', z.object({ accounts: z.array(account) }), { signal })

export function planModels(id: string, signal: AbortSignal) {
  return request('models', z.object({ models: z.array(model) }), { id, signal })
}

export async function signIn(id?: string) {
  const { url } = await request('sign-in', z.object({ url: z.url() }), { body: { id } })
  const target = new URL(url)
  if (target.origin !== 'https://auth.openai.com' || target.pathname !== '/api/accounts/authorize') {
    throw new RouterError(errors.authorization_failed)
  }
  location.assign(target.href)
}

export const signOut = (id: string) =>
  request('sign-out', z.object({ revoked: z.boolean() }), { body: { id } })

export async function planChat(plan: Plan, messages: readonly Message[], signal?: AbortSignal) {
  const { text } = await request('chat', z.object({ text: z.string().max(250_000).refine(s => !!s.trim()) }), {
    id: plan.id, signal,
    body: { model: plan.slug, messages: messages.map(({ role, content }) => ({ role, content })) },
  })
  return text
}
