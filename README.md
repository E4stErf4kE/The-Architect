# The Architect

Turn a project idea into an ordered set of prompts for a coding agent. Compare up to five blueprints, choose one, and work through the design with a critical AI reviewer.

## Run locally

Clone the repository and open a terminal in its root. Use a current Node.js LTS release with npm. Start your own 9router with at least one model configured.

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Vite. In Settings, enter an API key created in the 9router dashboard. The base URL defaults to http://localhost:20128/v1 and accepts only localhost or 127.0.0.1. Click **Load models** to search the list or type a model ID directly. Choose a model that follows JSON instructions.

Click **Test connection** to send a short chat request with the current settings. Loading the model list alone cannot verify your key or the provider connection. The test does not save anything or require a passphrase. To save the connection, create a passphrase of at least eight characters and click **Save & continue**.

On **Idea**, describe a project in your preferred language. Optionally choose an experience level and select skills or enter your own, separated by commas. Click **Generate blueprints** to compare up to five approaches. If a flowchart cannot be drawn, the card shows its Mermaid source. Click **Choose blueprint** to start the design review.

In **Discuss**, apply or reject proposed changes. Only the approved blueprint goes into the plan. Click **Finalize** to open **Prompts**. The planner outlines the steps, then the writer generates one English prompt at a time. **Cancel** pauses generation. **Resume** skips finished prompts. **Regenerate** replaces a single prompt and resets its checks only when the replacement is valid.

Review each prompt before using it. **Copy** sends only the prompt to your clipboard. Run the checks under **How to check** after each step and tick them as you go. **PROMPTS.md** contains the complete sequence and checklists. **AGENTS.md** comes from a local template and needs no model request.

Keep the app on localhost. Do not deploy the build to GitHub Pages or another host. 9router rejects preflight requests from non-localhost origins with HTTP 401.

## Data and privacy

The browser sends the key and project requests directly to your local 9router. Check your router's own forwarding and retention settings before sharing sensitive information. There is no app server or analytics.

Settings saves only the base URL, model ID, random salt, IV and encrypted API key in IndexedDB. The browser derives an AES-GCM key from your passphrase using PBKDF2-SHA256 with 600,000 iterations. The app keeps the unlocked API key in memory for this tab. Click **Lock** or reload to require the passphrase again.

If you forget your passphrase, use **Delete key** on the unlock screen to clear the saved connection and start over. This leaves your idea draft intact and does not revoke the key in 9router.

The app saves your idea draft in IndexedDB. Choosing a blueprint starts a project in **History**, including the brief, preferences, blueprint options, discussion, plan, prompts and checklists. Unlock after a reload to continue the last project. Use **History** to open or delete a project, or start a new one. These records stay in this browser profile at the same localhost address and port. Project text is unencrypted. Keep secrets out of your notes and messages.

## Checks

Run `npm test` for Vitest and `npm run build` for strict TypeScript checks and a production build. Tests use simulated responses and require no credentials.
