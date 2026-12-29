import Dexie from 'dexie'
import type { EncryptedKey } from '../crypto/key'

export type SavedSettings = EncryptedKey & { url: string, model: string }

const db = new Dexie('the-architect')
db.version(1).stores({ drafts: 'id' })
db.version(2).stores({ settings: '' })
export const drafts = db.table<{id: string, idea: string}, string>('drafts')
const settings = db.table<SavedSettings, string>('settings')

export const readSettings = () => settings.get('router')
export const deleteSettings = () => settings.delete('router')

export function updateSettings(url: string, model: string) {
  return settings.update('router', { url, model })
}

export function saveSettings({ salt, iv, ciphertext, url, model }: SavedSettings) {
  return settings.put({ salt, iv, ciphertext, url, model }, 'router')
}
