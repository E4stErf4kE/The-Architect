import { architecture } from './architecture'
import { links, trace } from './requirements'
import { z } from '../zod'
import { useProject } from '../../store'
import { complete as routerChat, containsKey, deadline, RouterError, type ChatConnection, type Message } from './router'
import { planChat, type Plan } from './chatgpt'

export { defaultUrl, endpoint, models, RouterError, type Connection, type Message } from './router'

type Settings = ChatConnection & { chatgpt?: Plan }
type ChatOptions = { connection?: Settings, signal?: AbortSignal }

function provider(connection: Settings, signal?: AbortSignal, retry = true) {
  const plan = connection.chatgpt
  if (plan) return (messages: readonly Message[]) => planChat(plan, messages, signal)
  const limit = deadline(signal)
  return (messages: readonly Message[]) => routerChat(connection, messages, limit, retry)
}

export function chat(messages: readonly Message[], { connection = useProject.getState(), signal }: ChatOptions = {}) {
  return provider(connection, signal)(messages)
}

function validate<T>(content: string, schema: z.ZodType<T>) {
  const text = content.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1')
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    const position = error instanceof SyntaxError && error.message.match(/at position \d+/)?.[0]
    return { success: false as const, error: position ? 'Invalid JSON ' + position : 'Invalid JSON syntax' }
  }
  const result = schema.safeParse(value)
  if (result.success) return result
  return { success: false as const, error: z.prettifyError(result.error).slice(0, 2000) }
}

export async function chatJSON<T>(
  messages: readonly Message[],
  schema: z.ZodType<T>,
  { connection = useProject.getState(), signal, historyLimit, retry = true, correct = retry, invalidResponse }: ChatOptions & {
    historyLimit?: number, retry?: boolean, correct?: boolean, invalidResponse?: string
  } = {},
): Promise<T> {
  // Keep the selected provider and model fixed through a possible JSON correction.
  const complete = provider(connection, signal, retry)
  let conversation = messages
  for (let attempt = 0; attempt < 2; attempt++) {
    // Keep the system prompt and count repair messages against the same history limit.
    const request = historyLimit && conversation.length > historyLimit
      ? [...conversation.filter(m => m.role === 'system'), ...conversation.filter(m => m.role !== 'system').slice(-historyLimit)]
      : conversation
    const content = await complete(request)
    const result = validate(content, schema)
    if (result.success) {
      if (containsKey(JSON.stringify(result.data) ?? '', connection.key)) break
      return result.data
    }
    if (!correct || containsKey(result.error, connection.key)) break
    conversation = [
      ...messages,
      { role: 'assistant', content },
      { role: 'user', content: 'Validation failed. ' + result.error + '\nCorrect the response and return only valid JSON.' },
    ]
  }
  throw new RouterError(invalidResponse ?? 'The model returned an invalid response. Retry or choose another model.')
}

const line = z.string().trim().min(1).max(200)
const paragraph = z.string().trim().min(1).max(12000)
export const blueprint = z.object({
  name: line,
  description: paragraph,
  angle: paragraph,
  techStack: z.array(z.object({ name: line, reason: paragraph })).min(1).max(30),
  // Mermaid handles syntax and size limits so a broken diagram can still show its source.
  flowchart: z.string().trim(),
  architecture: architecture.optional(),
  trace: trace.optional(),
  mvpFeatures: z.array(paragraph).min(1).max(30),
  optionalFeatures: z.array(paragraph).max(30),
  difficulty: z.int().min(1).max(5),
  estimate: line,
  skillsShown: z.array(line).min(1).max(30),
  dataModel: z.array(z.object({
    entity: line,
    fields: z.array(line).min(1).max(100),
  })).min(1).max(30),
})
export type Blueprint = z.infer<typeof blueprint>
export const candidate = blueprint.omit({ trace: true }).extend({ links: links.optional() })
export const blueprintCounts = ['Auto', 1, 2, 3, 4, 5] as const
export type BlueprintCount = typeof blueprintCounts[number]

export function proposalList<T extends z.ZodType>(count: BlueprintCount, card: T) {
  const [min, max] = count === 'Auto' ? [3, 5] : [count, count]
  return z.preprocess(
    items => Array.isArray(items) ? items.slice(0, max) : items,
    z.array(card).min(min).max(max),
  )
}

export function proposalsFor(count: BlueprintCount) {
  return z.object({ blueprints: proposalList(count, blueprint) })
}

export const critique = z.object({
  reply: paragraph,
  verdict: z.enum(['agree', 'caution', 'alternative']),
  impact: line,
  proposal: blueprint.nullable(),
})
export type Critique = z.infer<typeof critique>
