import { chatJSON, RouterError, type Blueprint, type BlueprintCount } from '../../lib/llm'
import { downstream, run, update, useProject } from '../../store'
import {
  answerContainsKey, clarifiedResponse, directResponse, initialResponse, readyToSubmit, submitted,
  type Clarification, type Question,
} from './clarification'
import { blueprintMessages } from './prompt'
import { checkFlowchart } from './repairFlowchart'

type Edit = { idea: string } | { level: string } | { targetSkills: string } | { blueprintCount: BlueprintCount }

// Detach before editing. The previous selection and its progress keep their own History ID.
export function editIdea(change: Edit | 'answers') {
  const { selected, clarification, busy, storageError } = useProject.getState()
  if (busy) return
  const reset = change !== 'answers' && 'idea' in change
  const notice = [
    selected && (storageError
      ? 'Some changes may be unsaved. Starting a new draft could lose them.'
      : 'This starts a new draft. Your selected design, discussion and prompts stay in History.'),
    reset && clarification && 'Changing the idea clears the current questions and answers.',
  ].filter(Boolean).join(' ')
  if (notice && !window.confirm(notice + ' Continue?')) return
  update({
    ...(change === 'answers' ? {} : change),
    clarification: reset ? undefined : clarification,
    options: [], ...downstream, error: '',
  })
}

export function generateBlueprints(action: 'generate' | 'skip' | 'direct' = 'generate') {
  const state = useProject.getState()
  const { idea, level, targetSkills, blueprintCount, clarification, options, selected } = state
  if (state.busy || !idea.trim()) return
  const skip = action === 'skip' || (!!options.length && !!clarification?.skipped)
  if (clarification && !skip && !readyToSubmit(clarification)) return
  const session = clarification && submitted(clarification, skip)
  const direct = action === 'direct' || options.length > 0 || !!selected
  const skills = targetSkills.split(',').map(skill => skill.trim()).filter(Boolean)
  const messages = blueprintMessages(idea, level, skills, blueprintCount, session ?? (direct ? 'direct' : undefined))
  const active = session && !options.length ? session : clarification
  if (active !== clarification) update({ clarification: active })
  return run(session || direct ? 'Designing blueprints…' : 'Reviewing your idea and designing blueprints…', async signal => {
    if (!session?.skipped && session?.answers.some(answer => answerContainsKey(answer, state.key))) {
      throw new RouterError('Keep the 9router API key out of your answers.')
    }
    const current = () => {
      const now = useProject.getState()
      return now.request?.signal === signal && now.idea === idea && now.clarification === active &&
        now.options === options && now.selected === selected
    }
    const data: { questions: Question[] } | { blueprints: Blueprint[], conflicts?: Clarification['conflicts'] } = session
      ? await chatJSON(messages, clarifiedResponse(blueprintCount, idea, session), { signal })
      : await chatJSON(messages, direct ? directResponse(blueprintCount) : initialResponse(blueprintCount), { signal })
    signal.throwIfAborted()
    if (!current()) return {}
    if ('questions' in data) return { clarification: { questions: data.questions, answers: [] } }
    const cards = await Promise.all(data.blueprints.map(card => checkFlowchart(card, signal)))
    signal.throwIfAborted()
    if (!current()) return {}
    return {
      options: cards, ...downstream,
      clarification: session && { ...session, conflicts: data.conflicts },
    }
  })
}
