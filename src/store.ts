import { create } from 'zustand'
import { defaultUrl, RouterError } from './lib/llm/router'
import type { Blueprint, BlueprintCount } from './lib/llm'
import type { Plan } from './lib/llm/chatgpt'
import type { DiscussionMessage } from './features/discuss/review'
import type { PromptStep } from './features/prompts/format'
import type { Clarification } from './features/blueprint/clarification'

export type Project = {
  idea: string
  clarification?: Clarification
  level: string
  targetSkills: string
  blueprintCount: BlueprintCount
  options: Blueprint[]
  selected?: Blueprint
  messages: DiscussionMessage[]
  prompts: PromptStep[]
}

type State = Project & {
  projectId?: string
  step: number
  url: string
  key: string
  model: string
  chatgpt?: Plan
  request?: AbortController
  generation?: { controller: AbortController, index?: number }
  busy: string
  error: string
  storageError: string
}

export const downstream = { projectId: undefined, selected: undefined, messages: [], prompts: [] }
export const blankProject = {
  idea: '', clarification: undefined, level: '', targetSkills: '', blueprintCount: 'Auto' as const, options: [], ...downstream,
}
export const useProject = create<State>(() => ({
  step: 0, url: defaultUrl, key: '', model: '', ...blankProject, busy: '', error: '', storageError: '',
}))
export const update = useProject.setState

export function connected(state: State) {
  return !!(state.key || state.chatgpt)
}

export function lock() {
  update({ step: 0, key: '', chatgpt: undefined, error: '' })
}

export async function run(
  busy: string,
  action: (signal: AbortSignal) => Promise<Partial<State>>,
  failure = 'Could not complete this request. Check the connection in Settings.',
) {
  const { step, busy: pending } = useProject.getState()
  if (pending) return
  const controller = new AbortController()
  update({ busy, error: '', request: step === 1 || step === 2 ? controller : undefined })
  try {
    const result = await action(controller.signal)
    if (!controller.signal.aborted) update(result)
  } catch (error) {
    if (!controller.signal.aborted) update({ error: error instanceof RouterError ? error.message : failure })
  } finally {
    update({ busy: '', request: undefined })
  }
}
