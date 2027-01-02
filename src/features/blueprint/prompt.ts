import { architectureRules } from '../../lib/llm/architecture'
import type { BlueprintCount } from '../../lib/llm'
import { LOCAL_SCOPE } from '../../lib/llm/scope'

export const FLOWCHART_RULES = 'Use valid Mermaid flowchart TD with at most 12 nodes. Put all node and edge labels in double quotes. Use short alphanumeric node IDs. Never use end as an ID. Follow this pattern for a labeled edge A["Start"] -->|"Yes (approved)"| B["Finish"]'

function blueprintPrompt(count: BlueprintCount) {
  const quantity = count === 'Auto' ? '3 to 5' : 'exactly ' + count
  return String.raw`You are The Architect, a senior software architect. From the user's idea, propose ${quantity} ${count === 1 ? 'blueprint' : 'blueprints'} for the requested project. Make each approach distinct in angle. Fit the scope to the user's experience level and target skills where supplied. Preserve explicit requirements in the MVP and identify tradeoffs if they strain the scope. Prefer mature, well-documented tools. Keep names short, use one concise sentence each for the description and angle, and give only a duration for the estimate. ${FLOWCHART_RULES} Write in the same language as the user's idea. Respond with JSON only.

Use the angle and tech stack reasons to compare meaningful tradeoffs, including portability costs where relevant. Record required behavior and platform constraints in the blueprint. Keep static sites simple, preserve offline use, consider desktop packaging or CLI installation, and address authentication and data isolation for multi-user apps as appropriate. For projects without a database, describe inputs or content in the data model.
${architectureRules}

JSON shape (repeat the blueprint object for each proposal, using an integer from 1 to 5 for difficulty):
{
  "blueprints": [{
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

export function blueprintMessages(idea: string, level: string, targetSkills: string[], count: BlueprintCount = 'Auto') {
  const context = {
    idea: idea.trim(),
    level: level || undefined,
    targetSkills: targetSkills.length ? targetSkills : undefined,
  }
  return [
    { role: 'system', content: blueprintPrompt(count) },
    { role: 'user', content: JSON.stringify(context) },
  ] as const
}
