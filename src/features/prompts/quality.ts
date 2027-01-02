import type { Blueprint } from '../../lib/llm'
import { hasDeploymentCommand } from '../../lib/llm/scope'
import type { PromptStep } from './format'

export const deploymentNote = 'Review the possible deployment command in this prompt or its checks before proceeding.'

// Only match explicit actions. Comparisons and prohibitions often mention the same tools.
const replacement = /^(?:(?:replace|switch from|migrate from) (.{1,80}?) (?:with|to) |use .{1,80}? instead of (\S+))/i
const addition = /^(?:add|implement|build|enable|include) (?:the )?(.+)/i
const deployment = /^deploy (?:(?:the |this )?(?:app(?:lication)?|project|site|service|build|website) )?to (?!localhost\b|127\.0\.0\.1\b|local\b)/i

function words(text: string) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, ' ').trim()
}

// Compare literal identifiers only. A prose-only hint has no reliable keyword test.
function missesInterface(prompt: string, provides: string) {
  const names = provides.match(/\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b|\b\w+(?=\()|\b[\w-]+\.[a-zA-Z]{1,8}\b|(?<!\w)\/[\w/:.-]+\b/g)
  return names && names.every(name => !prompt.includes(name))
}

const verification = /\b(?:verify|verification|assert|confirm|expect(?:ed)?|acceptance|returns?|shows?|displays?|produces?|pass(?:es)?|fails?|exits?)\b/i
const genericCheck = /^(?:test|test it|check|verify|run tests?|it works|looks good|(?:check|verify|ensure|make sure) (?:that )?(?:it|everything) works)$/

// Derived on demand, including for restored projects. Never reject, rewrite or retry a usable result.
export function reviewPrompt(step: PromptStep, index: number, count: number, blueprint?: Blueprint) {
  const notes: string[] = []
  if (!step.result) return { deploy: false, notes }
  const { prompt, checks } = step.result
  const texts = [prompt, ...checks.flatMap(check => check.link ? [check.text, check.link.expected] : [check.text])]
  let deploy = texts.some(hasDeploymentCommand)
  const stack = ' ' + words(blueprint?.techStack.map(tool => tool.name).join(' ') ?? '') + ' '
  const deferred = blueprint?.optionalFeatures.map(words).filter(Boolean) ?? []
  let changesStack = false
  let addsFeature = false
  for (const text of texts) {
    for (const sentence of text.split(/\n|[.!?;]\s+/)) {
      const action = sentence.trim().replace(/^(?:[-*]|\d+\))\s+/, '').replace(/^then /i, '')
      if (deployment.test(action)) deploy = true
      const change = replacement.exec(action)
      if (change && stack.includes(' ' + words(change[1] ?? change[2]) + ' ')) changesStack = true
      const added = addition.exec(action)
      if (added && deferred.length) {
        const feature = words(added[1]) + ' '
        if (deferred.some(item => feature.startsWith(item + ' '))) addsFeature = true
      }
    }
  }
  if (changesStack) notes.push('Confirm the suggested stack change against the approved design.')
  if (addsFeature) notes.push('Check whether this step brings a deferred feature into the MVP.')
  const assigned = step.result.receipt?.requirements
  if (assigned && texts.some(text => text.match(/\bREQ-\d+\b/g)?.some(id => !assigned.includes(id)))) {
    notes.push('Review references to requirement IDs outside this step’s assignment.')
  }
  if (index === 0 && !/\bAGENTS\.md\b/i.test(prompt)) notes.push('Include AGENTS.md in project setup.')
  if (index === count - 1 && !/\bREADME\b/i.test(prompt)) notes.push('Include a README with local setup and verification.')
  if (step.invalidHint) notes.push('The planner returned an unusable interface hint. Confirm shared names before implementation.')
  const identifiers = step.work?.uses.filter(ref => /^(?:config|interface|module):/.test(ref)) ?? []
  if (identifiers.some(ref => !prompt.includes(ref.slice(ref.indexOf(':') + 1)))) {
    notes.push('Compare the implementation text with the referenced module, interface or configuration names.')
  }
  if (step.provides && missesInterface(prompt, step.provides)) notes.push('Check that the prompt names the planned interface.')
  if (!verification.test(prompt) || /\b(?:verify|confirm|ensure) (?:that )?(?:it|everything) works\b/i.test(prompt)) {
    notes.push('Specify a local test and its expected result.')
  }
  // Manual checks can be in any language. Avoid requiring English outcome words.
  const actions = checks.map(check => words(check.text))
  if (new Set(actions).size !== actions.length || actions.some(action => genericCheck.test(action))) {
    notes.push('Give each manual check a distinct action and an observable result.')
  }
  return { deploy, notes }
}
