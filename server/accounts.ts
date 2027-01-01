import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { authorize, credentials, enabled, exchange, refresh, revoke, type Credentials } from './auth.ts'
import { Problem, signedOut } from './errors.ts'

const registration = z.object({
  id: z.uuid(), client: z.string().min(1), subject: z.string().min(1), email: z.string().optional(),
  tokens: credentials.optional(), welcomed: z.boolean(),
})
type Registration = z.infer<typeof registration>
type SignIn = ReturnType<typeof authorize> & { exchanging?: AbortController }

const storage = z.object({ host: z.string().startsWith('urn:uuid:'), accounts: z.array(registration) })

export function checkForSecrets(text: string, tokens: Credentials) {
  const decoded = text.replace(/\\u([\da-f]{4})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
  for (const value of [tokens.access, tokens.refresh]) {
    if (value && (decoded.includes(value) || text.includes(value) ||
        text.includes(JSON.stringify(value).slice(1, -1)))) throw new Problem('invalid_response')
  }
}

// One server owns the fixed loopback port. Commit each change synchronously so
// concurrent callbacks and rotating grants cannot overwrite one another's writes.
export class Accounts {
  private directory: string
  private file: string
  private data: z.infer<typeof storage>
  private pending = new Map<string, SignIn>()
  private renewing = new Map<string, Promise<void>>()
  private sessions = new Map<string, AbortController>()

  constructor(directory: string) {
    this.directory = directory
    this.file = join(directory, 'credentials.json')
    this.data = existsSync(this.file)
      ? storage.parse(JSON.parse(readFileSync(this.file, 'utf8')))
      : { host: 'urn:uuid:' + crypto.randomUUID(), accounts: [] }
  }

  private persist(accounts = this.data.accounts) {
    mkdirSync(this.directory, { recursive: true, mode: 0o700 })
    const temp = this.file + '.' + crypto.randomUUID() + '.tmp'
    try {
      writeFileSync(temp, JSON.stringify({ host: this.data.host, accounts }), { flag: 'wx', mode: 0o600, flush: true })
      renameSync(temp, this.file)
      this.data.accounts = accounts
    } catch (error) {
      rmSync(temp, { force: true })
      throw error
    }
  }

  private get(id: string) {
    const account = this.data.accounts.find(item => item.id === id)
    if (!account) throw signedOut()
    return account
  }

  list() {
    return this.data.accounts.map(({ id, email, tokens }, i) => ({
      id, label: (email || 'ChatGPT') + ' · ' + (i + 1), signedIn: !!tokens,
      enabled: !!tokens && enabled(tokens),
    }))
  }

  private cancelSignIn(client?: string) {
    for (const [state, attempt] of this.pending) {
      if (attempt.expires <= Date.now() || attempt.client === client) {
        attempt.exchanging?.abort()
        this.pending.delete(state)
      }
    }
  }

  begin(redirect: string, id?: string) {
    const account = id ? this.get(id) : undefined
    if (!existsSync(this.file)) this.persist()
    this.cancelSignIn(account?.client)
    const consent = !!account?.tokens && !enabled(account.tokens)
    const attempt = authorize(this.data.host, redirect, account?.client, consent)
    this.pending.set(attempt.state, attempt)
    return { url: attempt.url }
  }

  async finish(params: URLSearchParams, signal: AbortSignal) {
    const attempt = this.pending.get(params.get('state') ?? '')
    if (!attempt || attempt.exchanging) throw signedOut()
    // Consume state once, but keep the exchange cancellable until verification ends.
    attempt.exchanging = new AbortController()
    const active = AbortSignal.any([signal, attempt.exchanging.signal])
    const identity = await exchange(attempt, params, active).finally(() => this.pending.delete(attempt.state))
    active.throwIfAborted()
    const saved = this.data.accounts.find(a => a.client === identity.client)
    if (saved && (saved.subject !== identity.subject || attempt.client !== saved.client)) throw signedOut()
    if (identity.email) checkForSecrets(identity.email, identity.tokens)
    const welcome = !saved?.welcomed && enabled(identity.tokens)
    const account = { ...identity, id: saved?.id ?? crypto.randomUUID(), welcomed: welcome || !!saved?.welcomed }
    // Do not expose the new grant to other tabs if its atomic write fails.
    this.persist(saved ? this.data.accounts.map(item => item === saved ? account : item)
      : [...this.data.accounts, account])
    if (saved) this.stop(saved.id)
    return { id: account.id, welcome }
  }

  private stop(id: string) {
    this.sessions.get(id)?.abort()
    this.sessions.delete(id)
    this.renewing.delete(id)
  }

  private async renew(account: Registration, tokens: Credentials, session: AbortSignal) {
    try {
      // Rotation belongs to the registration. One tab leaving must not abandon the next token.
      const signal = AbortSignal.any([session, AbortSignal.timeout(30_000)])
      const next = await refresh(account.client, tokens, signal)
      signal.throwIfAborted()
      if (account.tokens === tokens) {
        account.tokens = next
        try {
          this.persist()
        } catch (error) {
          // Never retry a rotated token if the new credentials could not be saved.
          delete account.tokens
          throw error
        }
      }
    } catch (error) {
      if (error instanceof Problem && error.status === 401 && account.tokens === tokens) {
        delete account.tokens
        this.persist()
      }
      throw error
    } finally {
      if (!session.aborted) this.renewing.delete(account.id)
    }
  }

  async session(id: string, caller: AbortSignal) {
    const account = this.get(id)
    if (!account.tokens) throw signedOut()
    if (!enabled(account.tokens)) throw new Problem('permission', 403)
    const controller = this.sessions.get(id) ?? new AbortController()
    this.sessions.set(id, controller)
    const signal = AbortSignal.any([caller, controller.signal])
    signal.throwIfAborted()
    if (account.tokens.expires <= Date.now() + 60_000) {
      const renewal = this.renewing.get(id) ?? this.renew(account, account.tokens, controller.signal)
      this.renewing.set(id, renewal)
      await renewal
      signal.throwIfAborted()
      if (!account.tokens) throw signedOut()
      if (!enabled(account.tokens)) throw new Problem('permission', 403)
    }
    return { tokens: account.tokens, signal }
  }

  async signOut(id: string) {
    const account = this.get(id)
    this.stop(id)
    this.cancelSignIn(account.client)
    const refreshToken = account.tokens?.refresh
    delete account.tokens
    try {
      this.persist()
    } catch {
      // The old file can survive a write failure. Still invalidate the renewable grant if possible.
      if (refreshToken) await revoke(account.client, refreshToken)
      throw new Problem('sign_out_unsaved', 500)
    }
    const revoked = !!refreshToken && await revoke(account.client, refreshToken)
    return { revoked }
  }
}
