import { drafts, projects, saveProject, type SavedProject } from '../../lib/db'
import { containsKey } from '../../lib/llm/router'
import { blankProject, connected, update, useProject, type Project } from '../../store'

// Use an explicit field list in both directions. Keep the entire review graph in one
// structured clone so shared references used by Apply, Undo and Continue survive.
export function projectData(data: Project): Project {
  const { idea, level, targetSkills, blueprintCount, options, selected, messages, prompts } = data
  return { idea, level, targetSkills, blueprintCount, options, selected, messages, prompts }
}

export function openProject(project: SavedProject) {
  return { ...projectData(project), projectId: project.id, step: project.step, error: '', storageError: '' }
}

// Switching providers should preserve even the blueprints that haven't been chosen yet.
export function resumeWorkspace() {
  const state = useProject.getState()
  return connected(state) ? { step: state.prompts.length ? 3 : state.selected ? 2 : 1 } : restoreWorkspace()
}

export async function restoreWorkspace() {
  const empty = { ...blankProject, step: 1, storageError: '' }
  try {
    const draft = await drafts.get('current')
    const project = draft?.projectId && await projects.get(draft.projectId)
    return project ? openProject(project) : { ...empty, idea: draft?.idea ?? '' }
  } catch {
    return { ...empty, storageError: 'Could not restore the last project. Try opening it from History.' }
  }
}

export function watchProjects() {
  return useProject.subscribe((state, previous) => {
    // Unlock restores a snapshot. Locking and changing connection fields never write project data.
    if (!connected(state) || !connected(previous)) return
    const { projectId, step, idea, key } = state
    let write: Promise<unknown>
    if (projectId && state.selected) {
      if (state.projectId === previous.projectId && state.messages === previous.messages &&
        state.prompts === previous.prompts && state.selected === previous.selected &&
        (step === previous.step || step < 2)) return
      const data = projectData(state)
      if (containsKey(JSON.stringify(data), key)) {
        update({ storageError: 'Remove the 9router key from project text before saving.' })
        return
      }
      write = saveProject({ ...data, id: projectId, updatedAt: Date.now(), step: step === 3 ? 3 : 2 })
    } else {
      if ((!previous.projectId && previous.idea === idea) || containsKey(idea, key)) return
      write = drafts.put({ id: 'current', idea })
    }
    write.then(() => {
      if (useProject.getState().storageError) update({ storageError: '' })
    }).catch(() => update({ storageError: 'Changes could not be saved in this browser. Check available storage.' }))
  })
}
