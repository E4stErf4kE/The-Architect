# The Architect

Turn a project idea into one to five blueprints. Let the user choose a blueprint, discuss tradeoffs with a critical AI, then generate ordered prompts for a coding agent.

## Constraints

- This public GitHub project runs on each user's machine. Keep Vite on localhost. Never deploy to Pages or any host. 9router returns 401 for preflights from non-localhost origins.
- Keep the app browser-only. Call only the user's OpenAI-compatible 9router, defaulting to http://localhost:20128/v1. No app backend or other AI providers.
- Use current stable Vite, React, strict TypeScript, Tailwind CSS, Zustand, Zod, Dexie and Vitest. Check official docs when updating.
- Write UI, code and comments in English. No analytics, external CDN scripts or remote fonts.

## Working rules

- Justify each new dependency before adding it.
- Never log the API key. Keep it out of persistent storage and commits.
- Treat all AI output as untrusted. Validate its structure and render it as text. Never execute it.
- End every in-app system prompt (blueprint, reviewer, planner, writer) with `LOCAL_SCOPE` from `src/lib/llm/scope.ts`. Each generated project's AGENTS.md must state that the project runs locally, stays ready to deploy and must not set up deployment.
- Commit after every step. Verify with npm test, npm run build and npm run dev.
