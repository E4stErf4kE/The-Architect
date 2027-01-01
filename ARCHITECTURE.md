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
2. **Discuss** starts with the chosen blueprint. The reviewer sees the current version and up to ten recent messages. A proposal changes the design only when you click **Apply**. **Undo** restores its previous version.
3. **Finalize** sends the idea and approved blueprint to the planner. Discussion messages stay out of this request. The planner returns ordered titles and goals.
4. **Prompts** asks the writer for one step at a time. The app saves completed steps and checklist progress so it can skip them on resume. It builds `PROMPTS.md` from the results and `AGENTS.md` from a [local template](src/features/prompts/downloads.ts).

When a blueprint is generated or a proposal is applied, an invalid diagram gets one repair request. Only the flowchart source and diagnostic go to the selected model. The app checks the replacement with Mermaid before using it. Opening a saved project never starts a repair. Expand **Details** to copy the source and error or click **Fix flowchart** to request another repair.

The blueprint generator, reviewer, flowchart repair, planner and writer all end their system instructions with the same [local scope](src/lib/llm/scope.ts). For the first step, the app also gives the writer the project’s `AGENTS.md` rules. Generated projects should run locally and keep a working production build, environment-based settings and a safe `.env.example`. The rules explicitly exclude setting up deployment.

## Why PBKDF2 and AES-GCM

The app needs the original API key to authenticate requests after you unlock it. A one-way hash of the key could never supply that value. The [key module](src/lib/crypto/key.ts) uses two operations from the browser’s Web Crypto API.

- **[PBKDF2](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveKey#pbkdf2)** turns the passphrase into a 256-bit encryption key. A fresh random salt makes the result different on each save. Repeating the work 600,000 times with SHA-256 makes each passphrase guess more expensive.
- **[AES-GCM](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/encrypt#aes-gcm)** encrypts the API key and checks its integrity during decryption. Each save uses a fresh random initialization vector. A wrong passphrase or altered ciphertext causes unlocking to fail.

IndexedDB stores the salt, initialization vector and ciphertext with the readable router URL and model ID. The app saves neither the passphrase nor the derived encryption key. The unlocked API key lives in tab memory. Encryption protects the saved key, but code running in an unlocked tab can still read it. Project text and exports are unencrypted. See [Security](SECURITY.md) for the limits.

## Why validate with Zod

TypeScript checks our code before it runs. It cannot tell whether a model actually returned two blueprints or gave a difficulty of 12 out of 5. [Zod schemas](src/lib/llm/index.ts) check the data when it arrives. For an invalid structured reply, the client can ask the model to correct it once. If validation fails again, the screen reports an error.

The writer returns plain text. A [separate parser](src/features/prompts/format.ts) reads 3–7 manual checks after the `===CHECKS===` separator. A completed prompt without usable checks stays available and the user can request checks separately. A failed step can be regenerated without discarding the others.

Passing these checks does not prove that the design is sound. The app treats output as untrusted, displays prompts as text and disables raw HTML and images in reviews. It shows diagrams as inert images or falls back to source text. You review the instructions before giving them to a coding agent.
