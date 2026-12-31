import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { z } from 'zod'
import type { Accounts } from './accounts.ts'
import { chat, chatBody, models, timeout } from './chatgpt.ts'
import { Problem, signedOut } from './errors.ts'

const mime = { js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' }
async function asset(path: string, res: ServerResponse) {
  const match = /^\/assets\/[\w.-]+\.(js|css|svg)$/.exec(path)
  if (path !== '/' && path !== '/index.html' && !match) throw new Problem('not_found', 404)
  const file = path === '/' ? '/index.html' : path
  const content = await readFile(new URL('../dist' + file, import.meta.url)).catch(() => null)
  if (!content) throw new Problem('not_found', 404)
  res.setHeader('Content-Type', match ? mime[match[1] as keyof typeof mime] : 'text/html; charset=utf-8')
  res.end(content)
}

function fail(status = 400): never {
  throw new Problem('invalid_request', status)
}

async function body<T>(req: IncomingMessage, schema: z.ZodType<T>) {
  if (req.method !== 'POST') fail(405)
  if (!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers['content-type'] ?? '')) fail(415)
  const max = 2 * 1024 * 1024
  if (Number(req.headers['content-length']) > max) fail(413)
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > max) fail(413)
    chunks.push(chunk)
  }
  try {
    return schema.parse(JSON.parse(Buffer.concat(chunks).toString()))
  } catch {
    fail()
  }
}

async function api(accounts: Accounts, req: IncomingMessage, origin: string, signal: AbortSignal) {
  // Browsers normally omit Origin on same-origin GET. Require fetch metadata in that case.
  const site = req.headers['sec-fetch-site']
  if (req.headers['x-architect'] !== '1' || (site && site !== 'same-origin') ||
      (req.headers.origin !== origin && !(req.method === 'GET' && !req.headers.origin && site === 'same-origin'))) fail(403)

  switch (req.url) {
    case '/api/chatgpt/accounts':
      if (req.method !== 'GET') fail(405)
      return { accounts: accounts.list() }
    case '/api/chatgpt/sign-in': {
      const { id } = await body(req, z.strictObject({ id: z.uuid().optional() }))
      return accounts.begin('http://127.0.0.1:' + req.socket.localPort + '/auth/callback', id)
    }
    case '/api/chatgpt/sign-out': {
      const { id } = await body(req, z.strictObject({ id: z.uuid() }))
      return accounts.signOut(id)
    }
    case '/api/chatgpt/models':
    case '/api/chatgpt/chat': {
      const data = req.url.endsWith('/chat') ? await body(req, chatBody) : undefined
      if (!data && req.method !== 'GET') fail(405)
      const id = req.headers['x-architect-account']
      if (typeof id !== 'string') throw signedOut()
      const session = await accounts.session(id, signal)
      const result = data
        ? await chat(session.tokens, data, session.signal)
        : await models(session.tokens, session.signal)
      if (session.signal.aborted) throw signedOut()
      return result
    }
    default: fail(404)
  }
}

export function createApp(accounts: Accounts) {
  return createServer({ requestTimeout: 30_000 }, async (req, res) => {
    const host = 'localhost:' + req.socket.localPort
    const origin = 'http://' + host
    const controller = new AbortController()
    const cancel = () => controller.abort()
    res.once('close', cancel)
    const timer = setTimeout(() => controller.abort(new DOMException('Timeout', 'TimeoutError')), timeout)
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Content-Type', 'application/json')
    try {
      const path = req.url ?? ''
      if (req.socket.remoteAddress !== '127.0.0.1') fail(403)
      if (req.method === 'GET' && path.startsWith('/auth/callback?') &&
          req.headers.host === '127.0.0.1:' + req.socket.localPort) {
        // Only the one-time, state-checked browser callback accepts a cross-site navigation.
        let hash = 'chatgpt=failed'
        try {
          const result = await accounts.finish(new URL(path, origin).searchParams, controller.signal)
          hash = 'chatgpt=' + result.id + (result.welcome ? '&welcome=1' : '')
        } catch { /* Discard provider errors and callback parameters. */ }
        res.writeHead(303, { Location: origin + '/#' + hash }).end()
        return
      }
      if (req.headers.host !== host) fail(403)
      if (!path.startsWith('/api/') && req.method === 'GET') return await asset(path, res)
      const result = await api(accounts, req, origin, controller.signal)
      controller.signal.throwIfAborted()
      res.end(JSON.stringify(result))
    } catch (err) {
      if (res.destroyed) return
      const error = controller.signal.aborted ? new Problem('timeout', 504)
        : err instanceof Problem ? err : new Problem('failed')
      res.writeHead(error.status).end(JSON.stringify({ error: error.message }))
    } finally {
      clearTimeout(timer)
      res.off('close', cancel)
    }
  })
}
