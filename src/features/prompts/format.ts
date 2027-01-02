import { z } from '../../lib/zod'
import { RouterError } from '../../lib/llm'

// Each new step triggers a separate writer request with the plan as context.
export const maxSteps = 50
const provides = z.string().trim().min(1).max(180).regex(/^[^\r\n]+$/).optional()
export const plannedStep = z.object({
  title: z.string().trim().min(1).max(200).regex(/^[^\r\n]+$/),
  goal: z.string().trim().min(1).max(12000),
  provides,
})
export const plan = z.object({
  // Drop invalid optional hints without spending a correction on an otherwise usable plan.
  steps: z.array(plannedStep.extend({ provides: provides.catch(undefined) })).min(1).max(maxSteps),
})

export type Check = { text: string, done: boolean }
export type PlannedStep = z.infer<typeof plannedStep>
export type PromptStep = PlannedStep & {
  result?: { prompt: string, checks: Check[] }
  error?: string
}

export function parseAnswer(answer: string) {
  const [body, checklist, extra] = answer.replace(/\r\n?/g, '\n').split(/^[ \t]*===CHECKS===[ \t]*$/m)
  const prompt = body.trim()
  if (!prompt) throw new RouterError('The model returned an empty prompt.')
  // Missing or malformed checks can be requested separately.
  return { prompt, checks: checklist && extra === undefined ? parseChecks(checklist) : [] }
}

export function parseChecks(text: string): Check[] {
  const lines = text.trim().replace(/^===CHECKS===[ \t]*\r?\n/, '').split(/\r\n?|\n/).map(line => line.trim()).filter(Boolean)
  if (lines.length < 3 || lines.length > 7 || lines.some(line => line.includes('===CHECKS==='))) return []
  const checks = lines.map(line => ({
    text: line.replace(/^(?:[-*•]|\d+[.)])(?:\s+|$)/, '').replace(/^\[[ xX]\](?:\s+|$)/, ''),
    done: false,
  }))
  return checks.every(check => check.text) ? checks : []
}
