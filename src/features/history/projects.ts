import { drafts, projects, saveProject, type SavedProject } from '../../lib/db'
import { blueprint, blueprintCounts, critique } from '../../lib/llm'
import { containsKey } from '../../lib/llm/router'
import { validTrace } from '../../lib/llm/requirements'
import { z } from '../../lib/zod'
import { blankProject, connected, update, useProject, type Project } from '../../store'
import { currentPlan, plannedStep, savedResult } from '../prompts/format'
import { feedbackSchema } from '../feedback/model'
import { answerContainsKey, clarification, readyToSubmit, requirements, validConflicts } from '../blueprint/clarification'

const preferences = z.object({
  idea: z.string(), level: z.string(), targetSkills: z.string(), blueprintCount: z.literal(blueprintCounts),
})
const draftSchema = preferences.partial({ level: true, targetSkills: true, blueprintCount: true })
  .extend({ projectId: z.string().optional() })
// Older projects may contain more steps than the current generation limit.
const savedSteps = z.array(plannedStep.extend({
  pending: z.enum(['review', 'correct', 'replace']).optional(), attempted: z.literal(true).optional(),
  revision: z.string().optional(), invalidHint: z.boolean().optional(),
  result: savedResult.optional(), earlier: z.array(savedResult).optional(), error: z.string().optional(),
}))
const savedProject = preferences.extend({
  feedback: feedbackSchema.optional(),
  clarification: clarification.optional(),
  id: z.string().min(1), updatedAt: z.number().refine(value => Number.isFinite(new Date(value).getTime())),
  step: z.literal([2, 3]), options: z.array(blueprint), selected: blueprint,
  messages: z.array(z.discriminatedUnion('role', [
    z.object({ role: z.literal('user'), content: z.string() }),
    critique.extend({ role: z.literal('assistant'), base: blueprint,
      implementation: z.literal(true).optional(),
      beforePlan: savedSteps.optional(), afterPlan: savedSteps.optional(),
      decision: z.enum(['applied', 'rejected', 'undone']).optional() }),
  ])),
  prompts: savedSteps,
})

export function isSavedProject(value: unknown): value is SavedProject {
  // Zod's parsed copy would break the shared object identities used for Apply and Undo.
  const parsed = savedProject.safeParse(value)
  if (!parsed.success) return false
  const { idea, clarification: session, prompts, selected, options, messages, feedback, id } = parsed.data
  if (feedback?.reports.some(record => record.project && record.project !== id)) return false
  const skipped = new Set(session && requirements(session).filter(row => row.skipped).map(row => row.id))
  const valid = (card: typeof selected) => validTrace(card, idea) &&
    !card.trace?.some(r => r.skippedQuestion && !skipped.has(r.skippedQuestion))
  if (![selected, ...options].every(valid)) return false
  for (const entry of messages) {
    if (entry.role === 'user') continue
    if (!valid(entry.base) || (entry.proposal && !valid(entry.proposal)) ||
      (entry.beforePlan && !currentPlan(entry.beforePlan, entry.base)) ||
      (entry.afterPlan && (!entry.proposal || !currentPlan(entry.afterPlan, entry.proposal)))) return false
  }
  return (!session || ((session.skipped || readyToSubmit(session)) && validConflicts(session, idea))) &&
    currentPlan(prompts, selected)
}

// Use an explicit field list in both directions. Keep the entire review graph in one
// structured clone so shared references used by Apply, Undo and Continue survive.
export function projectData(data: Project): Project {
  const { idea, clarification, level, targetSkills, blueprintCount, options, selected, messages, prompts } = data
  return { idea, clarification, level, targetSkills, blueprintCount, options, selected, messages, prompts, feedback: data.feedback }
}

export function openProject(project: SavedProject) {
  return { ...projectData(project), projectId: project.id, opened: { updatedAt: project.updatedAt },
    step: project.step, error: '', storageError: '' }
}

// Switching providers should preserve even the blueprints that haven't been chosen yet.
export function resumeWorkspace() {
  const state = useProject.getState()
  return connected(state) ? { step: state.prompts.length ? 3 : state.selected ? 2 : 1 } : restoreWorkspace()
}

export async function restoreWorkspace() {
  const empty = { ...blankProject, step: 1, storageError: '' }
  try {
    const record = await drafts.get('current')
    if (!record) return empty
    const { projectId, ...draft } = draftSchema.parse(record)
    if (!projectId) {
      const session = clarification.optional().safeParse(record.clarification)
      if (!session.success || (session.data && !validConflicts(session.data, draft.idea))) {
        return { ...empty, ...draft, storageError: 'Could not restore clarification. Review your idea before generating again.' }
      }
      return { ...empty, ...draft, clarification: session.data }
    }
    const project = await projects.get(projectId)
    if (isSavedProject(project)) return openProject(project)
    return { ...empty, ...draft, storageError: 'Could not restore the saved project. Only the draft was recovered.' }
  } catch {
    return { ...empty, storageError: 'Could not restore the last project. Try opening it from History.' }
  }
}

export function watchProjects() {
  let revision = 0
  let cursor: { updatedAt?: number } = { ...useProject.getState().opened }
  let pending = 0
  function warnBeforeClose(event: BeforeUnloadEvent) {
    event.preventDefault()
    event.returnValue = true
  }
  return useProject.subscribe((state, previous) => {
    if (state.projectId !== previous.projectId || state.opened !== previous.opened) cursor = { ...state.opened }
    // Unlock restores a snapshot. Locking and changing connection fields never write project data.
    if (!connected(state) || !connected(previous)) {
      revision++
      return
    }
    const { projectId, step, idea, key, level, targetSkills, blueprintCount, clarification: session } = state
    let write: Promise<unknown>
    if (projectId && state.selected) {
      if (state.projectId === previous.projectId && state.feedback === previous.feedback && state.messages === previous.messages &&
        state.prompts === previous.prompts && state.selected === previous.selected &&
        (step === previous.step || step < 2)) return
      const data = projectData(state)
      if (containsKey(JSON.stringify(data), key) || session?.answers.some(answer => answerContainsKey(answer, key))) {
        revision++
        update({ storageError: 'Remove the 9router key from project text before saving.' })
        return
      }
      write = saveProject({ ...data, id: projectId, updatedAt: Date.now(), step: step === 3 ? 3 : 2 }, cursor)
    } else {
      if (!previous.projectId && previous.idea === idea && previous.level === level &&
        previous.targetSkills === targetSkills && previous.blueprintCount === blueprintCount &&
        previous.clarification === session) return
      if (containsKey(idea, key) || containsKey(targetSkills, key) ||
        (session && (containsKey(JSON.stringify(session), key) || session.answers.some(answer => answerContainsKey(answer, key))))) {
        revision++
        update({ storageError: 'Remove the 9router key from the draft before saving.' })
        return
      }
      write = drafts.put({ id: 'current', idea, ...(level && { level }), ...(targetSkills && { targetSkills }),
        ...(blueprintCount !== 'Auto' && { blueprintCount }), ...(session && { clarification: session }) })
    }
    const saving = ++revision
    if (++pending === 1 && typeof window !== 'undefined') window.addEventListener('beforeunload', warnBeforeClose)
    write.then(() => {
      if (saving === revision && useProject.getState().storageError) update({ storageError: '' })
    }).catch(error => {
      if (saving === revision) update({ storageError: error?.name === 'ProjectConflict'
        ? 'Project changed or was deleted in another tab. Local changes are unsaved. Reopen from History before continuing.'
        : 'Changes could not be saved in this browser. Check available storage.' })
    }).finally(() => {
      if (--pending === 0 && typeof window !== 'undefined') window.removeEventListener('beforeunload', warnBeforeClose)
    })
  })
}
