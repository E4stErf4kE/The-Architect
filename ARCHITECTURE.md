# How The Architect works

The Architect runs on one machine. `npm start` builds the React app with Vite and starts a [local Node server](server/start.ts) on IPv4 loopback. The browser manages the project and creates the Markdown downloads. Only the selected provider receives each AI request.

```mermaid
flowchart TB
    subgraph Browser
        App["React screens and project state"]
        App <-->|Save and resume| DB[("IndexedDB")]
        App -->|Download| Files["AGENTS.md and PROMPTS.md"]
        App -->|Request| Client["Shared chat client"]
        Client -->|Validate reply with Zod and the prompt parser| App
    end
    Client <--> Router["9router on localhost"]
    Router <--> Provider["Your configured provider"]
    Client <--> Local["Local ChatGPT routes"]
    Local <--> OpenAI["OpenAI OAuth, Models and Responses"]
    Local <--> Credentials[("Private account file")]
```

## Why there is a local server

The [open-source Sign in with ChatGPT flow](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) needs a loopback callback and protected storage for rotating credentials. Serving the built UI and the API from the same process keeps OAuth tokens out of browser JavaScript. A single process on port 4173 owns the file and serializes refreshes for each registration.

1. The [account manager](server/accounts.ts) persists an opaque host ID and starts dynamic OAuth registration. The authorization code returns to `http://127.0.0.1:4173/auth/callback`. The [OAuth module](server/auth.ts) uses PKCE and verifies state, the ID token’s signature and claims, the issued client ID and the granted scopes. Returning registrations must match the verified subject. Each browser tab explicitly selects its account using a local ID.
2. The [ChatGPT routes](server/app.ts) request the account’s [model catalog](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference). The picker shows listed display names in server order. The server checks each selected slug against the catalog for that credential set. A refresh or new sign-in requires a fresh catalog.
3. The [inference adapter](server/chatgpt.ts) maps system messages to instructions and sends the remaining history as input to the public Responses API. It follows the [preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) with streaming enabled and storage disabled. Only a completed stream yields text. Cancellation, disconnect or the 180-second deadline stops upstream work. Failed requests never trigger a ChatGPT inference retry or a fallback to another account or provider.

The [shared client](src/lib/llm/index.ts) captures the provider choice before each operation. With 9router, its [browser adapter](src/lib/llm/router.ts) calls `/models` and `/chat/completions` directly using `x-api-key`. Its original 120-second deadline and retry policy remain in place. Your router decides which provider receives the request.

React draws the screens. Zustand holds the current session. Dexie reads and writes projects in IndexedDB. Only the theme goes into `localStorage`. The local server never writes the project, model output or conversation history to disk.

## Why localhost matters

The browser checks whether 9router allows the app to send a request across ports. This preliminary request is called a preflight. 9router returns HTTP 401 for preflights from non-localhost origins. A hosted copy of the page would fail this check.

[Vite](vite.config.ts) binds both development and preview to localhost. The client accepts only `localhost` or `127.0.0.1` as the router host. The production page also restricts network connections with a Content Security Policy. Browser storage belongs to one origin, so changing the hostname or port gives you a different set of saved projects.

## How a design becomes prompts

1. **Idea** sends the brief, preferences and requested count. The app checks each flowchart with Mermaid before showing the compact cards. It draws a diagram when you expand its card.
2. **Discuss** starts with the chosen blueprint. The latest user turn contains the original idea, current approved blueprint and any new feedback as JSON. The reviewer sees up to ten non-system messages, including correction turns. The system message contains no generated project text. A proposal changes the design only when you click **Apply**. **Undo** restores its previous version.
3. **Finalize** sends the idea and approved blueprint to the planner. Discussion messages stay out of this request. The planner returns ordered titles, goals and optional shared interfaces.
4. **Prompts** asks the writer for one step at a time. The app saves completed steps and checklist progress so it can skip them on resume. It builds `PROMPTS.md` from the results and `AGENTS.md` from a [local template](src/features/prompts/downloads.ts).

When a blueprint is generated or a proposal is applied, an invalid diagram gets one repair request. Only the flowchart source and diagnostic go to the selected model. The app checks the replacement with Mermaid before using it. Opening a saved project never starts a repair. Expand **Details** to copy the source and error or click **Fix flowchart** to request another repair.

### How design decisions reach the coding agent

Both providers receive the same [development rules](src/lib/llm/scope.ts). The blueprint generator, reviewer, flowchart repair, planner, prompt writer and checklist writer end their system instructions with `LOCAL_SCOPE`. The downloaded `AGENTS.md` includes the shared `PROJECT_RULES`. The first writing request includes that exact file so the setup step can reproduce it.

- **Comparison and review** use the existing angle, tool reasons and feature fields to capture tradeoffs and constraints. A decision must be in the chosen blueprint or an applied proposal to reach the planner. Apply and Undo clear the old plan. Comments, rejected alternatives and pending proposals stay out of planning.
- **Planning** assigns each shared interface to the step that defines it. Its optional `provides` field can name a path, signature, route or configuration key in one line of up to 180 characters. Invalid hints are dropped locally. The approved design takes priority over these suggestions, the plan and the brief. The 50-step limit applies to new plans. Older plans, including those without hints, remain resumable.
- **Writing** uses one request per step. Each [writer](src/features/prompts/generate.ts) gets the brief, ordered plan and a one-based step number. The current goal appears once in full. Other goals longer than 240 characters are shortened in this request only. All interface hints stay intact. The first writer receives the approved design in the exact project AGENTS.md. Later writers receive the blueprint directly. No previous prompt bodies or checks enter the next request. Resume and single-step regeneration reuse the saved plan.
- **Setup and documentation** belong to the first and final steps respectively. A single step has both duties. The final README should explain tradeoffs, reproducible setup, local use, tests, applicable builds or packaging and known limitations.
- **Generate checks** sends the saved prompt, that step’s title, goal and optional interface, and the approved description, angle, stack, MVP features and data model. It omits the discussion, diagram and other steps.
- **Downloads** use the same local summary of the selected blueprint, including tool reasons and deferred features. AGENTS.md stays independent of the plan. PROMPTS.md adds the flowchart as inert text, goals, planned interfaces, review notes, unchanged prompt bodies and checklist progress. Neither file needs a model call.

Running locally is a requirement for development. Portability means keeping environment-specific details separate from application logic so a future move does not require a redesign. The guidance adapts to the target platform and calls for a safe `.env.example` only when environment variables are used. It excludes deployment and operations. The app validates response structure and warns about some deployment commands, but only a person reviewing the project can confirm that the implementation follows the approved design. A passing local build alone cannot establish deployment or production readiness.

## Restoring projects

The [project watcher](src/features/history/projects.ts) saves preferences with an unselected draft and still accepts older idea-only drafts. Selecting a blueprint starts a history record. A Dexie transaction writes the entire project and its draft pointer together. Approval, Undo and Continue rely on shared object references within that record. The app validates the stored shape and retains the original structured clone to preserve those references. History skips unreadable records and reports them. A broken current record falls back to its draft when available.

Only the latest write can update the save warning. A pending transaction requests a browser warning on unload. Browsers can still close before a transaction completes. Simultaneous edits in different tabs have no conflict resolution.

## Why PBKDF2 and AES-GCM

The app needs the original API key to authenticate requests after you unlock it. A one-way hash of the key could never supply that value. The [key module](src/lib/crypto/key.ts) uses two operations from the browser’s Web Crypto API.

- **[PBKDF2](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveKey#pbkdf2)** turns the passphrase into a 256-bit encryption key. A fresh random salt makes the result different on each save. Repeating the work 600,000 times with SHA-256 makes each passphrase guess more expensive.
- **[AES-GCM](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/encrypt#aes-gcm)** encrypts the API key and checks its integrity during decryption. Each save uses a fresh random initialization vector. A wrong passphrase or altered ciphertext causes unlocking to fail.

IndexedDB stores the salt, initialization vector and ciphertext with the readable router URL and model ID. The app saves neither the passphrase nor the derived encryption key. The unlocked API key lives in tab memory. Encryption protects the saved key, but code running in an unlocked tab can still read it. Project text and exports are unencrypted. See [Security](SECURITY.md) for the limits.

## Why validate with Zod

TypeScript checks our code before it runs. It cannot tell whether a model actually returned two blueprints or gave a difficulty of 12 out of 5. [Zod schemas](src/lib/llm/index.ts) check the data when it arrives. For an invalid structured reply, the client can ask the model to correct it once. If validation fails again, the screen reports an error.

The writer returns plain text. A [separate parser](src/features/prompts/format.ts) reads 3–7 manual checks after the `===CHECKS===` separator. A completed prompt without usable checks stays available and the user can request checks separately. A failed step can be regenerated without discarding the others.

The [local review](src/features/prompts/quality.ts) looks for explicit stack replacements, deferred features, some deployment instructions, missing setup or README references, omitted interface identifiers, weak verification language and repeated or generic checks. Prompt cards and PROMPTS.md derive these notes from the current data, including after restore or regeneration. They never change results, trigger retries or block progress. Most wording checks recognize English only. An absent warning gives no assurance of semantic correctness.

Passing these checks does not prove that the design is sound. The app treats output as untrusted, displays prompts as text and disables raw HTML and images in reviews. It shows diagrams as inert images or falls back to source text. You review the instructions before giving them to a coding agent.
