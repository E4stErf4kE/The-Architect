import { blueprint as blueprintSchema, chat, chatJSON, RouterError } from '../../lib/llm'
import { LOCAL_SCOPE } from '../../lib/llm/scope'
import { update, useProject } from '../../store'
import { agentsMarkdown } from './downloads'
import { currentPlan, designRevision, maxSteps, parseChecks, parseStep, planFor, plannedStep, type PlannedStep, type PromptStep } from './format'

const planner = `Plan the ordered build steps for this blueprint. The first step sets up the project and AGENTS.md. The last step writes the README and explains the architecture and its tradeoffs in plain language. Respond with JSON only.

Return {"steps":[{"title":"one line","goal":"testable outcome","provides":"shared interface","work":{"deliverable":"concrete result","dependsOn":[],"covers":[1],"uses":[]}}]}. Use as few steps as practical, at most ${maxSteps}. Include setup and documentation for a single step.
Number steps and MVP features from 1 in array order. dependsOn lists earlier prerequisite step numbers. covers lists MVP numbers implemented or verified here. Cover every MVP. uses lists exact relevant blueprint references as strings: stack:NAME, entity:NAME, field:ENTITY.FIELD or KIND:NAME from architecture.contracts. No duplicates. Empty arrays are fine when inapplicable.
Assign each shared interface one owner. Only when needed, put exact names, paths or signatures in provides (one line, max 180 characters). Reuse them in dependent steps. Never decide open questions or replace approved names. Flag unresolved design choices for Discuss. Delegate minor details and require later steps to inspect and reuse them.
Use the approved blueprint over any conflicting details in the original idea. Preserve its stack, data flows, platform constraints and MVP scope. Check each explicit requirement against it. Flag gaps for confirmation without adding unapproved features. Keep optional features out of the MVP. Include configuration, initialization and tests in the steps that need them. In the final goal, verify the documented setup from scratch, local use, applicable builds or packaging, development assumptions and known production limitations.

${LOCAL_SCOPE}`

const manualChecks = `Give one local action and its observable expected result per line. Use distinct, achievable checks of actual behavior and relevant failure cases. Separate human observations from automated tests in the task. Where relevant test changed configuration, empty database initialization, offline use or denied access. For README verify clean setup, local use, tests and applicable builds. Never reveal secrets.`

const writer = `You write prompts for an AI coding agent. Write the prompt for the given step in English. Make it self-contained for a fresh session. Include the task, relevant approved decisions, constraints, tests and checkable acceptance criteria. Cover only this step, then tell the agent to commit and stop. Never include secrets. Write plain text without Markdown headings, emphasis, backticks, code fences, tables, emojis, arrows or decorative lines. Use numbered lines or hyphens for lists and keep symbols needed in commands, paths and code. After the prompt, write a line containing only ===CHECKS===, then 3 to 7 manual checks in the same language as the blueprint.

The approved blueprint takes precedence over the plan and idea. Keep optional features out of the MVP. Flag gaps and conflicts for Discuss, never resolve open questions yourself. Keep deployment out.
Write only stepNumber (1-based in plan.steps). If the current step has work, start with one JSON line {"step":N,"uses":[...]} using its actual number and exact work.uses, then a newline and the plain prompt. Otherwise omit the JSON line. Apply the referenced rules, prerequisite deliverables and provides exactly. Inspect AGENTS.md, ARCHITECTURE.md and actual code first. Check prerequisites, preserve working behavior, reuse existing names and interfaces, justify dependencies and distinguish delegated details. Name the deliverable, implementation actions, automated verification where applicable and observable completion criteria.
In step 1 use the supplied AGENTS.md, set up locally and preserve the approved design. In the final step require README with architecture, tradeoffs, reproducible setup, verification and limitations. Do both for one step.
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
  const { busy, selected, prompts, idea } = useProject.getState()
  const step = prompts[index]
  const result = step?.result
  if (busy || !selected || !result || result.checks.length) return

  const controller = new AbortController()
  const { signal } = controller
  update({ busy: `Generating checks for prompt ${index + 1}…`, generation: { controller, index }, error: '' })
  try {
    if (!currentPlan(prompts, selected)) throw new RouterError('Plan conflicts with this design. Return to Discuss.')
    // A saved prompt may omit constraints the user approved during review.
    const dependencies = step.work?.dependsOn.map(number => {
      const { title, work, provides } = prompts[number - 1]
      return { number, title, deliverable: work?.deliverable, provides }
    })
    const answer = await chat([
      { role: 'system', content: checksWriter },
      { role: 'user', content: JSON.stringify({
        idea, blueprint: blueprintSchema.parse(selected), dependencies,
        step: plannedStep.parse(step), prompt: result.prompt,
      }) },
    ], { signal })
    signal.throwIfAborted()
    if (useProject.getState().selected !== selected) return
    const checks = parseChecks(answer)
    if (!checks.length) throw new RouterError('Expected 3 to 7 manual checks. Try Generate checks again.')
    changeStep(index, step => ({ ...step, result: { ...result, checks }, error: undefined }))
  } catch (error) {
    if (!signal.aborted) changeStep(index, step => ({ ...step, error: message(error) }))
  } finally {
    update({ busy: '', generation: undefined })
  }
}

// Keep the full target and every planned interface. Other steps need only an outline.
function writerPlan(steps: PlannedStep[], index: number) {
  return { steps: steps.map((step, i) => {
    if (i === index) return step
    const { title, provides, goal, work } = step
    if (!work) return { title, provides, goal }
    return { title, provides, deliverable: work.deliverable }
  }) }
}

export async function generatePrompts(only?: number) {
  const { busy, selected, idea, prompts } = useProject.getState()
  if (busy || !selected || (only !== undefined && !prompts[only])) return
  const controller = new AbortController()
  const { signal } = controller
  update({ step: 3, generation: { controller }, busy: 'Planning build steps…', error: '' })
  try {
    const blueprint = blueprintSchema.parse(selected)
    if (!currentPlan(prompts, blueprint)) throw new RouterError('Plan conflicts with this design. Return to Discuss.')
    // Keep past answers and review chatter out of the model's context.
    let steps = prompts.map(step => plannedStep.parse(step))
    if (!steps.length) {
      const result = await chatJSON([
        { role: 'system', content: planner },
        { role: 'user', content: JSON.stringify({
          idea, blueprint,
        }) },
      ], planFor(blueprint), {
        signal, invalidResponse: 'The model returned an invalid response. Retry planning with complete deliverables, earlier dependencies, approved names and coverage of every MVP feature.',
      })
      signal.throwIfAborted()
      if (useProject.getState().selected !== selected) return
      steps = result.steps
      const revision = designRevision(blueprint)
      update({ prompts: steps.map(step => ({ ...step, revision })) })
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
            ...(index === 0 ? {
              agents: agentsMarkdown(blueprint), architecture: blueprint.architecture, flowchart: blueprint.flowchart,
            } : { blueprint }),
          }) },
        ], { signal })
        signal.throwIfAborted()
        if (useProject.getState().selected !== selected) return
      } catch (error) {
        if (!signal.aborted) changeStep(index, current => ({ ...current, error: message(error) }))
        return
      }
      // A malformed answer affects just this step. Continue writing the rest of the plan.
      try {
        const result = parseStep(answer, step, index)
        changeStep(index, current => ({ ...current, result, error: undefined }))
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
