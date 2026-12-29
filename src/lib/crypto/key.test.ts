import { expect, it } from 'vitest'
import { decryptKey, encryptKey } from './key'

const passphrase = 'an example passphrase'

it('round-trips an encrypted key after a structured clone', async () => {
  const original = crypto.randomUUID()
  const encrypted = await encryptKey(original, passphrase)
  expect(await decryptKey(structuredClone(encrypted), passphrase)).toBe(original)
})

it('rejects a wrong passphrase', async () => {
  const encrypted = await encryptKey(crypto.randomUUID(), passphrase)
  await expect(decryptKey(encrypted, 'incorrect passphrase')).rejects.toThrow()
})

it('requires at least eight characters', async () => {
  await expect(encryptKey(crypto.randomUUID(), '1234567')).rejects.toThrow(/8 characters/)
})

it('generates a fresh salt and IV for every save', async () => {
  const original = crypto.randomUUID()
  const a = await encryptKey(original, passphrase)
  const b = await encryptKey(original, passphrase)
  expect(a.salt).not.toEqual(b.salt)
  expect(a.iv).not.toEqual(b.iv)
  expect(new Uint8Array(a.ciphertext)).not.toEqual(new Uint8Array(b.ciphertext))
})
