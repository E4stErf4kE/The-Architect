import { create } from 'zustand'
import { defaultUrl, RouterError } from './lib/llm/router'
import type { Blueprint, BlueprintCount } from './lib/llm'
import type { DiscussionMessage } from './features/discuss/review'
import type { PromptStep } from './features/prompts/format'

type State = {
  step: number
  url: string
  key: string
  model: string
  idea: string
  level: string
  targetSkills: string
  blueprintCount: BlueprintCount
  options: Blueprint[]
  selected?: Blueprint
  messages: DiscussionMessage[]
  prompts: PromptStep[]
  generation?: { controller: AbortController, index?: number }
  busy: string
  error: string
}

export const downstream = { selected: undefined, messages: [], prompts: [] }
export const useProject = create<State>(() => ({
  step: 0, url: defaultUrl, key: '', model: '', idea: '', level: '', targetSkills: '', blueprintCount: 'Auto', options: [],
  ...downstream, busy: '', error: '',
}))
export const update = useProject.setState

export function lock() {
  update({ step: 0, key: '', error: '' })
}

export async function run(
  busy: string,
  action: () => Promise<Partial<State>>,
  failure = 'Could not reach 9router. Check that it is running at the configured URL and try again.',
) {
  if (useProject.getState().busy) return
  update({ busy, error: '' })
  try {
    update(await action())
  } catch (error) {
    update({ error: error instanceof RouterError ? error.message : failure })
  } finally {
    update({ busy: '' })
  }
}
