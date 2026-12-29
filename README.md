# The Architect

Turn a project idea into an ordered set of prompts for a coding agent. Compare up to five blueprints, choose one, and work through the design with a critical AI reviewer.

## Run locally

Clone the repository and open a terminal in its root. Use a current Node.js LTS release with npm. Start your own 9router with at least one model configured.

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Vite. Enter your 9router key in Settings, then select a model in Idea. The default base URL is http://localhost:20128/v1. The app uses GET /models and POST /chat/completions on that local router. Choose a model that follows JSON instructions.

Keep the app on localhost. Do not deploy the build to GitHub Pages or another host. 9router rejects preflight requests from non-localhost origins with HTTP 401.

## Data and privacy

The browser sends the key and project requests directly to your local 9router. Check your router's own forwarding and retention settings before sharing sensitive information. There is no app server or analytics.

The app keeps your key, discussion, and prompts in memory. Copy the prompts before reloading. Only the idea draft is saved in this browser's IndexedDB. Clear the idea field to remove its text. Review generated prompts before using them.

## Checks

Run `npm test` for Vitest and `npm run build` for strict TypeScript checks and a production build. Tests use simulated responses and require no credentials.
