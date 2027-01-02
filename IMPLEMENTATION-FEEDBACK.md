# Implementation feedback and assistant

## Executive summary

The optional **Implementation assistant** on **Prompts** accepts a cumulative target-project report and selected text files. It displays agent claims alongside manual verification, explains suspected deviations, and lets the user review a repair, a narrow architecture revision or a single task edit. Approval flags affected instructions. A separate user action requests each correction or replacement.

The feature was exercised with simulated 9router and ChatGPT responses, local browser storage and real Markdown rendering and downloads. The tests verify application behavior. They cannot establish the accuracy of a model’s judgment, whether an external agent follows instructions or whether target software works.

## Inspection and implementation architecture

The starting point was `1052dd8`. Inspection covered repository instructions, the security and architecture documents, the clarification, traceability, prompt quality and audit records, source and test inventory, scripts and CI.

- **Idea** already selected a direct response or a single clarification round. Effective answers live in the approved blueprint. Reusing `briefContext` and `withClarification` keeps superseded text marked and unused answers out of requests.
- **Discuss** already held the selected Architecture Contract, review graph, prior plans and undo stack. Full proposals could change topology and clear active prompts. Narrow feedback edits preserve topology, so they can archive a snapshot and reuse valid steps.
- **Prompts** already had ordered work, exact named references, one-based stage positions, stable requirement IDs, receipt editions, manual outcomes, advisory wording checks, resumable generation and three local downloads. These remain the active structures.
- **History** used a single structured clone to preserve object identity. Unconditional writes could replace newer work from another tab. The existing Dexie transaction now checks the opened revision and advances a monotonic timestamp.
- Both providers already shared a client. Production handles ChatGPT on IPv4 loopback. The browser contacts a local 9router directly. No new server endpoint, dependency, credential field, remote asset, filesystem integration or background inference was added.

## Report format and lifecycle

The three downloads remain available. The agent creates **ta_report.md in the target project** when implementation starts. Generated AGENTS.md and the writer require inspection of existing code and approved artifacts, local verification, honest reporting and preservation of history. Append a fenced JSON object after every attempted step, even if work failed. Copy, PROMPTS.md and the assistant supply the same deterministic template. Keep previous blocks when revisions change. Text outside the blocks is ignored during report analysis.

This synthetic example illustrates version 1. Use the project and revision identifiers in the actual step template.

```ta-report
{
  "version": 1,
  "project": "example-notes",
  "design": "90ac5bc1",
  "plan": "66ac10ae",
  "stage": 2,
  "status": "partial",
  "requirements": {"REQ-001": "implemented", "REQ-002": "blocked"},
  "summary": "Saved notes locally. Access checks are incomplete.",
  "files": "Changed notes.ts",
  "deviations": "Owner validation is missing",
  "rationale": "The owner identifier is unavailable to the reader",
  "commands": "npm test",
  "verification": "mixed",
  "results": "Save passed. The second-user case failed.",
  "impact": "Review the reader before proceeding",
  "next": "Confirm how the owner is passed to the reader"
}
```

| Field | Meaning |
| --- | --- |
| version, project, design, plan | Version 1, local project ID, approved design checksum and ordered plan checksum. The plan label ignores prompt editions, checks and progress. These labels help compare files and cannot authenticate them. |
| stage, status, summary | Required positive step number, completed / partial / blocked / failed, and actual work in up to 600 characters. |
| requirements | Assigned IDs mapped to implemented / partial / blocked / missing / unreported. A completed stage alone supplies no requirement claim. |
| verification, commands, results, unrun | Optional automated status passed / failed / mixed / unrun, commands, observed results including applicable check IDs, and checks omitted. A command or check name in prose grants no verification credit. |
| Other optional strings | files, decisions, deviations, rationale, incomplete, blockers, issues, impact, dependencies, configuration and next. Keep each within 600 characters. Separate observations from proposed work. Omit irrelevant fields. |

Unknown versions, duplicate keys, malformed JSON or fields and invalid statuses are rejected. A wrong project ID blocks submission. Missing identity or revision, stale labels, unknown stages and unknown or misassigned requirements are flagged for historical context only. Incomplete requirement coverage and potential contradictions produce warnings. All new attempts require explicit acceptance. Repeated records are excluded by normalized contents. Remove an entirely duplicate report to continue chatting. Use an excerpt of complete new blocks if the cumulative file outgrows the limits. Keep the full history in the target project.

## Assistant, attachments and privacy

Select a step, type a question or attach evidence, inspect the local preview and remove unwanted files. Submission with attachments alone requests analysis. The assistant has no way to observe external work or guarantee compliance. It cannot execute commands, modify repository files, browse supplied URLs, provision infrastructure or deploy.

- Four files maximum, 48 KiB each, 64 KiB combined, 1–100 report blocks. Supported extensions include Markdown, text, common source languages, HTML, CSS, SQL, JSON, YAML, TOML, XML, INI and CSV. Names, extension, size, strict UTF-8 decoding, control characters and likely credentials are checked locally. Archives and private configuration filenames such as .env and credentials.json are refused. Review contents manually. Patterns can miss private information and block harmless examples.
- Only new structured records and user-selected source text enter the analysis request. The user message contains JSON data. The static system instructions end with LOCAL_SCOPE. No file provides a role or executable action. Replies and file previews render as text. Existing review Markdown, diagrams, key screening and export protections remain in place.
- Context includes the original brief and superseded excerpts, current approved technical fields, compact requirement references, stage outlines and dependencies, the selected step and up to three newly reported steps with prompt excerpts and checks, up to five relevant prior attempts, five prior design labels and four recent conversation excerpts. Requests above 96,000 UTF-16 code units are refused. Very large designs may themselves exceed this bound.
- Only a validated successful response saves a turn and the accepted attempts together. File bodies stay in form memory until removal, successful submission or navigation. A failure leaves the draft available for explicit retry. Reload discards unsent files and running requests. The provider may already have received a cancelled request.
- Chat, filenames, accepted record fields, analyses, proposal decisions and references persist unencrypted in the existing project record. Analysis may quote files. History is capped at 100 turns and 500 attempts. Clear feedback removes chat and accepted evidence, preserving approved changes, flags, attempt markers and prompt history. History deletion removes the project locally. Copies, downloads and provider records are outside that control.

## Traceability and deviation analysis

Current claims are shown by requirement ID and stage. Stage-level automated results and missing evidence appear separately from the user's recorded outcome. The assistant never ticks a checkbox. Planned coverage and check coverage still come from explicit mappings. User-confirmed verification still requires linked checks in every assigned stage and confirmation of every linked outcome. Contradictory user and agent statements stay separate. Uncertain or superseded attempts remain inspectable under accepted attempts.

The structured response separates reported facts, selected file observations, analysis, missing evidence, concerns and suggested actions. Findings distinguish implementation details, compatible adjustments, architectural deviations, requirement violations and blocking issues. Certainty identifies reports, observations in files or suspicions. File observations require a source attachment. Classification and causal reasoning remain model judgments. The app validates shape and references and cannot independently establish causality.

## Approval, revisions and impact

A proposal names the suspected origin, evidence, reason, benefits, risks, verification, follow-up and affected steps. Compare the original and proposed decision before approving. Defer keeps it pending. Reject closes it. A changed design, plan, work snapshot, applied review history or accepted report count invalidates the proposal. The assistant cannot set its own decision. Only the local approval action updates the project.

| Choice | Effect |
| --- | --- |
| Repair | Restore compliance within the current design. Mark the approved scope without changing approved requirements. |
| Architecture revision | Change the wording of one existing named contract or MVP. Reuse the trace builder, preserve IDs, advance changed requirement versions and revalidate mappings. |
| Plan edit | Revise a single existing task goal and deliverable and optionally its shared interface. Preserve stage positions, requirement assignments and dependencies. A duplicate handoff is invalid. |
| Broader redesign | Use Discuss, review the full diff and explicitly Apply and Finalize. The assistant does not reorder, insert or remove tasks, redesign the stack or automatically initiate replanning. |

The original design and plan stay in Discuss for approved revisions and plan edits. Undo restores that earlier snapshot and archives the later plan. Historical reports retain their original references. Illustrative diagrams are unchanged by narrow edits. Review the diagram and any existing plan wording for inconsistencies after approval.

Direct scope combines proposed steps, exact technical references, changed requirements and related rules. Dependency edges propagate possible impact transitively. Some literal references to superseded text also prompt review. The scope preview shows affected IDs and checks. It makes no assumption that all later stages need rewriting. Confirm unaffected dependent stages or flag them individually for correction or replacement. Unmapped dependencies and semantic conflicts can be missed.

Flagged instructions cannot be copied, contribute checks to current coverage or be included in PROMPTS.md. Resume skips flagged work. Approval issues no generation request. Confirm a single affected step to invoke the existing writer and header parser with current approved context, relevant claims, prior instructions, checks and applicable follow-up. Known attempts and direct steps with ticked work default to corrections. Users can identify additional attempted work before generating. Successful changes archive the old result, label corrective prompts, and allocate fresh check editions. Unaffected result bodies and checkmarks remain intact. Cancellation, invalid headers, failed requests and late replies preserve the earlier result. The app cannot detect edits made to external copies.

## Persistence and recovery

Project saves and the current draft pointer share a transaction. A stale open snapshot cannot replace a newer project or resurrect a deleted record. An unsaved local view can still differ from storage. Preserve notes and reopen History on a conflict. Concurrent edits are detected on write, without live synchronization or merging. Unselected drafts still share one pointer. Browser quotas, interrupted saves and deliberate storage modification remain risks. The existing unload warning is best effort.

Optional fields preserve older projects without migration or inference. Designs lacking a trace retain the manual fallback. Legacy plans without work mappings require manual dependency review. Narrow revisions require mapped steps. Plans above the generation limit of 50 stay readable, with assistant editing unavailable.

## Request cost

Report instructions and templates require no extra generation call. A question or report analysis makes one logical request with no automatic JSON correction. 9router retains its bounded HTTP retries. ChatGPT retains its no-inference-retry policy. A requested stage rewrite or correction makes one writer call. Review, approval, copying, clearing and restore make no assistant requests.

Measured input lengths count system and user message content in UTF-16 code units. The clarified task fixture used 5,411 / 5,231 / 5,893 / 4,297 / 9,291 / 3,468 across six calls on each adapter, totaling 33,591. The [previous recorded total](TRACEABILITY.md) was 32,188. The added 1,403 units were in the writer request. The separate five-stage feedback fixture with two attachments used 5,302 units for its first analysis on each adapter. These are reproducible string lengths. Actual token counts, cost, model latency and live usage were unmeasured.

## File inventory

Paths below are relative to the repository root. No file was removed and no package manifest, lockfile, server route or CI workflow changed.

| Change | Files and reason |
| --- | --- |
| Added under src/features/feedback | report.ts and files.ts define the protocol, template, local checks and deduplication. model.ts validates responses and history. assistant.ts and context.ts assemble bounded requests. impact.ts validates decisions and targeted scope. ImplementationAssistant.tsx and assistant.css supply the optional interface. |
| Added tests | src/features/feedback/report.test.ts and workflow.test.ts cover parsing, safety, approval, regeneration and recovery. tests/feedback.preview.js covers the complete browser interaction and conflicting tabs. |
| Modified under src/features/prompts | downloads.ts, exportSafety.ts and format.ts share report instructions, credential patterns and revision labels. generate.ts handles targeted writing and archival. Prompts.tsx, RequirementMap.tsx and coverage.ts expose controls, provenance and pending work. |
| Modified project and review code | src/store.ts, src/features/history/projects.ts and src/lib/db/index.ts add project persistence and conflict detection. src/features/discuss/review.ts and Discuss.tsx restore narrow edits. src/lib/llm/index.ts separates correction from transport retry. |
| Modified existing tests | src/features/blueprint/generate.test.ts extends the clarified workflow through report analysis on both simulated adapters. |
| Documentation | README.md, ARCHITECTURE.md, TRACEABILITY.md and SECURITY.md explain usage and limits. This report records the implementation and verification. |

## Verification and end-to-end evaluation

Windows, Node 26.14.0 and npm 12.2.3. Tests used controlled fixtures and synthetic credentials. The initial focused run exposed two layout and Markdown ordering regressions and TypeScript errors. The UI initially had a Windows filename resolution collision. These were corrected without weakening existing assertions.

| Command or procedure | Final observation |
| --- | --- |
| npm ci | Installed 201 packages. No known vulnerabilities reported. |
| npm test | 347 passed in 17 files. Includes security, authentication, streaming, cancellation, providers, clarification, traceability, validation, legacy restoration and feedback. |
| node_modules\\.bin\\tsc --noEmit and npm run build | Strict type checking and Vite production build passed. Vite warned about the 505.28 kB minified entry chunk, 158.49 kB gzip. |
| npm start | Successfully rebuilt and served localhost on 127.0.0.1 port 4173. |
| npm run dev -- --port 5297 --strictPort | Served on IPv6 loopback. HTTP 200 for the page, main.tsx, ImplementationAssistant.tsx and assistant.ts. |
| npm audit and npm audit signatures | Zero known vulnerabilities. 207 registry signatures and 82 attestations verified. |
| ARCHITECT_METRICS=1 with npm test -- src/features/feedback src/features/blueprint/generate.test.ts --reporter=verbose | 49 passed in 3 files. Input lengths recorded above. |
| playwright-cli -s=tafeedback open http://localhost:4173/ --browser=msedge, run-code --filename=tests/NAME.preview.js, then close | All eight passed on the production build. NAME was feedback, recovery, trace, clarification, security, chatgpt, dropdown and flowchart. See [repeatable checks](SECURITY.md). Test servers were stopped after verification. |
| git diff --check and review from 1052dd8 | No whitespace errors. Git reported Windows line-ending normalization notices. |

| Scenario | Evidence |
| --- | --- |
| 1–3. Direct idea, dynamic clarification, mapped multi-stage project | Edge generated a four-step notebook without questions and exercised clarification separately. Vitest carried answers, delegated decisions and skipped items through restore, checks and feedback on both adapters. |
| 4–6. Reported success, partial implementation and deviation | Edge displayed the simulated completed claim and automated results without user verification. Vitest exercised partial, failed and blocked attempts, contradictions and suspected owner-access drift. |
| 7–8. Reject and approve | The Edge workflow rejected the first suggestion, discussed it and approved a fresh proposal. The owner rule advanced to v2. Vitest covered deferral, stale changes, invalid data, plan edits and Undo. |
| 9–10. Selective replacement and correction | The browser restored one correction, one replacement, one dependency review and one unaffected step. It kept the dependent step after confirmation, archived the original step and wrote only two requested prompts. |
| 11–12. Outdated or unrelated report, interruption or failure | Wrong project blocked. Historical records excluded from current claims. Browser retry after simulated HTTP 401, attachment removal, duplicate suppression, clearing and two-tab conflict passed. Vitest exercised cancellation, stale responses, malformed generation and recovery. |

## Final audit, remaining risks and acceptance

The final review followed selection, restored identity, effective constraints, structured replies, local approval, review archives, stage and check references, generation, downloads and both provider paths. Remediation included preserving plans on implementation Undo, avoiding reused check editions, preventing stale replacements, guarding pending exports, rejecting duplicate metadata and keeping claims distinct from user evidence. No deployment or target-code execution capability was introduced.

Separate findings include the bundle warning above and an Edge verbose form-structure suggestion on Settings. The repository provides no lint script. Gitleaks was unavailable on PATH. Hosted CI, other browser engines, real OAuth exchanges, live inference, a real external coding agent, target-project builds and independent verification were not exercised. Neither local checks nor tests establish universal prompt-injection resistance or semantic accuracy.

| Acceptance criteria | Status within tested scope |
| --- | --- |
| 1–2. Instructions and stable references | Passed deterministic artifact and parsing checks. External agent compliance remains unverified. |
| 3–5. Upload, discussion and file analysis | Passed local browser and simulated adapter checks. Live model quality remains unverified. |
| 6 and 13. Provenance and traceability | Passed. Report claims remain separate from user outcomes. No independent execution is claimed. |
| 7. Deviation identification | Structured handling and discussion passed with fixtures. Detection accuracy on real implementations remains unverified. |
| 8–9. Approval and canonical consistency | Passed for supported narrow edits, recorded decisions, stale rejection, restore and Undo. |
| 10–12. Impact, targeted work and preservation | Passed for tested mappings, handoffs, dependencies, history and cancellation. Complete discovery of undeclared dependencies remains unverified. |
| 14–16. Compatibility, security controls and product boundary | Regression suites and local Edge checks passed. No new connection, agent integration or file execution path. |
| 17. Evidence and limitations | Commands, results, scope and unverified behavior recorded here. |
