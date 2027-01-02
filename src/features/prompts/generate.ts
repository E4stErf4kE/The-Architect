import { chat, chatJSON, RouterError } from '../../lib/llm'
import { LOCAL_SCOPE } from '../../lib/llm/scope'
import { update, useProject } from '../../store'
import { agentsMarkdown } from './downloads'
import { maxSteps, parseAnswer, parseChecks, plan, plannedStep, type PlannedStep, type PromptStep } from './format'

const planner = `Plan the ordered build steps for this blueprint. The first step sets up the project and AGENTS.md. The last step writes the README and explains the architecture and its tradeoffs in plain language. Respond with JSON only.

Return {"steps":[{"title":"short single line","goal":"specific testable outcome","provides":"interface later steps reuse"}]} in dependency order. Use as few steps as practical, at most ${maxSteps}. Include both setup and documentation if there is only one step.
Give each shared interface one defining step. In provides, name the exact paths, module boundaries, signatures, routes, data fields, commands or configuration keys other steps need. Use one line up to 180 characters. Omit provides when unnecessary. Reuse those names in dependent goals. Keep goals concise and capture required data flows. Do not introduce a second stack or speculative abstractions.
Use the approved blueprint over any conflicting details in the original idea. Preserve its stack, data flows, platform constraints and MVP scope. Check each explicit requirement against it. Flag gaps for confirmation without adding unapproved features. Keep optional features out of the MVP. Include configuration, initialization and tests in the steps that need them. In the final goal, verify the documented setup from scratch, local use, applicable builds or packaging, development assumptions and known production limitations.

${LOCAL_SCOPE}`

const manualChecks = `Give one local action or command and its observable expected result per line. Check this step against the approved design. Name the actual files, settings or behaviors to test. Where relevant, vary configuration without editing application logic, check for hardcoded URLs, credentials or machine paths without revealing secrets, or test initialization and migrations on an empty test database. For the README, follow the documented installation, run, test and applicable build or packaging steps from scratch. Check development assumptions and known production limitations. Omit irrelevant checks.`

const writer = `You write prompts for an AI coding agent. Write the prompt for the given step in English. Make it self-contained for a fresh session. Include the task, relevant approved decisions, constraints, tests and checkable acceptance criteria. Cover only this step, then tell the agent to commit and stop. Never include secrets. Write plain text without Markdown headings, emphasis, backticks, code fences, tables, emojis, arrows or decorative lines. Use numbered lines or hyphens for lists and keep symbols needed in commands, paths and code. After the prompt, write a line containing only ===CHECKS===, then 3 to 7 manual checks in the same language as the blueprint.

The approved blueprint takes precedence over the plan and original idea. Use the idea for context. Flag missing requirements or conflicts for confirmation before implementation. Keep optional features out of the MVP. Carry relevant project rules into the task. Keep deployment and operations out of the task and checks.
Write only stepNumber (count from 1 in plan.steps). Include its relevant prerequisites and exact interfaces from provides. Define them once in the owning step and reuse them unchanged in later steps. Ask the agent to inspect AGENTS.md and existing code first, extend existing modules and verify integration with earlier work. Do not assume earlier tasks succeeded or implement future steps. Name the files or behaviors to change and a concrete success condition. Include a failure case where relevant.
In step 1 the supplied AGENTS.md contains the approved blueprint. Require setup and creation of that file if missing, preserving the supplied project decisions and rules. In the final step require a README explaining the architecture, tradeoffs, reproducible setup, local verification and limitations. Apply both instructions for a single step.
${manualChecks}

${LOCAL_SCOPE}`

const checksWriter = `Return only 3 to 7 manual checks for the supplied implementation prompt. Use the language of the blueprint description. The approved blueprint takes precedence over the supplied step and prompt. Do not rewrite the prompt or include a heading.
${manualChecks}

${LOCAL_SCOPE}`

function changeStep(index: number, change: (step: PromptStep) => PromptStep) {
  update(({ prompts }) => ({ prompts: prompts.map((step, i) => i === index ? change(step) : step) }))
}

export function toggleCheck(index: number, checkIndex: number) {
  changeStep(index, step => {
    if (!step.result) return step
    const checks = step.result.checks.map((check, i) => i === checkIndex ? { ...check, done: !check.done } : check)
    return { ...step, result: { ...step.result, checks } }
  })
}

function message(error: unknown) {
  return error instanceof RouterError ? error.message : 'Could not generate the prompt. Please try again.'
}

export async function generateChecks(index: number) {
  const { busy, selected, prompts } = useProject.getState()
  const step = prompts[index]
  const result = step?.result
  if (busy || !selected || !result || result.checks.length) return

  const controller = new AbortController()
  const { signal } = controller
  update({ busy: `Generating checks for prompt ${index + 1}…`, generation: { controller, index }, error: '' })
  try {
    // A saved prompt may omit constraints the user approved during review.
    const { description, angle, techStack, mvpFeatures, dataModel } = selected
    const answer = await chat([
      { role: 'system', content: checksWriter },
      { role: 'user', content: JSON.stringify({
        blueprint: { description, angle, techStack, mvpFeatures, dataModel },
        step: plannedStep.parse(step), prompt: result.prompt,
      }) },
    ], { signal })
    signal.throwIfAborted()
    const checks = parseChecks(answer)
    if (!checks.length) throw new RouterError('Expected 3 to 7 manual checks. Try Generate checks again.')
    changeStep(index, step => ({ ...step, result: { ...result, checks }, error: undefined }))
  } catch (error) {
    if (!signal.aborted) changeStep(index, step => ({ ...step, error: message(error) }))
  } finally {
    update({ busy: '', generation: undefined })
  }
}

// Always keep the current goal and shared interfaces intact. Bound repeated background prose.
function writerPlan(steps: PlannedStep[], index: number) {
  return { steps: steps.map((step, i) => i === index || step.goal.length <= 240
    ? step : { ...step, goal: step.goal.slice(0, 240) + '…' }) }
}

export async function generatePrompts(only?: number) {
  const { busy, selected: blueprint, idea, prompts } = useProject.getState()
  if (busy || !blueprint || (only !== undefined && !prompts[only])) return
  const controller = new AbortController()
  const { signal } = controller
  update({ step: 3, generation: { controller }, busy: 'Planning build steps…', error: '' })
  try {
    // Keep past answers and review chatter out of the model's context.
    let steps = prompts.map(step => plannedStep.parse(step))
    if (!steps.length) {
      const result = await chatJSON([
        { role: 'system', content: planner },
        { role: 'user', content: JSON.stringify({
          idea, blueprint,
        }) },
      ], plan, { signal })
      signal.throwIfAborted()
      steps = result.steps
      update({ prompts: steps })
    }

    for (const [index, step] of steps.entries()) {
      if (only === undefined ? prompts[index]?.result : index !== only) continue
      update({ busy: `Writing prompt ${index + 1} of ${steps.length}…`, generation: { controller, index } })
      let answer: string
      try {
        answer = await chat([
          { role: 'system', content: writer },
          { role: 'user', content: JSON.stringify({
            idea, plan: writerPlan(steps, index), stepNumber: index + 1,
            // The setup file already includes the approved design. Send it just once.
            ...(index === 0 ? { agents: agentsMarkdown(blueprint) } : { blueprint }),
          }) },
        ], { signal })
        signal.throwIfAborted()
      } catch (error) {
        if (!signal.aborted) changeStep(index, current => ({ ...current, error: message(error) }))
        return
      }
      // A malformed answer affects just this step. Continue writing the rest of the plan.
      try {
        const result = parseAnswer(answer)
        changeStep(index, () => ({ ...step, result }))
      } catch (error) {
        changeStep(index, current => ({ ...current, error: message(error) }))
      }
    }
  } catch (error) {
    if (!signal.aborted) update({ error: message(error) })
  } finally {
    update({ busy: '', generation: undefined })
  }
}
