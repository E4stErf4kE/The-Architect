# The Architect

The Architect turns a project idea into a sequence of prompts for a coding agent. Compare designs, ask an AI reviewer to challenge your choices, then give your agent one step at a time. You decide what to build and check the results yourself.

- **Blueprints** — Choose an exact count from 1 to 5 or let **Auto** suggest 3–5. Compact cards show the approach, difficulty, estimated time and main tools. Expand a card to inspect features, the data model and a flowchart.
- **Critical discussion** — Ask about tradeoffs, apply or reject a proposed change, or undo an earlier decision. Only the approved design goes into the plan.
- **Prompts and manual checks** — Each step has an English prompt. The app asks for 3–7 checks in the blueprint’s language. Copy a single prompt or download the full sequence as Markdown.
- **History and dark mode** — Resume projects in the same browser. The theme follows your system until you toggle **Dark mode**.

Generated projects run locally and stay ready to deploy later. That means environment-based configuration, a safe `.env.example` and a working production build. Deployment and hosting are outside the scope of the generated steps. Keep The Architect itself on localhost. 9router rejects browser preflight requests from non-localhost origins.

## Requirements

- Git, [Node.js 26 LTS](https://nodejs.org/en/about/previous-releases) with npm, and a modern browser.
- [9router](https://github.com/decolua/9router) running locally with access to a chat model that follows JSON instructions. The first step below installs it.

## Quickstart

### 1. Start 9router

```sh
npm install -g 9router
9router --host 127.0.0.1
```

Open the [9router dashboard](http://localhost:20128). Change the default password, connect a provider and create a 9router API key. Keep 9router running. You’ll use this key in Settings. Leave the provider’s credentials in 9router.

### 2. Build and preview The Architect

Run these commands in a second terminal.

```sh
git clone https://github.com/Prakusyaa/The-Architect.git
cd The-Architect
npm install
npm run build
npm run preview
```

Open the **Local** URL printed by Vite, usually [http://localhost:4173](http://localhost:4173). Keep this terminal open. Use the same browser profile, hostname and port when you return so you can see your saved projects.

### 3. Try a project from Settings to Prompts

1. **Settings** — Keep `http://localhost:20128/v1` as the base URL. Paste the 9router API key. Click **Load models** and pick a model from your connected provider, or type its full ID. Click **Test connection** and wait for “Connection successful. The model responded.” Create a separate passphrase of at least eight characters and click **Save & continue**.
2. **Idea** — Enter `Aplikasi POS`, set **Blueprints** to **2** and click **Generate blueprints**. Compare the two cards. Click **Show more** for details, then **Choose** on the design you want.
3. **Discuss** — Read the initial review. Try asking “What happens if two cashiers sell the last item at the same time?” Click **Send**. If the reviewer proposes changes, choose **Apply** or **Reject**. Click **Finalize** when you’re satisfied.
4. **Prompts** — Wait for **All prompts ready**. Review the steps, from project setup through local run instructions. There should be no deployment step. Download **AGENTS.md** for the new project’s root and **PROMPTS.md** for the full plan. Use **Copy** to give your agent just the first prompt. After it finishes, run the checks under **How to check** and tick them off before continuing.

### If a step stalls

- If **Load models** works but **Test connection** fails, check the 9router key and the provider connection. Listing models can succeed even when chat requests fail.
- If you see **Generation paused**, click **Resume**. The app skips completed prompts and retries missing ones. You can also pause with **Cancel** and resume later.
- If a prompt arrives without usable checks, the app saves it and continues. Click **Generate checks** under that prompt to request just the checklist. You can copy or download the prompt without checks.
- A warning under a prompt flags a possible deployment command. Review it before using the prompt. The warning runs locally and never pauses generation or blocks downloads. **Regenerate** replaces one prompt and resets its checks.

## Screenshots

<!-- Replace each placeholder with a local image of a sample project. Exclude keys and private project data. -->

| Screen | Screenshot |
| --- | --- |
| **Idea** | *Two compact blueprint cards for Aplikasi POS* |
| **Discuss** | *A reviewer’s proposed change and the decision controls* |
| **Prompts** | *A prompt and its manual checks in dark mode* |

## Your key and project data

The app has no backend or analytics. It sends requests directly to your local 9router. Your router may forward project content to the provider you connected. Check its logging and retention settings before sharing sensitive information.

The browser derives a key from your passphrase with PBKDF2 and uses AES-GCM to encrypt the 9router API key. IndexedDB stores the encrypted API key, base URL, model ID, random salt and initialization vector. The app never saves the passphrase. The unlocked API key stays in this tab’s memory until you click **Lock**, reload or close the tab.

- Use a long, unique passphrase. A malicious extension or injected script could read the unlocked key. Revoke an exposed key in 9router.
- If you forget the passphrase, click **Delete key** on the unlock screen and reconnect. This clears the saved connection and leaves your projects intact. The key remains valid in 9router.
- Drafts, project history and Markdown downloads are **unencrypted**. Keep secrets out of ideas, discussions and prompts. Clearing site data removes the browser’s saved copy.

See [Architecture](ARCHITECTURE.md) for the design and [Security](SECURITY.md) for limitations and verification steps.

## Development

Run `npm run dev` for local development, `npm test` for Vitest and `npm run build` for strict TypeScript checks and a production build. Tests use simulated responses and need no credentials. GitHub Actions installs dependencies, tests and builds on every push.

## License

[MIT](LICENSE)
