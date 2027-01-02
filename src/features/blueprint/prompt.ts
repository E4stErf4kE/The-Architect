import { architectureRules } from '../../lib/llm/architecture'
import { linkRules } from '../../lib/llm/requirements'
import type { BlueprintCount } from '../../lib/llm'
import { LOCAL_SCOPE } from '../../lib/llm/scope'
import { questionLimit, requirements, type Clarification } from './clarification'

export const FLOWCHART_RULES = 'Use valid Mermaid flowchart TD with at most 12 nodes. Put all node and edge labels in double quotes. Use short alphanumeric node IDs. Never use end as an ID. Follow this pattern for a labeled edge A["Start"] -->|"Yes (approved)"| B["Finish"]'

const analyze = `First check whether a missing or conflicting decision would materially change the design. If so, return ONLY a JSON object with a questions array INSTEAD of blueprints. Ask 1–${questionLimit} distinct, highest-impact questions in plain language, in one round. Each question has id (unique lowercase slug, start with a letter, max 32), text (max 180), type (single, multiple, boolean or text), essential and delegable (booleans), optional why (max 200). Only single and multiple require options (2–5 distinct strings, max 72 each). The app adds custom answers, delegation and skip. Never ask for credentials, personal details or secrets.
Consider goals, users, behavior, platform, roles, sign-in, data retention, offline needs, integrations, privacy, security, performance, technology, portability and explicit limits only where relevant. Skip answered questions, cosmetic details and routine implementation choices. Avoid databases or accounts for a static portfolio and cloud services for offline desktop tools. For shared apps clarify access and persistence if unclear. Do not reduce scope. If clear, even when short, return blueprints directly.`

const clarified = `Return blueprints now. Never ask another round. Apply explicit answers over conflicting parts of the idea and over assumptions. Preserve other requirements. Include a top-level conflicts array (empty if none) with one object per conflict containing id of the answer and original (exact conflicting quote from the idea, max 300). For each delegated ID include one object with id and proposal (specific assumption with reason, max 360) in an assumptions array on EACH blueprint. Leave skipped decisions open. Explain material tradeoffs. The app adds answers, assumptions and skipped questions to architecture locally. Do not duplicate these entries. Leave room for them (at most 35 other contracts and 7 other open questions).`

function blueprintPrompt(count: BlueprintCount, mode: 'adaptive' | 'direct' | 'clarified') {
  const quantity = count === 'Auto' ? '3 to 5' : 'exactly ' + count
  return String.raw`You are The Architect, a senior software architect. From the user's idea, propose ${quantity} ${count === 1 ? 'blueprint' : 'blueprints'} for the requested project. Make each approach distinct in angle. Fit the scope to the user's experience level and target skills where supplied. Preserve explicit requirements in the MVP and identify tradeoffs if they strain the scope. Prefer mature, well-documented tools. Keep names short, use one concise sentence each for the description and angle, and give only a duration for the estimate. ${FLOWCHART_RULES} Write in the same language as the user's idea. Respond with JSON only.

${mode === 'adaptive' ? analyze : mode === 'clarified' ? clarified : 'Return blueprints directly. Keep unresolved decisions explicit.'}
Use the angle and tech stack reasons to compare meaningful tradeoffs, including portability costs where relevant. Record required behavior and platform constraints in the blueprint. Keep static sites simple, preserve offline use, consider desktop packaging or CLI installation, and address authentication and data isolation for multi-user apps as appropriate. For projects without a database, describe inputs or content in the data model.
${architectureRules}
${linkRules}

Blueprint JSON shape (repeat the blueprint object for each proposal, using an integer from 1 to 5 for difficulty):
{
  ${mode === 'clarified' ? '"conflicts": [],' : ''}
  "blueprints": [{
    ${mode === 'clarified' ? '"assumptions": [],' : ''}
    "name": "Project name",
    "description": "What the project does and who it helps",
    "angle": "What makes this approach different",
    "techStack": [{"name": "Tool", "reason": "Why it fits this project"}],
    "flowchart": "flowchart TD\n  A[\"Start\"] --> B[\"Finish\"]",
    "mvpFeatures": ["Core feature"],
    "optionalFeatures": ["Later enhancement"],
    "difficulty": 3,
    "estimate": "Estimated time to build the MVP",
    "skillsShown": ["Skill demonstrated"],
    "dataModel": [{"entity": "Entity name", "fields": ["field name"]}]
  }]
}

${LOCAL_SCOPE}`
}

export function blueprintMessages(idea: string, level: string, targetSkills: string[], count: BlueprintCount = 'Auto',
  session?: Clarification | 'direct') {
  const mode = !session ? 'adaptive' : session === 'direct' ? 'direct' : 'clarified'
  const context = {
    idea: idea.trim(),
    level: level || undefined,
    targetSkills: targetSkills.length ? targetSkills : undefined,
    requirements: session && session !== 'direct' ? requirements(session) : undefined,
  }
  return [
    { role: 'system', content: blueprintPrompt(count, mode) },
    { role: 'user', content: JSON.stringify(context) },
  ] as const
}
