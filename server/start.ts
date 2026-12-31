import { homedir } from 'node:os'
import { join } from 'node:path'
import { Accounts } from './accounts.ts'
import { createApp } from './app.ts'

try {
  const server = createApp(new Accounts(join(homedir(), '.the-architect')))
  server.on('error', () => {
    console.error('Cannot start The Architect. Check that port 4173 is available.')
    process.exitCode = 1
  })
  server.listen(4173, '127.0.0.1', () => console.log('The Architect is running at http://localhost:4173'))
} catch {
  console.error('Cannot read The Architect’s local account settings. Check your profile permissions.')
  process.exitCode = 1
}
