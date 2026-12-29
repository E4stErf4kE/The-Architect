import { afterEach, expect, it, vi } from 'vitest'
import { defaultUrl, generate, models, plan, proposals, tasks } from './router'

const connection = { url: defaultUrl, key: 'fixture' }
afterEach(() => { vi.unstubAllGlobals() })

it.each(['https://example.org/v1', 'http://localhost.evil/v1', 'http://localhost@evil/v1', 'http://localhost:80000/v1'])('rejects %s before sending credentials', async url => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  await expect(models({ ...connection, url })).rejects.toThrow()
  expect(fetch).not.toHaveBeenCalled()
})

it('loads unique model IDs from the local router without following redirects', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ data: [{ id: 'a' }, { id: 'a' }] }))
  vi.stubGlobal('fetch', fetch)
  expect(await models(connection)).toEqual(['a'])
  expect(fetch).toHaveBeenCalledWith(defaultUrl + '/models', expect.objectContaining({ redirect: 'error', headers: { Authorization: 'Bearer fixture' } }))
})

it('bounds blueprint choices', () => {
  const item = { title: 'A', description: 'B', tradeoff: 'C' }
  for (const n of [0, 1, 5, 6]) {
    expect(proposals.safeParse({ blueprints: Array(n).fill(item) }).success).toBe(n === 1 || n === 5)
  }
})

it('rejects malformed model content without echoing it', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ choices: [{ message: { content: '<script>' } }] }))
  await expect(generate(connection, 'a', tasks.plan, {}, plan)).rejects.toThrow(/^The model returned an invalid response/)
})

it('preserves prompt order', () => {
  const prompts = ['Setup', 'Build'].map(title => ({ title, prompt: 'Do it' }))
  expect(plan.parse({ prompts }).prompts).toEqual(prompts)
})
