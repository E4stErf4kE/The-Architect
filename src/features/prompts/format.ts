import { z } from '../../lib/zod'
import { RouterError } from '../../lib/llm'
import { hosting } from '../../lib/llm/scope'

// The first prompt needs to be able to state the local-only rule in AGENTS.md.
function localOnly(text: string) {
  const tasks = text
    .replace(/\b(?:ready (?:(?:for the user )?to deploy|for (?:future )?deployment)|deploy(?:ment)?[ -]ready)\b/gi, '')
    .replace(/\b(?:no|never|do not|must not|don't|without|avoid)\s+(?:(?:set up|add|configure|include|create|implement|use)\s+)?(?:any\s+)?(?:deploy(?:ment)?|host(?:ing)?)(?:\s*(?:and|or|\/)\s*(?:deploy(?:ment)?|host(?:ing)?))?\b/gi, '')
  return !hosting.test(tasks) && !/\b(?:host (?:it|on|the app)|github pages|heroku|firebase hosting)\b/i.test(tasks)
}

export const plan = z.object({
  steps: z.array(z.object({
    title: z.string().trim().min(1).max(200).regex(/^[^\r\n]+$/),
    goal: z.string().trim().min(1).max(12000),
  }).refine(step => localOnly(step.title) && localOnly(step.goal), 'Remove hosting and deployment tasks.')).min(1),
})

export type Check = { text: string, done: boolean }
export type PromptStep = z.infer<typeof plan>['steps'][number] & {
  result?: { prompt: string, checks: Check[] }
  error?: string
}

// Reject formatting instead of stripping symbols from commands, globs or paths.
const decoration = /[`\u2190-\u21ff\u2500-\u257f\u27f0-\u27ff]|\p{Extended_Pictographic}|\p{Regional_Indicator}|(?:^|\s)(?:--?>|<--?)(?=\s|$)/u
const block = /^[ \t]*(?:#{1,6}\s|[*>+•]\s|[=_*~—-]{3,}[ \t]*$|\|.*\||:?-{3,}:?[ \t]*\|)/m
const emphasis = /(?:^|\s)(\*{1,2}|_{1,2}|~~)(?=\S)[^\n]+?\1(?=\s|[.,:!?;)]|$)/

export function parseAnswer(answer: string) {
  const parts = answer.replace(/\r\n?/g, '\n').split(/^===CHECKS===$/m)
  if (parts.length !== 2 || parts[0].includes('===CHECKS===')) {
    throw new RouterError('Expected one line containing only ===CHECKS===. Regenerate this step.')
  }
  const prompt = parts[0].trim()
  if (!prompt || decoration.test(prompt) || block.test(prompt) || emphasis.test(prompt)) {
    throw new RouterError('Expected a plain text prompt without Markdown or decorations. Regenerate this step.')
  }
  const checks = parts[1].split('\n').map(line => line.trim()).filter(Boolean).map(line => ({
    text: line.replace(/^(?:[-*•]|\d+[.)])(?:\s+|$)/, '').replace(/^\[[ xX]\](?:\s+|$)/, ''),
    done: false,
  }))
  if (checks.length < 3 || checks.length > 7 || checks.some(check => !check.text || check.text.includes('===CHECKS==='))) {
    throw new RouterError('Expected 3 to 7 manual checks, one per line. Regenerate this step.')
  }
  if (!localOnly(answer)) throw new RouterError('This step includes hosting or deployment. Regenerate it for local use.')
  return { prompt, checks }
}
