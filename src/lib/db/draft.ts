import Dexie from 'dexie'

const db = new Dexie('the-architect')
db.version(1).stores({ drafts: 'id' })
export const drafts = db.table<{id: string, idea: string}, string>('drafts')
