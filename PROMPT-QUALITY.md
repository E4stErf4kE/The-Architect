# Architecture and prompt quality verification

2 January 2027 · Windows · Node.js 26.14.0 · npm 12.2.3 · Playwright CLI 0.1.26 with Edge

## Executive summary

The selected blueprint now gives planning, writing, recovery and three local Markdown files one approved design. The planner must account for every numbered MVP feature. Writers must return the expected stage and exact contract references. The app checks these facts, flags some prose issues for review and keeps a previously successful result if a replacement fails. The user still evaluates the instructions and resulting software.

The starting revision `0c4502e` passed 220 tests. The revised workflow passed **278 tests in 12 files**, strict type checking, a production build and five browser scripts. All 16 controlled scenarios used seven simulated requests each. No application was generated or deployed. No real provider credentials, sign-in, model calls or paid usage were requested.

## Findings and disposition

| Concern | Baseline evidence and cause | Status |
| --- | --- | --- |
| A · Contributor instructions | Root AGENTS.md prescribed browser-only 9router and prohibited persistent keys. The code already served the build and ChatGPT routes on Node, stored server-side OAuth grants and allowed an encrypted router key in IndexedDB. | **Resolved and verified** against README, SECURITY, ARCHITECTURE, provider source, CI, the new documentation test and loopback checks. |
| B · Consistency | Plan order and full blueprint context already existed. A title and goal alone gave independent writers no dependable handoff or reference checks. Apply and Undo already invalidated steps. | **Resolved but partially verified**. Approved names, dependencies, revision checks and recovery passed fixtures. A valid header can accompany contradictory prose. Live adherence remains unmeasured. |
| C · Project-specific files | A single generic AGENTS.md constant and a prompt-body/checklist export omitted design detail. No separate architecture download or archive existed. | **Resolved and verified** for deterministic rendering, revision alignment, large and legacy designs, Markdown containment, real browser downloads and tested credential cases. Unrecognized secrets are a residual risk. |
| D · Validation | Zod validated titles and goals. The writer parser required a nonempty body, separated optional checks and warned on a few deployment commands. None of these checks established semantic quality. | **Resolved but partially verified**. Negative structural and reference tests, advisory checks and bounded recovery passed. Human review remains necessary for meaning, feasibility and completeness. |

### Integration and file inventory

The original checkout was clean. Six local commits arrived on main while work was in progress. I used an isolated worktree, incorporated those commits without rewriting them and reconciled overlapping writer edits there. The runtime and test evidence covers the integrated result. In particular `faa586d` corrected the original provider policy, `1d77277` introduced interface hints, `3b91483` added project summaries, `44d47c3` added local review, and `d727172` and `a7512df` refined writing and documentation. The changes below are relative to the original starting point.

| Files | Reason |
| --- | --- |
| `AGENTS.md`, `README.md`, `ARCHITECTURE.md`, `SECURITY.md`, `AUDIT.md` | Separate contributor and generated rules, explain both providers, approval, recovery, limitations and file responsibilities, and retain historical audit context. This report is new. |
| New `src/lib/llm/architecture.ts`, updated `index.ts` and `scope.ts` in that directory | Optional reviewed fields, shared schema and language, shorter local rules and a fixed plan failure message. |
| `src/features/blueprint/{prompt.ts,BlueprintCard.tsx,blueprint.test.tsx}`, `src/features/discuss/{review.ts,Changes.tsx,review.test.tsx}` | Propose, display, compare, apply and undo named decisions, questions and delegated details. |
| `src/features/prompts/{format.ts,generate.ts}`, `src/features/history/projects.ts` | Validate dependencies and coverage, propagate interfaces, check revisions, retain legacy snapshots and isolate stale responses. |
| `src/features/prompts/{downloads.ts,Prompts.tsx,prompts.css}`, new `quality.ts` | Generate project artifacts and contextual copies, expose deliverables, show nonblocking review notes and check exports for possible secrets. |
| New `src/features/prompts/{contracts.test.ts,quality.test.ts}`, updated `prompts.test.tsx`, `scenarios.test.ts`, `src/lib/llm/chatgpt.test.ts` | Exercise valid and deliberately inconsistent data, recovery, context size, local warnings and both adapters. |
| `tests/{chatgpt,recovery,security}.preview.js` | Exercise the new response format, narrow layout, regeneration, IndexedDB, clipboard payload and all three filenames. |

No files removed. The manifests, lockfile, database indexes, CI workflow, server and provider transports are unchanged. No new dependency, service, deployment step or mandatory model request was introduced.

## Architecture, validation and recovery

1. **Approval** uses the existing choice, applied proposal and Undo paths in `BlueprintCard.tsx` and `discuss/review.ts`. The brief stays in user data to identify omissions. The reviewer must put decisions and reasons in the updated blueprint. Pending and rejected alternatives, raw discussion and prior writer bodies carry no authority. An original requirement omitted from the chosen design still needs human reconciliation.
2. **Contract** extends the blueprint with optional named rules, open questions and delegated details in `src/lib/llm/architecture.ts:9`. A static portfolio can use content and links as its data model. No database, API or environment is inferred. Technical rules only appear when supplied. Decisions belong in Discuss. The planner can propose a shared implementation detail in `provides`, but that suggestion never becomes an approved architectural decision.
3. **Structural checks** in `format.ts:15–105` enforce one to 50 new steps, titles, goals, deliverables and typed arrays. One-based positions are the identifiers. Dependencies must precede the current step, which excludes cycles. Numbers must be unique within each list. All MVP positions must be covered. Exact duplicate interface ownership fails validation. An unusable optional hint is omitted with a warning. The allowed reference set comes from stack names, entities, fields and named rules. A writer’s single JSON header must match its target number and reference set. Only the body and parsed checks become its result. Missing or malformed checks remain independently recoverable.
4. **Propagation** in `generate.ts:56–159` sends the complete current task plus other steps’ titles, deliverables and interface lines. It excludes earlier responses. Initial setup receives the actual project instructions plus technical context. If the summary would omit long fields, setup also receives the complete blueprint. Check regeneration uses the brief, blueprint, saved prompt and declared prerequisite summaries. Legacy plans use their existing goals. The approved decision is never reconstructed from an earlier model answer.
5. **Recovery** reuses the planner’s one JSON correction. Provider errors pause the loop. A malformed writer response fails only that step and does not trigger a paid automatic rewrite. Resume skips completed bodies. Regenerate targets one step, preserves the old result on failure and resets its checks on success. Cancellation and stale controller checks protect replacement work. This is independent of the router transport’s existing bounded retries and ChatGPT’s lack of inference retries.
6. **Storage** keeps the Dexie v3 layout and structured-clone references. New step metadata includes a short deterministic design checksum. It excludes presentation metadata and syntax-only diagram repairs. This comparison label can collide and is unsuitable for authentication. The reader checks metadata, references and revisions before restoring. Malformed snapshots remain in IndexedDB and follow the existing history warning and draft fallback. Older projects without metadata remain resumable, including plans over the current generation cap. Their prose has no historical reference proof.
7. **Artifacts** in `downloads.ts:41–193` derive on demand from the selection. AGENTS.md supplies behavior and a short project summary. ARCHITECTURE.md describes the approved plan, including optional contracts, questions and delegated details. PROMPTS.md contains ordered tasks, dependencies, warnings, unchanged bodies and manual progress. Only the complete sequence requires every body. Copy prepends local scope, purpose, stack, goal, prerequisite handoffs, applicable rules and warnings. Files downloaded earlier cannot update automatically. Check revision labels and replace old copies.
8. **Quality review** in `quality.ts:26` flags specific stack replacement, deferred feature and deployment wording, missing named details, setup or README references, weak verification and repeated checks. Warnings never prove a violation, modify prose or initiate retries. A comparison, legitimate abbreviation or translated check may be flagged. Contradictions phrased differently, inaccurate coverage declarations and unrelated work can pass. Check each requirement against real behavior, verify names against source, test failure paths, and distinguish commands that ran from human observations still outstanding.

## Controlled output evaluation

The baseline and final runs used the same eight brief, stack, entity, decision and manual-check fixtures in `src/features/prompts/scenarios.test.ts`. The revised fixtures add required planner metadata and writer headers. Each case passed using both 9router and ChatGPT browser adapters with simulated responses. Each exercised two alternatives, a review, Apply, planning, three ordered writers, a structured-clone restore, resume without repeating completed work, one requested checklist and a manual tick. Both adapters received equivalent model messages. The numbers below are measured sums of message content lengths for **one** adapter, in JavaScript UTF-16 code units. They exclude response length, transport, model overhead and provider billing.

| Case | Before | After | Approved scope, handoff and observable fixture checks | Evaluation boundary |
| --- | ---: | ---: | --- | --- |
| Static portfolio | 30,830 | 29,698 | Relative HTML/CSS assets, Project links, three offline cards, visible keyboard focus and moving the folder | No server or build requested. Actual accessibility needs a browser audit. |
| Offline notes | 30,967 | 29,727 | IndexedDB Note, cached shell, save while disconnected, restart and a clean profile | No sync added. Eviction and upgrades remain unspecified. |
| Full-stack tasks | 31,642 | 30,384 | React, Node, SQLite Task, empty migration, invalid title returns 400, persistence after restart | Configurable service and database. Migration correctness requires execution. |
| E-commerce | 31,572 | 30,397 | Django and PostgreSQL Order, fake payment, duplicate checkout, racing orders and decline without stock loss | No real payments. Transaction and failure behavior require implementation tests. |
| Multi-user SaaS | 31,503 | 30,286 | Rails and PostgreSQL Document, two teams, member success, cross-team denial and signed-out write | Negative authorization expectations survive. No isolation guarantee. |
| Desktop | 30,892 | 29,740 | Rust and egui Document, pinned toolchain, offline launch, paths with spaces and cancelled save | Local package is relevant. No Windows binary was built. |
| CLI | 31,366 | 30,068 | Python standard library Row, CSV to JSON, stdout, nonzero exit, stderr and changing working directory | No services added. Encoding and dialect need specification. |
| API only | 31,315 | 30,051 | Go HTTP Item, bearer authorization, 401 and 200, changed port and credential-free logging | No frontend added. Actual authentication and logs require review. |

For every row, assertions compare the approved purpose, stack, entity and applied requirement across setup, architecture, the combined sequence and the individually copied implementation step. They also check the dependency handoff into the README step, the absence of invented contract sections, excluded alternatives and review chatter, local scope, exact authored action/outcome checks and tick fidelity. The short simulated bodies test propagation. They are incomplete as standalone specifications. The tasks case in `contracts.test.ts` separately exercises named modules, API, configuration, tenant rules and open questions, invalid references, correction and recovery. The tests do not measure model creativity, real code generation, successful setup or deployed performance.

**Context cost.** The totals fell from 250,087 to 240,351 input characters across the eight cases, about 3.9%. Intermediate, longer instructions reached roughly 35–36 thousand per case. The final system text is shorter. The setup file intentionally repeats shared rules once so it matches the actual download. The model now returns more structured metadata. Long contracts will increase input size. For a 20-step plan with 600-character goals, replacing the 19 other goals with 80-character deliverables saves about 9,880 characters per writer in that portion of the request alone. This is an estimate excluding identifiers, interfaces and JSON syntax. Repeating the outline still scales quadratically across equal-size plans. No tokenizer, cost, provider latency or success-rate measurement was performed.

## Verification ledger

| Command or procedure | Actual result |
| --- | --- |
| `git status --short --branch`, `git ls-files`, `git log`, `git show`, `git grep`, targeted and cumulative `git diff` | Inspected code, documentation, changes, historical constraints and execution paths. One writer merge overlap was reconciled on the isolated branch and retested. |
| Baseline `npm test`, `npm run build` | 220/220 in ten files, strict TypeScript and Vite passed. No baseline test failure. |
| `npm ci --prefer-offline --no-fund` in the fresh worktree | 201 installed, 208 audited, zero vulnerabilities. Same lockfile throughout. |
| Repeated `npm test`, `node_modules\.bin\tsc.cmd --noEmit`, `npm run build` | Final 278/278 in 12 files, type check and production build passed. During test editing, a missing test import caused a 276/277 run. Restoring the import fixed it. The final extra test covers “Ensure everything works.” |
| `$env:ARCHITECT_METRICS='1'` then `npm test -- src/features/prompts/scenarios.test.ts --reporter=verbose --silent=false` | 16/16. Baseline used the same temporary length counter. The current counter prints only synthetic fixture names and lengths when requested. |
| `npm run dev -- --port 5296 --strictPort`, `npm run preview -- --port 4296 --strictPort` | Both served localhost HTTP 200. Dev served the entry module. Preview contained CSP. Test processes were stopped after inspection. |
| Production HTTP smoke via `node --input-type=module` | Imported `createApp` with temporary Accounts on 127.0.0.1 port 52484. HTML, three entry assets, CSP, frame header, empty accounts with request checks, 403 without checks and source path 404 passed. |
| `npm start` with isolated USERPROFILE | Initially occupied. Left the listener alone. When the port became free, the short PowerShell probe timed out and a follow-up after shutdown was refused. Retried with the server’s ready signal and Node fetch. HTML 200, CSP, frame protection and empty accounts passed on localhost port 4173. |
| `playwright-cli -s=designverify open http://localhost:4296/ --browser=msedge`, `playwright-cli -s=designverify run-code --filename=tests/<name>.preview.js`, then `playwright-cli -s=designverify close` | Two passes of recovery, chatgpt, security, flowchart and dropdown. Real downloads, a captured clipboard call, simulated provider traffic, actual IndexedDB, narrow layout, theme, diagrams and regeneration passed. Edge logged a verbose form-structure suggestion on Settings. The same five scripts passed again with npm start on localhost port 4173. |
| `npm ls --depth=0`, `npm audit --fetch-retries=0`, `npm audit signatures --fetch-retries=0` | Passed. Zero known vulnerabilities, 207 registry signatures and 82 attestations verified. |
| `gitleaks git --redact=100 --log-opts="--all --full-history" .`, `git log --all --format=%B \| gitleaks stdin --redact=100` | Both passed. Verified the local 8.30.1 executable against the archive and published checksum. No matches in the scanned commits or messages. |
| `git diff --check 0c4502e`, `git fsck --no-dangling` | Passed. Git printed normal Windows line-ending notices. |

## Security, remaining risk and acceptance

The browser still owns projects and downloads. Only the selected provider receives model requests. The browser uses an encrypted stored 9router key and a tab-local unlocked key. ChatGPT credentials remain server-side in the private local plaintext file. The new fields never need connection settings. All six system instructions retain LOCAL_SCOPE. Fenced data, escaped labels, inert React output, provider checks and the existing CSP remain in effect. An agent may still obey malicious text inside a fenced block. Review copied instructions and commands before use.

Copy and download check the current key and common credential patterns. Examples and placeholders can look like secrets. Encodings, partial values or unrelated credentials can evade detection. Project storage and files remain readable. Keep secrets out of input. These checks cannot certify an artifact secret-free. Existing concurrent-tab overwrite risk and possible interruption before an IndexedDB write finishes remain. Use one editing tab. The current screenshots predate the third download button.

| User acceptance criteria | Assessment |
| --- | --- |
| 1–3 | Verified locally for repository rules, canonical approval and propagation. |
| 4 | Structured references and dependencies verified. Prose consistency across arbitrary live responses remains unverified. |
| 5–7 | Verified in controlled files and real browser downloads, including revision matching, project-specific guidance and differentiated responsibilities. |
| 8–10 | Verified for covered schema, reference and warning cases, saved-project compatibility and bounded recovery. Semantic correctness requires judgment. |
| 11 | Both simulated browser integrations and mocked server tests passed. No real OAuth, 9router inference or paid ChatGPT usage was authorized. |
| 12–13 | Existing regression and security suites passed. No new dependencies, provider, deployment, service or approval stage. Security review is bounded by tested inputs. |
| 14 | Local equivalents of the CI workflow, documented browser scripts and repository checks executed. No lint, coverage or formatting script is configured. GitHub-hosted Ubuntu, Unix file modes, other browsers and real generated software were outside this Windows run. |

The default Windows sandbox failed to initialize. Local commands used reviewed escalation. No deployment, remote push, real account authorization or paid AI request occurred.
