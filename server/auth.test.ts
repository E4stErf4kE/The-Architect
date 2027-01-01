import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Accounts } from './accounts.ts'
import { resource } from './auth.ts'

const issuer = 'https://auth.openai.com'
const redirect = 'http://127.0.0.1:4173/auth/callback'
const { publicKey, privateKey } = await generateKeyPair('RS256')
const key = await exportJWK(publicKey)
const signal = new AbortController().signal
const grant = {
  access_token: 'sample-access', refresh_token: 'sample-refresh', token_type: 'Bearer',
  expires_in: 3600, scope: 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct',
}
let accounts: Accounts
let directory: string
const tokens = vi.fn<typeof fetch>()
const revoke = vi.fn<typeof fetch>()

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'architect-oauth-'))
  accounts = new Accounts(directory)
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    switch (String(url)) {
      case issuer + '/.well-known/jwks.json': return Response.json({ keys: [key] })
      case issuer + '/.well-known/openid-configuration':
        return Response.json({ issuer, revocation_endpoint: issuer + '/api/accounts/oauth/revoke' })
      case issuer + '/api/accounts/oauth/revoke': return revoke(url, init)
      case issuer + '/api/accounts/oauth/token': return tokens(url, init)
      default: throw Error('Unexpected request')
    }
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  tokens.mockReset()
  revoke.mockReset()
  rmSync(directory, { recursive: true, force: true })
})

function start(id?: string) {
  const url = new URL(accounts.begin(redirect, id).url)
  expect(url.origin + url.pathname).toBe(issuer + '/api/accounts/authorize')
  const query = url.searchParams
  const callback = new URLSearchParams({ state: query.get('state')!, code: 'code' })
  if (!id) callback.set('client_id', 'issued')
  return { query, callback }
}

async function reply(query: URLSearchParams, claims = {}, fields = {}) {
  const id_token = await new SignJWT({
    nonce: query.get('nonce'), sub: 'user', email: 'name@example.org', iss: issuer,
    aud: 'issued', exp: Math.floor(Date.now() / 1000) + 120, ...claims,
  }).setProtectedHeader({ alg: 'RS256' }).sign(privateKey)
  tokens.mockResolvedValueOnce(Response.json({ ...grant, id_token, ...fields }))
}

it('persists the host before registration, binds PKCE and callback, reuses only the verified registration', async () => {
  const { query, callback } = start()
  expect(Object.fromEntries(query)).toMatchObject({
    client_id: 'dynamic_agent_client', agent_name_hint: 'The Architect', resource,
    redirect_uri: redirect, response_type: 'code', scope: grant.scope, code_challenge_method: 'S256',
    ext_agent_host_id: expect.stringMatching(/^urn:uuid:/),
  })
  expect(new Accounts(directory).list()).toEqual([])
  await reply(query)
  const { id, welcome } = await accounts.finish(callback, signal)
  expect(welcome).toBe(true)
  const form = tokens.mock.calls[0][1]?.body as URLSearchParams
  expect(Object.fromEntries(form)).toMatchObject({
    client_id: 'issued', grant_type: 'authorization_code', redirect_uri: redirect, code: 'code', resource,
  })
  expect(createHash('sha256').update(form.get('code_verifier')!).digest('base64url')).toBe(query.get('code_challenge'))
  await expect(accounts.finish(callback, signal)).rejects.toThrow()
  accounts = new Accounts(directory)
  const next = start(id)
  expect(next.query.get('client_id')).toBe('issued')
  expect(next.query.get('ext_agent_host_id')).toBe(query.get('ext_agent_host_id'))
  expect(next.query.has('agent_name_hint')).toBe(false)
  for (const name of ['state', 'nonce', 'code_challenge']) expect(next.query.get(name)).not.toBe(query.get(name))
  await reply(next.query)
  expect(await accounts.finish(next.callback, signal)).toEqual({ id, welcome: false })
  if (process.platform !== 'win32') expect(statSync(join(directory, 'credentials.json')).mode & 0o777).toBe(0o600)
})

it.each([{ nonce: 'wrong' }, { exp: 1 }, { iss: 'bad' }, { aud: 'other' }, { sub: 123 }, { sub: '  ' }])(
  'rejects an invalid signed identity %j', async claims => {
    const { query, callback } = start()
    await reply(query, claims)
    await expect(accounts.finish(callback, signal)).rejects.toThrow()
    expect(accounts.list()).toEqual([])
  },
)

it('requires state, issued client, consent and matching returning account identity', async () => {
  for (const [name, value] of [['state', 'wrong'], ['error', 'access_denied'], ['client_id', 'dynamic_agent_client']]) {
    const { callback } = start()
    callback.set(name, value)
    await expect(accounts.finish(callback, signal)).rejects.toThrow()
  }
  expect(tokens).not.toHaveBeenCalled()
  const { query, callback } = start()
  await reply(query, {}, { scope: 'openid email' })
  const { id } = await accounts.finish(callback, signal)
  await expect(accounts.session(id, signal)).rejects.toThrow('permission')
  const again = start(id)
  expect(again.query.get('prompt')).toBe('consent')
  await reply(again.query, { sub: 'other' })
  await expect(accounts.finish(again.callback, signal)).rejects.toThrow()
  expect(accounts.list()[0].enabled).toBe(false)
})

it('rotates once for concurrent requests and clears terminal refresh failures only', async () => {
  const { query, callback } = start()
  await reply(query, {}, { expires_in: 1 })
  const { id } = await accounts.finish(callback, signal)
  tokens.mockResolvedValueOnce(Response.json({ ...grant, expires_in: 5, refresh_token: 'rotated' }))
  await Promise.all([accounts.session(id, signal), accounts.session(id, signal)])
  expect(tokens).toHaveBeenCalledTimes(2)
  accounts = new Accounts(directory)
  tokens.mockResolvedValueOnce(Response.json({ detail: 'unavailable' }, { status: 503 }))
  await expect(accounts.session(id, signal)).rejects.toThrow()
  expect(accounts.list()[0].signedIn).toBe(true)
  expect(Object.fromEntries(tokens.mock.calls[2][1]?.body as URLSearchParams)).toEqual({
    grant_type: 'refresh_token', client_id: 'issued', refresh_token: 'rotated', resource,
  })
  tokens.mockResolvedValueOnce(Response.json({ error: 'invalid_grant' }, { status: 400 }))
  await expect(accounts.session(id, signal)).rejects.toThrow('signed_out')
  expect(new Accounts(directory).list()[0].signedIn).toBe(false)
})

function blockCredentialWrite() {
  const file = join(directory, 'credentials.json')
  renameSync(file, file + '.old')
  mkdirSync(file)
}

it('does not activate a new account when saving the verified grant fails', async () => {
  const { query, callback } = start()
  await reply(query)
  blockCredentialWrite()
  await expect(accounts.finish(callback, signal)).rejects.toThrow()
  expect(accounts.list()).toEqual([])
})

it('does not reuse a rotated grant after a failed write', async () => {
  const { query, callback } = start()
  await reply(query, {}, { expires_in: 1 })
  const { id } = await accounts.finish(callback, signal)
  blockCredentialWrite()
  tokens.mockResolvedValueOnce(Response.json({ ...grant, refresh_token: 'next' }))
  await expect(accounts.session(id, signal)).rejects.toThrow()
  await expect(accounts.session(id, signal)).rejects.toThrow('signed_out')
  expect(tokens).toHaveBeenCalledTimes(2)
})

it('still attempts revocation and reports the disk risk if local sign-out cannot be saved', async () => {
  const { query, callback } = start()
  await reply(query)
  const { id } = await accounts.finish(callback, signal)
  const active = await accounts.session(id, signal)
  blockCredentialWrite()
  revoke.mockResolvedValueOnce(new Response(''))
  const error = await accounts.signOut(id).catch((failure: unknown) => failure)
  expect(active.signal.aborted).toBe(true)
  expect(accounts.list()[0].signedIn).toBe(false)
  expect(revoke).toHaveBeenCalledOnce()
  expect(error).toMatchObject({ message: 'sign_out_unsaved' })
})

it('keeps a shared rotation alive when its first caller leaves', async () => {
  const { query, callback } = start()
  await reply(query, {}, { expires_in: 1 })
  const { id } = await accounts.finish(callback, signal)
  let finish!: (value: Response) => void
  tokens.mockImplementationOnce((_, init) => {
    return new Promise<Response>((resolve, reject) => {
      finish = resolve
      init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason))
    })
  })
  const caller = new AbortController()
  const cancelled = expect(accounts.session(id, caller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  const waiting = accounts.session(id, signal)
  caller.abort()
  finish(Response.json({ ...grant, refresh_token: 'next' }))
  await cancelled
  expect((await waiting).tokens.refresh).toBe('next')
  expect(tokens).toHaveBeenCalledTimes(2)
  expect((await new Accounts(directory).session(id, signal)).tokens.refresh).toBe('next')
})

it('does not let a callback already exchanging its code undo sign-out', async () => {
  const first = start()
  await reply(first.query)
  const { id } = await accounts.finish(first.callback, signal)
  const again = start(id)
  await reply(again.query)
  revoke.mockResolvedValueOnce(new Response(''))
  const inFlight = accounts.finish(again.callback, signal)
  const signedOut = accounts.signOut(id)
  await expect(inFlight).rejects.toMatchObject({ name: 'AbortError' })
  await signedOut
  expect(tokens.mock.calls[1][1]?.signal?.aborted).toBe(true)
  expect(new Accounts(directory).list()[0].signedIn).toBe(false)
})

it('signs out one registration, cancels work and removes credentials while retaining the account mapping', async () => {
  const { query, callback } = start()
  await reply(query)
  const { id } = await accounts.finish(callback, signal)
  const active = await accounts.session(id, signal)
  revoke.mockResolvedValueOnce(new Response(''))
  expect(await accounts.signOut(id)).toEqual({ revoked: true })
  expect(active.signal.aborted).toBe(true)
  expect(Object.fromEntries(revoke.mock.calls[0][1]?.body as URLSearchParams)).toEqual({
    token: grant.refresh_token, token_type_hint: 'refresh_token', client_id: 'issued',
  })
  const disk = readFileSync(join(directory, 'credentials.json'), 'utf8')
  expect(disk).not.toContain('sample-')
  expect(new Accounts(directory).list()).toEqual([{ id, label: 'name@example.org · 1', signedIn: false, enabled: false }])
  expect(start(id).query.get('client_id')).toBe('issued')
})
