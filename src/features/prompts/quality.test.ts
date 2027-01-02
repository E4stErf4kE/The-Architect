import { expect, it } from 'vitest'
import { promptsMarkdown } from './downloads'
import { parseAnswer } from './format'
import { reviewPrompt } from './quality'

const blueprint = {
  name: 'Notes', description: 'Write offline', angle: 'Desktop',
  techStack: [{ name: 'SQLite', reason: 'Local' }, { name: 'React', reason: 'Editor' }],
  flowchart: '', mvpFeatures: ['Save notes'], optionalFeatures: ['Cloud sync'],
  difficulty: 1, estimate: 'One day', skillsShown: ['UI'],
  dataModel: [{ entity: 'Note', fields: ['text'] }],
}
const task = { title: 'Storage', goal: 'Save a note offline' }
const verification = 'Verify that the saved note appears once after restart.'
const checks = 'Simpan catatan dan lihat judul.\nBuka ulang dan lihat catatan.\nMatikan jaringan dan lihat editor.'
const step = (prompt: string, lines = checks) => ({ ...task, result: parseAnswer(prompt + '\n===CHECKS===\n' + lines) })
const review = (prompt: string) => reviewPrompt(step(prompt + ' ' + verification), 1, 3, blueprint)

it.each([
  'Replace SQLite with PostgreSQL.',
  '1. Switch from React to Vue.',
  'Use PostgreSQL instead of SQLite.',
  'Create the project. Then migrate from SQLite to a cloud database.',
])('flags an explicit change of an approved technology in %s', prompt => {
  expect(review(prompt).notes).toEqual([expect.stringContaining('stack change')])
})

it.each([
  'Compare SQLite with PostgreSQL. Do not replace SQLite with PostgreSQL.',
  'Use SQLite instead of PostgreSQL. Replace fixtures with sample notes.',
  'Do not add cloud sync. Keep cloud sync out of the MVP.',
  'Document production limitations and never deploy the app to Vercel.',
  'Run Docker Compose and build the production package for local testing.',
  'Deploy to localhost for the test.',
])('keeps comparisons, prohibitions and local work quiet in %s', prompt => {
  expect(review(prompt)).toEqual({ deploy: false, notes: [] })
})

it('flags explicit feature expansion and deployment including instructions in the checks', () => {
  const item = step('Implement cloud sync for notes. ' + verification,
    'Deploy the app to Vercel.\nOpen the editor. Expect success.\nReplace React with Vue.')
  const report = reviewPrompt(item, 1, 3, blueprint)
  expect(report.deploy).toBe(true)
  expect(report.notes).toEqual([expect.stringContaining('stack change'), expect.stringContaining('deferred feature')])
})

it('checks both responsibilities for a one-step project and makes no judgment on missing bodies', () => {
  expect(reviewPrompt(task, 0, 1, blueprint)).toEqual({ deploy: false, notes: [] })
  const item = step('Implement it. Verify everything works.')
  expect(reviewPrompt(item, 0, 1, blueprint).notes).toEqual([
    expect.stringContaining('AGENTS.md'), expect.stringContaining('README'), expect.stringContaining('expected result'),
  ])
  expect(reviewPrompt(item, 1, 3, blueprint).notes).toEqual([expect.stringContaining('expected result')])
  expect(reviewPrompt(step('You must implement this feature.'), 1, 3, blueprint).notes)
    .toEqual([expect.stringContaining('expected result')])
  const complete = step('Create AGENTS.md. Document local setup in README.md. ' + verification + ' Commit and stop.')
  expect(reviewPrompt(complete, 0, 1, blueprint).notes).toEqual([])
})

it.each(['src/notes.ts', 'saveNote(text)', 'NOTES_PATH', 'GET /api/notes'])(
  'checks for a named planned interface such as %s without guessing from prose', provides => {
    const item = { ...step(verification), provides }
    expect(reviewPrompt(item, 1, 3, blueprint).notes).toEqual([expect.stringContaining('planned interface')])
    expect(reviewPrompt({ ...step('Use ' + provides + '. ' + verification), provides }, 1, 3, blueprint).notes).toEqual([])
    expect(reviewPrompt({ ...item, provides: 'Notes storage' }, 1, 3, blueprint).notes).toEqual([])
  },
)

it('recognizes a route even when the plan ends with punctuation', () => {
  const item = { ...step('Add GET /api/notes and verify the list.'), provides: 'Expose GET /api/notes.' }
  expect(reviewPrompt(item, 1, 3, blueprint).notes).toEqual([])
})

it.each(['Ensure everything works.\nRead the output.\nSave a note.', 'Open Notes.\n  OPEN   notes!\nRestart.', 'Test it.\nSave a note.\nRestart.', '確認する。\n確認する。\n再起動する。'])(
  'flags repetitive or generic checks and clears the warning when checks are replaced', lines => {
    const item = step(verification, lines)
    expect(reviewPrompt(item, 1, 3, blueprint).notes).toEqual([expect.stringContaining('distinct action')])
    expect(reviewPrompt(step(verification), 1, 3, blueprint).notes).toEqual([])
  },
)

it('exports review notes outside the original prompt, without changing the body, ticks or missing-check recovery', () => {
  const item = step('Replace SQLite with MySQL. Deploy the app to production.')
  item.result.checks[1].done = true
  const before = structuredClone(item)
  const markdown = promptsMarkdown([item], blueprint)
  expect(markdown).toContain('> Review the possible deployment command')
  expect(markdown).toContain('> **Review before use**')
  expect(markdown).toContain('stack change')
  expect(markdown).toContain('```text\n' + item.result.prompt + '\n```')
  expect(markdown).toContain('- [x] ' + item.result.checks[1].text)
  expect(item).toEqual(before)
  expect(reviewPrompt({ ...task, result: parseAnswer(verification) }, 1, 3, blueprint).notes).toEqual([])
})
