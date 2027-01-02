import { designRows } from '../../lib/llm/architecture'
import type { Blueprint } from '../../lib/llm'
import { requirementsOf } from '../../lib/llm/requirements'

function rows(blueprint: Blueprint): Record<string, string[]> {
  return {
    Name: [blueprint.name],
    Description: [blueprint.description],
    Angle: [blueprint.angle],
    Difficulty: [blueprint.difficulty + '/5'],
    Estimate: [blueprint.estimate],
    'MVP features': blueprint.mvpFeatures,
    Requirements: requirementsOf(blueprint).map(r =>
      [r.id, 'v' + r.version, r.scope, r.category, r.ref, r.text, ...r.related ?? []].join(' · ')),
    'Optional features': blueprint.optionalFeatures,
    'Tech stack': blueprint.techStack.map(({ name, reason }) => name + ' — ' + reason),
    'Data model': blueprint.dataModel.map(({ entity, fields }) => entity + ' (' + fields.join(', ') + ')'),
    ...designRows(blueprint.architecture),
    'Skills shown': blueprint.skillsShown,
    Flowchart: blueprint.flowchart.split('\n'),
  }
}

export function Changes({ before, after }: { before: Blueprint, after: Blueprint }) {
  const proposed = rows(after)
  return <dl className="changes">
    {Object.entries(rows(before)).map(([label, old]) => {
      const next = proposed[label]
      // Trim unchanged rows at either end, preserving duplicates and changes in order.
      let start = 0
      while (start < old.length && old[start] === next[start]) start++
      if (start === old.length && start === next.length) return null
      let end = 0
      while (end < Math.min(old.length, next.length) - start && old.at(-1 - end) === next.at(-1 - end)) end++
      return <div key={label}>
        <dt>{label}</dt>
        <dd>
          {old.slice(start, old.length - end).map((text, i) =>
            <del key={i}><span className="sr-only">Removed </span>{text}</del>)}
          {next.slice(start, next.length - end).map((text, i) =>
            <ins key={i}><span className="sr-only">Added </span>{text}</ins>)}
        </dd>
      </div>
    })}
  </dl>
}
