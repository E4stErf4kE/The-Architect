# How The Architect works

The Architect runs on one machine. `npm start` builds the React app with Vite and starts a [local Node server](server/start.ts) on IPv4 loopback. The browser manages the project and creates the Markdown downloads. Only the selected provider receives each AI request.

```mermaid
flowchart TB
    subgraph Browser
        App["React screens and project state"]
        App <-->|Save and resume| DB[("IndexedDB")]
        App -->|Download| Files["AGENTS.md, ARCHITECTURE.md and PROMPTS.md"]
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

1. **Idea** sends the brief, preferences and requested count. The first reply contains blueprints or one group of up to five questions. Answering or skipping sends one blueprint-only request. The app checks each flowchart with Mermaid before showing the compact cards. It draws a diagram when you expand its card.
2. **Discuss** starts with the chosen blueprint. The latest user turn contains the original idea, current approved blueprint and any new feedback as JSON. The reviewer sees up to ten non-system messages, including correction turns. The system message contains no generated project text. A proposal changes the design only when you click **Apply**. **Undo** restores its previous version.
3. **Finalize** sends the idea and approved blueprint to the planner. Discussion messages stay out of this request. The planner returns ordered tasks with dependencies and deliverables.
4. **Prompts** asks the writer for one step at a time. The app saves completed steps and checklist progress so it can skip them on resume. It builds all three Markdown downloads locally.

When a blueprint is generated or a proposal is applied in Discuss, an invalid diagram gets one repair request. Only the flowchart source and diagnostic go to the selected model. The app checks the replacement with Mermaid before using it. Opening a saved project never starts a repair. Expand **Details** to copy the source and error or click **Fix flowchart** to request another repair.

### Clarification and approval

[Idea generation](src/features/blueprint/generate.ts) uses the existing cancellable request and JSON correction path. The [clarification schema](src/features/blueprint/clarification.ts) validates question IDs, labels, types, options, answer membership and delegation. The original idea stays intact. The second request pairs it with each question’s ID, text and submitted value, delegation or skip. No summary request is needed.

The browser adds explicit answers as named `constraint:Answer/<id>` rules to every candidate. Each delegated ID requires one proposed `decision:Assumption/<id>` per candidate. Open questions include skipped items. Model-reported conflicts must point to an answered ID and quote the original idea. Compare the highlighted changes and proposed assumptions before choosing. The model may overlook or misinterpret a conflict.

Selection approves the candidate under the existing contract and revision rules. Review and planning use that design plus the original idea with superseded excerpts marked. Original answers remain available for comparison. Applying a change can revise or remove a rule. Undo restores the prior design. See [clarification verification](CLARIFICATION.md).

### Requirement identity and coverage

Each new blueprint carries a [requirement index](src/lib/llm/requirements.ts) pointing to its MVP, security and constraint rules, delegated assumptions, open questions and deferred features. The index keeps IDs, versions, source links, categories and related rule names. The underlying fields supply the wording. The browser allocates IDs, validates optional verbatim quotes and highlights unlinked brief text for review. Apply requires a proposal that accounts for previous IDs, including explicit removals.

The [coverage calculation](src/features/prompts/coverage.ts) resolves existing MVP numbers and exact contract names into stage assignments. Every required item needs a stage. Each linked check identifies a subset of its stage’s assignments. The two totals count distinct required items with a stage or a check respectively. Only user-recorded outcomes can change the implementation and verification labels. See [traceability and evidence](TRACEABILITY.md).

### Optional implementation feedback

The [implementation assistant](src/features/feedback/assistant.ts) runs only from Prompts. It shares the selected provider, cancellation path and structured client. Source files stay in form memory. The project stores accepted report fields, analysis and user decisions. Requirement rows display matching agent claims separately from manual outcomes. [Proposal validation](src/features/feedback/impact.ts) binds actions to the active design, plan, work, evidence count and review history.

Narrow edits approved here reuse the existing blueprint, task list and review archive. Each edit preserves stage positions. Undo for these reviews restores the previous snapshot and archives the later plan. Repair approval leaves the design unchanged. Pending steps lose current check credit and cannot be copied or exported until resolved. The existing writer generates one replacement or correction per explicit request. See [implementation feedback](IMPLEMENTATION-FEEDBACK.md) for the protocol, evidence boundaries and verification.

### How design decisions reach the coding agent

Both providers receive the same [development rules](src/lib/llm/scope.ts). The blueprint generator, reviewer, flowchart repair, planner, prompt writer and checklist writer end their system instructions with `LOCAL_SCOPE`. The downloaded `AGENTS.md` includes the shared `PROJECT_RULES`. The first writing request includes that exact file so the setup step can reproduce it.

- **Contract and authority**. The selected [blueprint](src/lib/llm/index.ts) is the approved plan for the project. Its purpose, approach, stack reasons, MVP, deferred scope and data model remain authoritative. [Optional architecture fields](src/lib/llm/architecture.ts) hold named rules for modules, interfaces, configuration, security, conventions, tests, constraints or decisions. Open questions and delegated details remain separate. The original idea provides context for detecting gaps. Only the chosen design and applied proposals supply decisions. Applying or undoing a full Discuss proposal archives the active steps under the relevant review and requires a fresh plan. Raw review prose, rejected proposals and alternatives stay out of the plan.
- **Planning**. The planner assigns each step a deliverable, earlier dependencies, MVP numbers and references such as `field:Task.title` or `interface:POST /tasks`. Numbers are one-based array positions. [Validation](src/features/prompts/format.ts) checks coverage of every MVP number and exact references. The optional `provides` line names shared implementation details for later steps. Each exact line has one owner. Malformed optional hints produce a local warning. Neither a hint nor an instruction can approve an architectural change.
- **Writing**. The [writer](src/features/prompts/generate.ts) receives the target step, one-based position and the other steps’ titles, deliverables and interfaces. Legacy steps without deliverables keep their goals. Setup receives the idea, exact AGENTS.md file and any additional technical context. When the project summary would exceed 950 characters it gets the complete blueprint alongside the short file. Tracked requests carry the assigned IDs. Later writers targeting a subset of the MVP omit the raw brief, leave nulls in unrelated MVP positions and retain the technical rules. Only targeted remediation includes previous prompt text, limited to the target step and its checks. Resume and Regenerate use the saved plan.
- **Setup and documentation**. A single step has both duties. Require a local project and instructions first. The final README should cover tradeoffs, reproducible installation and use, tests, applicable builds or packaging and known limitations.
- **Generate checks**. The checklist writer receives the same scoped design context, current task and prompt plus summaries of its declared dependencies. Missing checks can be requested independently.
- **Downloads**. [Local formatters](src/features/prompts/downloads.ts) derive AGENTS.md for behavior, ARCHITECTURE.md for approved technical detail and PROMPTS.md for ordered work, review notes and manual progress. The diagram is illustrative text. Copy adds step context and warnings to the original body. The app makes no export request.

Running locally is a requirement for development. Portability means keeping environment-specific details separate from application logic so a future move does not require a redesign. The guidance adapts to the target platform and calls for a safe `.env.example` only when environment variables are used. It excludes deployment and operations. The app validates response structure and warns about some deployment commands, but only a person reviewing the project can confirm that the implementation follows the approved design. A passing local build alone cannot establish deployment or production readiness.

## Restoring projects

The [project watcher](src/features/history/projects.ts) saves preferences and optional clarification with an unselected draft and still accepts older idea-only drafts. A damaged questionnaire falls back to the draft idea and preferences with a warning. Selecting a blueprint starts a history record. A Dexie transaction writes the entire project and its draft pointer together. Approval, Undo and Continue rely on shared object references within that record. The app validates the stored shape and retains the original structured clone to preserve those references. History skips unreadable records and reports them. A broken current record falls back to its draft when available.

New plans contain at most 50 steps. Each step carries the same design revision as the downloads. This is a short deterministic checksum of approved blueprint fields, excluding illustrative diagram repairs, estimates, difficulty and skills. It helps spot mixed snapshots and files. It provides no authentication. The saved-project validator checks the references and revision before opening a new plan. Invalid records stay in IndexedDB. Existing plans without step metadata or revision labels remain accessible, including longer plans. They carry a reminder to verify dependencies manually. The table keys and indexes are unchanged.

Only the latest write can update the save warning. A pending transaction requests a browser warning on unload. Browsers can still close before a transaction completes. The project transaction compares the saved timestamp with the opened snapshot and advances it monotonically. A conflict blocks the write and requires reopening the project. There is no automatic merge or synchronization of unselected drafts.

## Why PBKDF2 and AES-GCM

The app needs the original API key to authenticate requests after you unlock it. A one-way hash of the key could never supply that value. The [key module](src/lib/crypto/key.ts) uses two operations from the browser’s Web Crypto API.

- **[PBKDF2](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveKey#pbkdf2)** turns the passphrase into a 256-bit encryption key. A fresh random salt makes the result different on each save. Repeating the work 600,000 times with SHA-256 makes each passphrase guess more expensive.
- **[AES-GCM](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/encrypt#aes-gcm)** encrypts the API key and checks its integrity during decryption. Each save uses a fresh random initialization vector. A wrong passphrase or altered ciphertext causes unlocking to fail.

IndexedDB stores the salt, initialization vector and ciphertext with the readable router URL and model ID. The app saves neither the passphrase nor the derived encryption key. The unlocked API key lives in tab memory. Encryption protects the saved key, but code running in an unlocked tab can still read it. Project text and exports are unencrypted. See [Security](SECURITY.md) for the limits.

## Why validate with Zod

TypeScript checks our code before it runs. It cannot tell whether a model actually returned two blueprints or gave a difficulty of 12 out of 5. [Zod schemas](src/lib/llm/index.ts) check the data when it arrives. For an invalid structured reply, the client can ask the model to correct it once. If validation fails again, the screen reports an error.

For new plans the writer prefixes plain text with a single JSON line containing the step number, exact reference set and, on tracked designs, the assigned requirement IDs. The app rejects a missing header, wrong number, mismatched references or an empty body. A failed replacement leaves the last result and ticks intact. A [separate parser](src/features/prompts/format.ts) reads 3–7 checks after the `===CHECKS===` separator. Structured checks carry an action, expected result, kind and requirement IDs. Plain manual checks remain usable without mapping credit. A completed prompt without usable checks stays available and the user can request checks separately. A successful replacement archives prior ticked work and gives the new checks a fresh edition.

The [local review](src/features/prompts/quality.ts) looks for explicit stack replacements, deferred features, some deployment instructions, missing setup or README references, omitted interface identifiers, weak verification language and repeated or generic checks. Prompt cards and PROMPTS.md derive these notes from the current data, including after restore or regeneration. They never change results, trigger retries or block progress. Most wording checks recognize English only. An absent warning gives no assurance of semantic correctness.

Passing these checks does not prove that the design is sound. The app treats output as untrusted, displays prompts as text and disables raw HTML and images in reviews. It shows diagrams as inert images or falls back to source text. You review the instructions before giving them to a coding agent.
