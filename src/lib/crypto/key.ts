export type EncryptedKey = {
  salt: Uint8Array<ArrayBuffer>
  iv: Uint8Array<ArrayBuffer>
  ciphertext: ArrayBuffer
}

const encoder = new TextEncoder()

async function deriveKey(passphrase: string, salt: EncryptedKey['salt']) {
  if (Array.from(passphrase).length < 8) throw new Error('Use at least 8 characters.')
  const material = await crypto.subtle.importKey(
    'raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 600_000, salt },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  )
}

export async function encryptKey(apiKey: string, passphrase: string): Promise<EncryptedKey> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveKey(passphrase, salt)
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(apiKey))
  return { salt, iv, ciphertext }
}

export async function decryptKey({ salt, iv, ciphertext }: EncryptedKey, passphrase: string) {
  const key = await deriveKey(passphrase, salt)
  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext)
  return new TextDecoder().decode(bytes)
}
