import { z } from '../../lib/zod'
import { RouterError } from '../../lib/llm'

export const plan = z.object({
  steps: z.array(z.object({
    title: z.string().trim().min(1).max(200).regex(/^[^\r\n]+$/),
    goal: z.string().trim().min(1).max(12000),
  })).min(1),
})

export type Check = { text: string, done: boolean }
export type PromptStep = z.infer<typeof plan>['steps'][number] & {
  result?: { prompt: string, checks: Check[] }
  error?: string
}

export function parseAnswer(answer: string) {
  const parts = answer.replace(/\r\n?/g, '\n').split(/^===CHECKS===$/m)
  if (parts.length !== 2 || parts[0].includes('===CHECKS===')) {
    throw new RouterError('Expected one line containing only ===CHECKS===. Regenerate this step.')
  }
  const prompt = parts[0].trim()
  if (!prompt) throw new RouterError('The model returned an empty prompt.')
  const checks = parts[1].split('\n').map(line => line.trim()).filter(Boolean).map(line => ({
    text: line.replace(/^(?:[-*•]|\d+[.)])(?:\s+|$)/, '').replace(/^\[[ xX]\](?:\s+|$)/, ''),
    done: false,
  }))
  if (checks.length < 3 || checks.length > 7 || checks.some(check => !check.text || check.text.includes('===CHECKS==='))) {
    throw new RouterError('Expected 3 to 7 manual checks, one per line. Regenerate this step.')
  }
  return { prompt, checks }
}
