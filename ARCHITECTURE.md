# How The Architect works

The Architect is a browser app. Vite serves the page on localhost. Once the page loads, the browser manages the project, talks to 9router and creates the Markdown downloads.

```mermaid
flowchart TB
    subgraph Browser
        App["React screens and project state"]
        App <-->|Save and resume| DB[("IndexedDB")]
        App -->|Download| Files["AGENTS.md and PROMPTS.md"]
        App -->|Request| Client["9router client"]
        Client -->|Validate reply with Zod and the prompt parser| App
    end
    Client <--> Router["9router on localhost"]
    Router <--> Provider["Your configured provider"]
```

## Why there is no app backend

The browser already has everything needed to keep a draft, display a review and build text files. React draws the screens. Zustand holds the current session. Dexie reads and writes IndexedDB, the browser’s local database. Only the theme preference goes into `localStorage`. A backend would add another place to handle credentials and project text.

The only service the app calls is your 9router. The [client](src/lib/llm/router.ts) loads model IDs from `/models` and sends chat requests to `/chat/completions`. It puts the key in the `x-api-key` header and refuses redirects. Your router decides which provider receives the request. That provider can be remote, so running the app locally does not guarantee that the text stays on your machine.

## Why localhost matters

The browser checks whether 9router allows the app to send a request across ports. This preliminary request is called a preflight. 9router returns HTTP 401 for preflights from non-localhost origins. A hosted copy of the page would fail this check.

[Vite](vite.config.ts) binds both development and preview to localhost. The client accepts only `localhost` or `127.0.0.1` as the router host. The production page also restricts network connections with a Content Security Policy. Browser storage belongs to one origin, so changing the hostname or port gives you a different set of saved projects.

## How a design becomes prompts

1. **Idea** sends the brief, preferences and requested count. The app shows validated blueprints as compact cards. It loads Mermaid, the diagram renderer, only when you expand a card.
2. **Discuss** starts with the chosen blueprint. The reviewer sees the current version and up to ten recent messages. A proposal changes the design only when you click **Apply**. **Undo** restores its previous version.
3. **Finalize** sends the idea and approved blueprint to the planner. Discussion messages stay out of this request. The planner returns ordered titles and goals.
4. **Prompts** asks the writer for one step at a time. The app saves completed steps and checklist progress so it can skip them on resume. It builds `PROMPTS.md` from the results and `AGENTS.md` from a [local template](src/features/prompts/downloads.ts).

The blueprint generator, reviewer, planner and writer all end their system instructions with the same [local scope](src/lib/llm/scope.ts). For the first step, the app also gives the writer the project’s `AGENTS.md` rules. Generated projects should run locally and keep a working production build, environment-based settings and a safe `.env.example`. The rules explicitly exclude setting up deployment.

## Why PBKDF2 and AES-GCM

The app needs the original API key to authenticate requests after you unlock it. A one-way hash of the key could never supply that value. The [key module](src/lib/crypto/key.ts) uses two operations from the browser’s Web Crypto API.

- **[PBKDF2](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveKey#pbkdf2)** turns the passphrase into a 256-bit encryption key. A fresh random salt makes the result different on each save. Repeating the work 600,000 times with SHA-256 makes each passphrase guess more expensive.
- **[AES-GCM](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/encrypt#aes-gcm)** encrypts the API key and checks its integrity during decryption. Each save uses a fresh random initialization vector. A wrong passphrase or altered ciphertext causes unlocking to fail.

IndexedDB stores the salt, initialization vector and ciphertext with the readable router URL and model ID. The app saves neither the passphrase nor the derived encryption key. The unlocked API key lives in tab memory. Encryption protects the saved key, but code running in an unlocked tab can still read it. Project text and exports are unencrypted. See [Security](SECURITY.md) for the limits.

## Why validate with Zod

TypeScript checks our code before it runs. It cannot tell whether a model actually returned two blueprints or gave a difficulty of 12 out of 5. [Zod schemas](src/lib/llm/index.ts) check the data when it arrives. For an invalid structured reply, the client can ask the model to correct it once. If validation fails again, the screen reports an error.

The writer returns plain text. A [separate parser](src/features/prompts/format.ts) requires one `===CHECKS===` separator and 3–7 manual checks. The app also screens blueprints, plans and written steps for hosting and deployment instructions. A failed step can be regenerated without discarding the others.

Passing these checks does not prove that the design is sound. The app treats output as untrusted, displays prompts as text and disables raw HTML and images in reviews. It shows diagrams as inert images or falls back to source text. You review the instructions before giving them to a coding agent.
