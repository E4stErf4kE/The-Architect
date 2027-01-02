# Adaptive requirements clarification

Implementation and verification against `5eafa18` · 2 January 2027

## Inspection and design

The Idea screen previously sent one request for one to five designs. Zustand held the active project. Dexie saved the current draft and started a History record on selection. Discuss already compared proposed changes, applied or rejected them and restored the previous design on Undo. The approved blueprint already contained named technical rules, delegated details and open questions. Planning checked MVP coverage and named references. Writers, manual checks, copies and three local downloads used that same design.

The update keeps those four screens and that approval model. It adds one possible response to the first blueprint request. A concise, specific idea can go straight to designs. An ambiguous idea can get a form inside Idea. No local word-count threshold, second analysis round, summarization call, provider change or deployment step is involved.

## Workflow and validation

1. **Analyze**. The prompt asks about decisions that materially change the design, including purpose, users, behavior, access, storage, offline use, platform, integration, privacy and constraints. It tells the model to skip answered and irrelevant topics and leave routine implementation choices to the coding agent. The first response must contain either questions or the requested designs.
2. **Clarify**. At most five questions appear together with the original idea. Each has a unique lowercase ID up to 32 characters, text up to 180, essential and delegable flags, and an optional explanation up to 200. Single and multiple choice require two to five distinct options up to 72 characters each. Boolean and free-text questions take no option list. The app supplies Yes and No, custom answers up to 360 characters, permitted delegation and explicit skip controls.
3. **Consolidate**. The original idea stays in `Project.idea`. A compact projection of the validated session pairs each question ID and text with its answer, delegation or skip. It excludes unused alternatives, explanations and unused draft answers. Each essential question needs an explicit action to continue with answers. Unanswered optional questions stay open. Skip clarification ignores all answers, including any partially entered text.
4. **Compare**. The blueprint-only reply must report conflicts for explicit answers, using an empty list when none are found. Each reported conflict must cite an answered ID and a verbatim excerpt of the idea. The form explains answer precedence and the comparison shows reported changes beside the designs. Each delegated ID requires one proposed assumption per candidate. The user can inspect the proposed choices before accepting a design.
5. **Approve**. The app adds exact answer text to each candidate as a named constraint such as `constraint:Answer/users`. A proposed choice becomes a decision such as `decision:Assumption/device`. The app reserves those prefixes during generation. Skipped questions go into the existing open questions list. Zod validates the resulting blueprint again, including the contract limits. Choosing approves that candidate. An assumption remains labeled by its origin.
6. **Review and build**. Review, planning, setup, subsequent writers and manual checks use the current approved design. The original idea is accompanied by any superseded excerpts. The questionnaire stays out of those requests. A proposal can change a rule only through Apply. The change list shows removals, and Undo restores the prior contract. The existing revision and reference checks cover the new rules. Diagram repair still sees only the source and diagnostic.
7. **Export**. ARCHITECTURE.md contains the complete approved contract and open questions. Short clarification rules also appear in AGENTS.md, PROMPTS.md and individual copies. Above 600 characters those summaries point to ARCHITECTURE.md. Setup still receives all technical fields alongside the exact AGENTS.md. Export remains local and uses the existing credential checks and literal Markdown handling.

## Persistence, recovery and safety

The optional `clarification` field holds questions, answers, a whole-form skip flag when used and reported conflicts. Refined requirements are derived from this data before selection. The approved design supplies them after selection. There is no stored AI rewrite of the idea. Dexie remains at version 3 with unchanged tables, keys and indexes. No destructive migration or request on restore is needed.

The watcher saves drafts during entry, including unfinished custom text. Reopening an unchanged idea preserves answers. Changing the idea requires confirmation when questions exist and clears them. Editing answers after selection asks before starting a new draft. Previously saved projects retain their ID, discussion, prompts and checkmarks in History. Before selection the draft persists without the generated cards, as before. A reload can require generating cards again. Previously skipped answers can still be edited locally.

The reader checks types, distinct IDs, option membership, delegation permission and conflict references. A damaged questionnaire falls back to the draft text and preferences with a warning. Unreadable History records remain stored. Legacy projects can continue without a questionnaire. The shared client permits one JSON correction. Provider failures follow the existing transport behavior. Cancellation or a superseded result cannot publish new cards to a replacement draft. Users can retry, or bypass analysis after an initial error.

The inputs stay in user messages. All system prompts end with LOCAL_SCOPE. Form labels render as React text. Screening checks the active key, including escaped answer values. An English filter rejects some requests for sensitive data. Browser drafts and History remain unencrypted. A model can phrase unsafe questions in ways the filter misses. Review questions before answering and never include credentials.

## Change inventory

| Files | Purpose |
| --- | --- |
| `src/features/blueprint/clarification.ts`, `generate.ts`, `prompt.ts` | Validate and consolidate the session, choose the response schema, control editing and integrate with the existing cancellable request. |
| `src/features/blueprint/Idea.tsx`, `ClarificationForm.tsx`, `BlueprintCard.tsx`, `idea.css` | Show the adaptive form, comparison summary, assumptions, conflicts, edit controls, errors and cancellation. |
| `src/lib/llm/index.ts` | Share count validation and surplus trimming between ordinary and clarified cards. Both transports are unchanged. |
| `src/store.ts`, `src/lib/db/index.ts`, `src/features/history/projects.ts` | Keep optional state in the project and draft, validate restore and preserve shared blueprint identities. |
| `src/features/discuss/Discuss.tsx`, `review.ts` | Show original answers as history and keep approved decisions in review and retry context. |
| `src/features/prompts/generate.ts`, `downloads.ts` | Mark superseded text during planning, writing and checks. Summarize approved rules in local files and copies. |
| `src/features/blueprint/clarification.test.tsx`, `generate.test.ts`, `src/features/history/projects.test.ts`, `tests/clarification.preview.js` | Cover validation, both adapters, workflow, persistence, safety, cancellation and real browser controls. |
| `README.md`, `ARCHITECTURE.md`, `SECURITY.md`, `CLARIFICATION.md` | Explain usage, authority, local data handling, repeatable verification and remaining risks. |

## Request cost and measured evidence

One successful request produces designs for a clear brief. A questionnaire followed by answers or skip takes two successful requests. JSON correction, diagram repair, 9router transport retries and user-requested retries can add calls. No inference is needed for draft saves, contract assembly or exports.

With `ARCHITECT_METRICS=1`, the eight existing simulated workflows retained seven requests each for each adapter. For one adapter the total input message content grew from [240,351](PROMPT-QUALITY.md) to 249,559 UTF-16 code units, about 3.8%. The increase was 1,151 per initial request. The separate clarified task manager fixture measured 4,886 for analysis and 4,706 for blueprint generation. Its six calls including review, planning, one writer and requested checks totaled 27,499 on each adapter. The workloads have different step counts. These are measured string lengths. No tokenizer, response costs, latency, billing or live model performance was measured.

## Verification

- Windows, Node.js 26.14.0 and npm 12.2.3. Clean baseline passed 278 tests. Final `npm ci`, `npm test` and `npm run build` passed, including 300 tests in 14 files, strict TypeScript and Vite. No lint script is configured. No dependencies changed.
- `npm audit` reported zero known vulnerabilities. `npm audit signatures` verified 207 signatures and 82 attestations. Gitleaks was unavailable on PATH.
- The 16 original controlled provider scenarios and 13 new generation cases passed. They cover a static portfolio, offline notes, full-stack tasks, a multi-user application, desktop editing and a CLI among other fixtures. Both adapters were simulated. These tests exercise request shape, propagation and recovery with prescribed replies.
- `npm run dev` on localhost port 5297 returned HTTP 200 for the page, entry module and form. The built localhost preview on port 4297 included CSP. All six [Edge checks](SECURITY.md) passed there. The new script checks 320 px width, literal labels, key handling, IndexedDB reload, editing, cancellation, provider failure, retry, conflicts, skip and preservation of a completed check after branching. Desktop light and narrow dark screenshots were inspected.
- An existing listener occupied port 4173. It was left alone. The same production `createApp` handler was started on an ephemeral IPv4 loopback port with an empty simulated account catalog. HTML, CSP, frame protection, the empty catalog and rejection of a request missing required headers passed. All six Edge checks passed again against this handler after the clean build. The temporary servers and browser session were closed.

## Limits and traceability

No live provider, OAuth sign-in, paid inference, deployed environment or hosted CI was used. Simulated replies cannot establish question relevance, complete conflict detection, accurate estimates or semantic consistency of generated prose. A human still needs to compare requirements, design and verification steps. The existing browser storage limits apply, including interrupted writes and concurrent editing in different tabs.

For future traceability, scope each question ID to its project and analysis session. Link the approved rule and design revision to existing plan references, numbered MVP coverage and checks. Preserve explicit links through Apply and Undo, recording replacements or removals. Track actual verification evidence separately from an AI suggestion or a manual tick. IDs alone do not establish semantic equivalence across separate analyses.
