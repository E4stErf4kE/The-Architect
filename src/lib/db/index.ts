import Dexie from 'dexie'
import type { EncryptedKey } from '../crypto/key'
import type { Project } from '../../store'

export type SavedSettings = EncryptedKey & { url: string, model: string }
export type SavedProject = Project & { id: string, updatedAt: number, step: 2 | 3 }
type Draft = { id: string, idea: string, projectId?: string } &
  Partial<Pick<Project, 'level' | 'targetSkills' | 'blueprintCount' | 'clarification'>>

const db = new Dexie('the-architect')
db.version(1).stores({ drafts: 'id' })
db.version(2).stores({ settings: '' })
db.version(3).stores({ projects: 'id, updatedAt' })
export const drafts = db.table<Draft, string>('drafts')
export const projects = db.table<SavedProject, string>('projects')
const settings = db.table<SavedSettings, string>('settings')

export function saveProject(project: SavedProject) {
  return db.transaction('rw', projects, drafts, async () => {
    await projects.put(project)
    await drafts.put({ id: 'current', idea: project.idea, projectId: project.id })
  })
}

export function deleteProject(id: string) {
  return db.transaction('rw', projects, drafts, async () => {
    await projects.delete(id)
    if ((await drafts.get('current'))?.projectId === id) await drafts.delete('current')
  })
}

export const readSettings = () => settings.get('router')
export const deleteSettings = () => settings.delete('router')

export function updateSettings(url: string, model: string) {
  return settings.update('router', { url, model })
}

export function saveSettings({ salt, iv, ciphertext, url, model }: SavedSettings) {
  return settings.put({ salt, iv, ciphertext, url, model }, 'router')
}
