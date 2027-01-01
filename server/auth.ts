import { createHash, randomBytes } from 'node:crypto'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { z } from 'zod'
import { Problem, signedOut } from './errors.ts'

const issuer = 'https://auth.openai.com'
export const resource = 'https://api.openai.com/v1'
const firstClient = 'dynamic_agent_client'
const permission = 'chatgpt.tokens.use.direct'
const keys = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks.json'))
const random = () => randomBytes(32).toString('base64url')

export const credentials = z.object({
  access: z.string().min(1),
  refresh: z.string().min(1).optional(),
  scopes: z.array(z.string()),
  expires: z.number(),
})
export type Credentials = z.infer<typeof credentials>
export function enabled(tokens: Credentials) {
  return tokens.scopes.includes(permission) && tokens.scopes.includes('resource.invoke')
}

export function authorize(host: string, redirect: string, client?: string, consent = false) {
  const state = random()
  const nonce = random()
  const verifier = random()
  const params = new URLSearchParams({
    client_id: client ?? firstClient,
    ...(!client && { agent_name_hint: 'The Architect' }),
    ...(consent && { prompt: 'consent' }),
    ext_agent_host_id: host, redirect_uri: redirect, response_type: 'code',
    scope: 'openid profile email offline_access resource.invoke ' + permission,
    resource, state, nonce, code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  })
  const url = issuer + '/api/accounts/authorize?' + params
  return { url, state, nonce, verifier, client, redirect, expires: Date.now() + 600_000 }
}

type Attempt = ReturnType<typeof authorize>
const grant = z.object({
  access_token: z.string().min(1), refresh_token: z.string().min(1).optional(),
  expires_in: z.number().positive(), scope: z.string().optional(), id_token: z.string().optional(),
  token_type: z.string().regex(/^bearer$/i),
})
const expired = new Set(['invalid_grant', 'invalid_refresh_token', 'token_expired',
  'refresh_token_expired', 'refresh_token_invalidated', 'refresh_token_reused'])

async function token(params: Record<string, string>, signal: AbortSignal, previous?: Credentials) {
  const response = await fetch(issuer + '/api/accounts/oauth/token', {
    method: 'POST', redirect: 'error', signal, body: new URLSearchParams({ ...params, resource }),
  })
  const result = await response.json()
  if (!response.ok) {
    if (previous && expired.has(result?.error)) throw signedOut()
    throw new Problem('authorization_failed')
  }
  const data = grant.parse(result)
  const scopes = data.scope?.split(/\s+/) ?? previous?.scopes ?? []
  if ((previous?.refresh || scopes.includes('offline_access')) && !data.refresh_token) {
    throw new Problem('authorization_failed')
  }
  return {
    idToken: data.id_token,
    tokens: {
      access: data.access_token, refresh: data.refresh_token, scopes,
      expires: Date.now() + data.expires_in * 1000,
    },
  }
}

export async function exchange(attempt: Attempt, params: URLSearchParams, signal: AbortSignal) {
  const returned = params.get('client_id')
  const client = attempt.client ?? returned
  if (Date.now() >= attempt.expires || params.get('state') !== attempt.state ||
    ['state', 'code', 'client_id', 'iss'].some(key => params.getAll(key).length > 1) ||
    (params.has('iss') && params.get('iss') !== issuer) || params.has('error') ||
    !client || client === firstClient || (returned !== null && client !== returned)) throw signedOut()
  const code = params.get('code')
  if (!code) throw signedOut()

  const { tokens, idToken } = await token({
    grant_type: 'authorization_code', code, client_id: client, code_verifier: attempt.verifier,
    redirect_uri: attempt.redirect,
  }, signal)
  if (!idToken) throw signedOut()
  const { payload } = await jwtVerify(idToken, keys, {
    issuer, audience: client, algorithms: ['RS256'], requiredClaims: ['sub', 'exp', 'nonce'],
  })
  if (typeof payload.sub !== 'string' || !payload.sub.trim() || payload.nonce !== attempt.nonce ||
    (payload.azp !== undefined && payload.azp !== client) ||
    (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== client)) throw signedOut()
  // Discard the ID token after verification. No credential is needed in the next authorization URL.
  const email = typeof payload.email === 'string' ? payload.email : undefined
  return { client, subject: payload.sub, email, tokens }
}

export async function refresh(client: string, previous: Credentials, signal: AbortSignal) {
  if (!previous.refresh) throw signedOut()
  return (await token({
    grant_type: 'refresh_token', client_id: client, refresh_token: previous.refresh,
  }, signal, previous)).tokens
}

export async function revoke(client: string, refreshToken: string) {
  // Only revocation may be retried. Never retry inference.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const signal = AbortSignal.timeout(5_000)
      const discovery = await fetch(issuer + '/.well-known/openid-configuration', { redirect: 'error', signal })
      const config = await discovery.json()
      if (config.issuer !== issuer || config.revocation_endpoint !== issuer + '/api/accounts/oauth/revoke') return false
      const response = await fetch(config.revocation_endpoint, {
        method: 'POST', redirect: 'error', signal,
        body: new URLSearchParams({ client_id: client, token: refreshToken, token_type_hint: 'refresh_token' }),
      })
      await response.body?.cancel()
      if (response.status < 500) return response.status === 200
    } catch { /* Sign out locally even when OpenAI is unreachable. */ }
    if (!attempt) await new Promise(resolve => setTimeout(resolve, 500))
  }
  return false
}
