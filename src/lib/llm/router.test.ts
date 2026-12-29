import { afterEach, expect, it, vi } from 'vitest'
import { defaultUrl, generate, models, plan, proposals, tasks } from './router'

const connection = { url: defaultUrl, key: 'fixture' }
afterEach(() => { vi.unstubAllGlobals() })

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

it('bounds blueprint choices', () => {
  const item = { title: 'A', description: 'B', tradeoff: 'C' }
  for (const n of [0, 1, 5, 6]) {
    expect(proposals.safeParse({ blueprints: Array(n).fill(item) }).success).toBe(n === 1 || n === 5)
  }
})

it('does not request a URL containing the key', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  await expect(models({ ...connection, url: defaultUrl + '/' + connection.key })).rejects.toThrow()
  expect(fetch).not.toHaveBeenCalled()
})

it('rejects credentials echoed in model IDs or exportable prompts', async () => {
  const content = JSON.stringify({ prompts: [{ title: 'Build', prompt: connection.key }] })
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(Response.json({ data: [{ id: connection.key }] }))
    .mockResolvedValueOnce(Response.json({ choices: [{ message: { content } }] })))
  await expect(models(connection)).rejects.toThrow(/invalid model ID/)
  await expect(generate(connection, 'a', tasks.plan, {}, plan)).rejects.toThrow(/invalid response/)
})

it('rejects malformed model content without echoing it', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ choices: [{ message: { content: '<script>' } }] }))
  await expect(generate(connection, 'a', tasks.plan, {}, plan)).rejects.toThrow(/^The model returned an invalid response/)
})

it('preserves prompt order', () => {
  const prompts = ['Setup', 'Build'].map(title => ({ title, prompt: 'Do it' }))
  expect(plan.parse({ prompts }).prompts).toEqual(prompts)
})
