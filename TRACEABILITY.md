# Requirement traceability

A requirement can have a plan and a check before anyone writes code. **Planning** and **Check mapping** describe those links. The Architect does not execute generated tasks or tests.

## Starting point

At `c21ea8d`, Idea already collected up to five clarifications in one optional round. The browser preserved the brief and attached submitted answers and delegated assumptions to every proposal. Choosing a design and applying a proposal in Discuss were the approval points. The selected blueprint was the Architecture Contract.

Plans already linked stages to numbered MVP entries, named technical references, dependencies and deliverables. The prompt parser validated the target step and technical references. A revision label detected mixed designs. MVP positions could change during edits. A checkbox stored only text and progress. There was no stable relationship between that check and a requirement. Applying or undoing a change cleared active steps.

The implementation extends those structures. The shared provider client, local server, account selection, cancellation, transport retries, IndexedDB tables and the four workflow steps remain in place.

## Following a requirement

1. Expand **Proposed requirements** on a candidate. Review any original wording without a direct link. Choose the design that matches the intended project.
2. Expand **Requirements** in **Discuss**. Check source wording, related rules, optional items and unresolved decisions. Review changes before applying a proposal. The comparison lists edits and the existing steps directly affected by changed or removed IDs.
3. **Finalize** validates the plan. In **Prompts**, follow a requirement to its steps and checks. A supporting stage can have no direct assignment. Missing check links remain visible even when every prompt has a body.
4. Run checks in the project. A tick records progress. For a linked check you can also record an outcome. Unticking clears that statement. A replacement checklist gets new check IDs and starts with no evidence.

For example, a security rule shared by steps 2 and 3 counts once in Planning. A single mapped test in step 2 counts once in Check mapping. Step 3 still shows its gap. Confirming the step 2 test alone cannot mark this rule verified.

## Identity and approval

The optional `Blueprint.trace` index maps project-local IDs such as `REQ-001` to authoritative blueprint fields. Each entry carries a version, category, target and optional source range, skipped question ID or related contract names. The UI and exports resolve the current description from the referenced field. A rule name or existing feature text serves as its label. The app preserves priority expressed in the wording and distinguishes required, optional and unresolved scope. It assigns no speculative rankings.

| Source | How the link works |
| --- | --- |
| Original idea | An exact excerpt or an exact field match supplies offsets into the unchanged idea. The app checks that a supplied quote exists. A repeated excerpt uses its first occurrence. |
| Clarification | `constraint:Answer/<id>` preserves the answer. `decision:Assumption/<id>` identifies a delegated proposal. Selection approves it. Skipped questions retain their original IDs on open entries and through linked revisions. |
| Approved design | MVP features, security and constraint rules and accepted assumptions require planning. Other technical decisions can be associated by exact contract name. Routine delegated implementation details stay outside the register. |
| Deferred or open | Optional features and open questions have identities and stay outside both coverage denominators. The reviewer can explicitly link a resolution to the original ID. |

Categories cover functional, non-functional, security, user experience, technical constraints and portability. A model can supply a validated category and named relationships. The browser supplies defaults from the field kind. Inclusion in an unselected candidate or pending proposal conveys no approval.

The browser allocates IDs independently for alternative designs. Use them within the selected project. Returning to the same selection preserves identity. Editing the original idea or questionnaire starts a separate draft under the existing History safeguards. There is no inferred identity across new projects.

Unchanged list text retains its ID on reorder. Named rules match by exact reference. A rewritten feature, renamed rule or resolved question can carry its previous ID through a validated reviewer link. Changes to wording, scope, source, category or related names advance its version. A reviewer must explicitly list disappearing IDs, and the UI shows the proposed removal. Applying it retains the prior design and its plan in history. Subsequent allocations consider IDs in earlier proposals, including undone and rejected branches. Undo restores the prior design. Use the design revision alongside the requirement version to distinguish branches.

## Mapping and validation

- The existing planner fields `work.covers` and `work.uses` supply all stage assignments. The same requirement can appear in several stages. The planner must cover every mandatory target. Invalid MVP numbers, unknown names, duplicate references, forward or nonexistent dependencies, and missing required coverage fail structural validation. The shared JSON path allows one correction, then returns control for a retry.
- The writer returns the stage number, exact named references and assigned IDs in a header. The parser validates these and stores the stage, IDs and edition with the body. A wrong assignment fails that step. Regeneration keeps the valid result if replacement fails. A textual mention of an ID outside the assignment produces an advisory warning. Prose never creates a mapping.
- Checks use three to seven lines. A structured line contains a kind, an action, a separate expected observation and zero or more unique assigned IDs. Kinds cover automated tests, builds or static analysis, manual behavior, visual or usability review, and architecture or configuration. An empty requirement list supports general checks. Plain checklists retain manual functionality and receive no mapping credit. Invalid structured checks leave a usable prompt available for a separate checklist request.
- A check ID such as `S2-V3-C1` denotes step 2, edition 3, check 1. Stage and check links are derived from actual positions and validated receipts. Current and archived editions prevent reuse after regeneration or replanning. Checks cannot claim unmapped IDs. No second reverse index needs synchronization.
- **Planning** counts distinct required IDs with at least one stage. **Check mapping** counts distinct required IDs with at least one linked check. Both denominators are the total required IDs in the current approved design. Each step can still show individual gaps. Stale revisions and invalid references prevent reliable coverage, copying or prompt export. Missing checks never count as passes.

### Meaning of status

| Label | Evidence |
| --- | --- |
| Defined | A required entry exists with no current stage. |
| Planned | At least one valid stage assignment exists. Generating a prompt or ticking a box adds no implementation claim. |
| Reported implemented · user | A user recorded an implementation claim for a linked check. |
| Blocked · user | A user recorded a blocker. It takes precedence over other outcomes. |
| Verified · user | Every assigned stage has at least one linked check and the user explicitly confirmed every linked expected outcome. This is user testimony, including when the described check is automated. |
| Unresolved or Optional | The corresponding open question or deferred idea remains outside the required scope. |

## Storage, revisions and files

Zustand still owns the active project. Dexie version 3 persists the same project graph with optional trace metadata, receipts, links and outcomes. Restore validates targets, ranges, skipped IDs, revisions, references, editions and archived plans, then preserves the original structured clone for Apply and Undo. Invalid records stay in storage and follow the existing unreadable-record warning path. Legacy projects remain accessible without a backfill or an inference request. Their mapping is explicitly unavailable.

Resume skips completed prompts. Successful replacements archive results with ticked progress. Apply and Undo attach the superseded plan to its matching discussion entry and require a new Finalize. Archived work is read-only and excluded from current coverage and exports. Rejection leaves the current plan intact. History can grow with repeated replacements and revisions. Browser storage limits, interrupted saves and simultaneous tabs remain relevant.

The three local Markdown files share the design revision. **AGENTS.md** lists required IDs and directs the coding agent to preserve assignments and report incomplete work, deviations, blockers and evidence. **ARCHITECTURE.md** includes the approved register, constraints, related rules and open items. **PROMPTS.md** ties deliverables to step IDs, requirements, check IDs, actions, expected outcomes and recorded statements. Copy includes the current step’s assignments and checks. There is no fourth generated artifact.

## Files changed

| Paths | Reason |
| --- | --- |
| `src/lib/llm/{index,requirements}.ts` | Separate model-supplied hints from persisted IDs. Resolve targets, provenance, categories and revisions. |
| `src/features/blueprint/{clarification,generate,prompt}.ts`, `BlueprintCard.tsx`, `idea.css` | Derive new indexes on both generation paths and compare the proposed scope. |
| `src/features/discuss/{review.ts,Changes.tsx,Discuss.tsx}` | Validate revisions and removals, show affected steps and archive superseded plans. |
| `src/features/history/projects.ts` | Validate new optional fields, active and archived plans and older projects. |
| `src/features/prompts/{format,generate,coverage,quality}.ts` | Validate plans, routing and check links. Scope writer input, derive counts and status, and inspect actions and outcomes for warnings. |
| `src/features/prompts/{Prompts,RequirementMap}.tsx`, `prompts.css`, `coverage.css`, `src/App.tsx` | Add expandable navigation, user evidence and read-only history. Load the prompts screen on demand. |
| `src/features/prompts/{downloads,exportSafety}.ts`, `src/features/blueprint/Flowchart.tsx` | Build consistent files and copies locally. Share the existing credential guard with diagram copying. |
| `src/features/prompts/traceability.test.tsx`, `src/features/blueprint/generate.test.ts`, `tests/{trace,clarification,chatgpt,security,recovery}.preview.js` | Exercise the new protocol, negative cases, simulated adapters, persistence and local browser paths. |
| `README.md`, `ARCHITECTURE.md`, `SECURITY.md`, `CLARIFICATION.md`, `TRACEABILITY.md` | Describe use, validation, trust boundaries, verification and limitations. |

## Request cost and verification

Traceability adds no required model call. Review and planning receive the current design and brief. Setup receives the exact generated instructions and design context. Subsequent writers and check requests covering only part of the MVP omit the original idea and unrelated feature descriptions. They retain the approved technical rules and stable feature positions. Correction, repair, provider-specific retries and user-requested regeneration can increase calls.

With `ARCHITECT_METRICS=1`, the clarified task-manager fixture measured 5,411, 5,231, 5,893, 4,297, 7,888 and 3,468 UTF-16 code units in the six input message sets on each simulated adapter. The total rose from [27,499](CLARIFICATION.md) to **32,188** (+4,689, about 17.1%). This includes a separate requested checklist. These are string lengths for one workload. No tokenizer, actual usage, response costs, billing or latency measurements were available.

| Check | Result |
| --- | --- |
| Node 26.14.0, npm 12.2.3, Windows | Clean `npm ci` succeeded. The repository has no lint script. |
| `npm test` | 311 tests passed in 15 files, up from 300 in 14. Includes invalid plans, missing security or answer assignments, duplicate and stale links, revisions, multiple stages per rule, multiple rules per check, evidence, recovery and export consistency. |
| Provider fixtures | Both 9router and ChatGPT simulated the tracked clarification workflow, restoration and structured checks. The existing eight scenario fixtures per adapter also passed, covering static, offline, task manager, commerce, multi-user, desktop, CLI and API designs through the older unindexed path. |
| `npm run build`, `npm start`, `npm run dev` | Strict TypeScript and Vite production builds passed. Production served localhost on IPv4 loopback. Vite served the entry point and mapping module on IPv6 loopback. |
| [Seven Edge workflows](SECURITY.md) | All passed on the built app with simulated providers and synthetic credentials. The new case included planning correction, a check gap, navigation, outcome replacement, reload, downloads, narrow dark mode, Apply and Undo. The other six exercised clarification, security, ChatGPT, dropdowns, flowcharts and recovery. |
| `npm audit`, `npm audit signatures` | Zero known vulnerabilities reported. 207 packages had verified registry signatures and 82 had verified attestations. Gitleaks was unavailable on PATH. |

## Limits and future implementation reports

The model can omit or misinterpret a requirement, quote unrelated wording, group several requirements together or map a weak test to the right ID. A valid quote proves that wording occurs. Unlinked text can include contextual or superseded language. Review those gaps before approval. Neither structural coverage nor wording warnings establish semantic completeness. The app cannot authenticate edited browser data. Project records, evidence and exports are unencrypted. Live inference, real account flows, external coding-agent execution and independent verification of a generated project were outside these checks.

A future Implementation Feedback Loop can ingest `ta_report.md` as untrusted data. Bind a report to the chosen project and design revision, then validate stage, requirement IDs and versions, check editions and expected outcomes against the active plan. Preserve the reporter, time, commands, observed results, evidence locations, unrun checks, blockers and deviations. Isolate stale or unknown references for review. Record coding-agent claims as reported evidence with explicit attribution. Keep independent execution and user confirmation separate. Route proposed scope changes through Discuss. This release neither imports reports nor runs reported commands.
