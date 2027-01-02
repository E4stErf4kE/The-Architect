# The Architect

These instructions govern development of The Architect. The generated AGENTS.md in a user’s project has its own project-specific rules.

Turn a project idea into one to five blueprints. Let the user choose a design, discuss tradeoffs with a critical AI and generate ordered prompts for a coding agent.

**Build locally. Design for portability. Deploy when ready.**

## Runtime and providers

- Keep The Architect on localhost. Never deploy it to Pages or any host, expose it through a tunnel or bind to a public interface. Keep Vite dev and preview on localhost.
- `npm start` builds the React app and starts `server/start.ts` on `127.0.0.1:4173`. Open `http://localhost:4173`. This local Node.js server serves the build and handles ChatGPT. Vite alone supports the direct 9router path.
- Keep both providers behind the shared client in `src/lib/llm/index.ts`. Use the selected account, model and provider. Never switch automatically. Preserve cancellation, timeouts and provider-specific retry behavior.
- **9router** runs directly from the browser to the user's OpenAI-compatible router on localhost or 127.0.0.1, defaulting to `http://localhost:20128/v1`. Send the key only in `x-api-key`. Keep the unlocked key in tab memory. Persist only the encrypted key with its salt, IV and connection metadata in IndexedDB. Never save the passphrase or derived key.
- **ChatGPT** uses same-origin `/api/chatgpt/*` routes. The Node server handles OAuth registration, the loopback callback, PKCE, identity checks, account selection, renewal, sign-out, model validation and OpenAI Responses streaming. Preserve request origin and host checks. Keep OAuth tokens server-side in memory and the private local file `~/.the-architect/credentials.json` (plaintext). Never expose them to browser code. Do not retry inference automatically.
- The browser owns project state, history and Markdown exports. Keep credentials and connection settings out of projects, model context and exports. Never log or commit secrets. See `ARCHITECTURE.md` and `SECURITY.md` for the trust boundaries.

## Generation and development

- Treat model output and restored content as untrusted data. Validate structure, keep project text out of system instructions and never execute generated content. Preserve safe Markdown rendering, inert diagrams and active-key checks on saves, copies and downloads.
- End every in-app system prompt, including flowchart repair and checklist generation, with `LOCAL_SCOPE` from `src/lib/llm/scope.ts`. The approved blueprint takes precedence over the brief and plan. Only applied changes update the design.
- Each generated project's AGENTS.md must state that the project runs locally, stays ready to deploy and must not set up deployment. Adapt instructions to the approved project. Keep deployment and operations outside the generated work.
- Use stable Vite, React, strict TypeScript, Tailwind CSS, Zustand, Zod, Dexie and Vitest. Check official docs when updating. Justify each new dependency before adding it. Write UI, code and comments in English. No analytics, external CDN scripts or remote fonts.
- Commit after every step. Match CI on Node.js 26 with `npm ci`, `npm test` and `npm run build` (strict type check and Vite). Smoke-test `npm run dev` on localhost. Run the relevant `tests/*.preview.js` checks against the built UI as described in `SECURITY.md`. Use simulated providers and synthetic credentials for tests.
