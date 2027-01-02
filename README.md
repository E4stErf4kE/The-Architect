# The Architect

The Architect turns a project idea into a sequence of prompts for a coding agent. Compare designs, ask an AI reviewer to challenge your choices, then give your agent one step at a time. You decide what to build and check the results yourself.

- **Blueprints** — Choose an exact count from 1 to 5 or let **Auto** suggest 3–5. Compact cards show the approach, difficulty, estimated time and main tools. Expand a card to inspect features, the data model, a flowchart and any technical contracts, open questions or delegated details.
- **Critical discussion** — Ask about tradeoffs, apply or reject a proposed change, or undo an earlier decision. The approved blueprint takes priority over the original brief. Apply a change to include it in the plan.
- **Requirement tracking** — Follow an approved requirement to its implementation steps and checks. Review missing links and unresolved decisions.
- **Prompts and checks** — Each step has an English prompt. The app asks for 3–7 checks in the blueprint’s language. Copy a single prompt or download the full sequence as Markdown.
- **History and dark mode** — Resume projects in the same browser. The theme follows your system until you toggle **Dark mode**.

**Build locally. Design for portability. Deploy when ready.**

The Architect plans a project you can build and test locally. The steps should fit the design you approve. A static site can stay simple. An offline app should still work without a connection. A database-backed app should include instructions for configuration, initialization and migrations. The final step asks the coding agent to verify the README from a clean setup and document development assumptions and known production limitations.

Deployment is a separate decision. The Architect does not provision infrastructure, deploy projects or certify readiness for deployment or production. Keep The Architect itself on localhost. 9router rejects browser preflight requests from non-localhost origins.

## Requirements

- Git, [Node.js 26 LTS](https://nodejs.org/en/about/previous-releases) with npm, and a modern browser.
- Choose **one** provider. ChatGPT requires an [eligible ChatGPT Plus or Pro account](https://developers.openai.com/siwc/quickstart) and permission to use the plan. [9router](https://github.com/decolua/9router) requires a local router, a router API key and a model that follows JSON instructions.

## Quickstart

### 1. Start The Architect

```sh
git clone https://github.com/Prakusyaa/The-Architect.git
cd The-Architect
npm ci
npm start
```

Open [http://localhost:4173](http://localhost:4173). Keep the terminal open. Run `npm start` again when you return. Use the same browser profile, hostname and port to see your saved projects. The server only listens on your machine. Leave port 4173 free for it.

### 2. Choose a provider in Settings

#### ChatGPT

1. Select **ChatGPT** and click **Continue with ChatGPT**. Sign in on OpenAI’s page, choose your workspace and allow The Architect to use your plan. You don’t need 9router or an API key.
2. After returning to the app, choose a model and click **Save & continue**. On later visits, select your saved account. To use another workspace, select **Add an account or workspace**. The models refresh for that account.
3. Blueprints, reviews and prompts use your plan or available credits. Each new plan can contain up to 50 writing steps, with one request per step. JSON corrections, diagram repairs and requested regenerations can add calls. [Manage usage](https://chatgpt.com/settings/usage) shows applicable limits. A usage error pauses writing. The app never switches accounts or providers automatically.

To **sign out**, go to **Settings → ChatGPT**, select the account and click **Sign out**. This removes the account from the picker, clears its local tokens and requests revocation. The account label, registration and project history stay on your machine. Closing a tab or stopping the server leaves the sign-in saved. If revocation cannot be confirmed, disconnect the app in ChatGPT Settings.

#### 9router

In a second terminal, install and start 9router if needed.

```sh
npm install -g 9router
9router --host 127.0.0.1
```

Open the [9router dashboard](http://localhost:20128). Change the default password, connect a provider and create a 9router API key. Keep 9router running. You’ll use this key in Settings. Leave the provider’s credentials in 9router.

Choose **9router** in Settings. Keep `http://localhost:20128/v1` as the base URL, paste the router key, then click **Load models** or type a full model ID. **Test connection** sends a real request to that model. Create a separate passphrase of at least eight characters and click **Save & continue**. Use **Lock** to clear the unlocked key from this tab.

### 3. Try a project with either provider

1. **Settings** — You can return here to change the provider or model. Click **Save & continue** to use your selection for subsequent requests.
2. **Idea** — Enter `Aplikasi POS`, set **Blueprints** to **2** and click **Generate blueprints**. If questions appear, answer them or skip clarification. Compare the two cards. Click **Show more** for details, then **Choose** on the design you want.
3. **Discuss** — Read the initial review. Try asking “What happens if two cashiers sell the last item at the same time?” Click **Send**. If the reviewer proposes changes, choose **Apply** or **Reject**. Click **Finalize** when you’re satisfied.
4. **Prompts** — Wait for **All prompts ready**. Review the steps against your approved blueprint. There should be no deployment step. Download the files below. Use **Copy** to give the agent one step with its goal, prerequisites, design references and review notes. Run the manual checks yourself before continuing.

The browser generates three Markdown files locally. Match their design revisions and refresh your copies after applying or undoing a change.

- **AGENTS.md** gives the coding agent working rules, a short project summary and instructions for reporting progress and deviations by requirement ID. Put it in the new project’s root.
- **ARCHITECTURE.md** records the approved design, requirement IDs, technical rules and unresolved questions. Keep it beside AGENTS.md. Resolve design changes in **Discuss** and apply the updated blueprint before generating instructions.
- **PROMPTS.md** collects ordered tasks, deliverables, requirement assignments, review notes, checks, user-recorded outcomes and a report template per step. It becomes available once every prompt has a body and any flagged steps are resolved.

A **Planned interface** names something later steps should reuse, such as a file, route or configuration key. If one step defines `POST /notes`, check that later steps use that same route. The approved blueprint takes priority over the planner’s suggestions. Check that the proposed steps cover your actual requirements. A matching reference alone cannot establish that the instructions are correct.

For example, if you chose offline checkout, disconnect the test device, record a sale and reopen the app. Verify that the sale appears exactly once. If the project has a production build or desktop package, run the documented command and try the result locally. The checkboxes record your progress. The Architect never runs generated commands.

### Clarifying a short idea

Start with what you want to build. The first request can produce designs immediately or ask up to five questions that affect the design. For a checkout app, who can issue a refund may matter more than which library draws a receipt.

- Choose an option, select several where offered, or write your own answer. **Let The Architect Decide** asks each design to propose an assumption. Review it before choosing.
- You can skip individual questions, including essential ones. **Skip clarification** ignores all answers. Skipped decisions stay open. Prior draft answers remain in browser storage. Keep secrets and personal details out of the form.
- Your answers take priority over conflicting wording in the original idea. Check any highlighted changes and compare the design with **Your requirements**. The model can miss a conflict.
- Answering or skipping after questions appear takes one more request for blueprints. Returning to the unchanged idea keeps your answers. Changing the idea clears them after confirmation. **Edit answers** starts a fresh comparison. If you already chose a design, the previously saved version stays in **History**.
- Use **Discuss** to change an approved design in place. An applied proposal takes priority over the original answers. See [how clarification works](CLARIFICATION.md) for verification and limits.

### Following a requirement

Open **Proposed requirements** on a new blueprint. Compare the list with your brief. Text without a direct link may be context, a paraphrase or a missing requirement. Use **Discuss** to resolve omissions. Applying a change or using **Undo** archives the previous plan in the discussion. Finalize again to plan against the new design.

In **Prompts**, expand **Requirements**. **Planning** counts required items assigned to at least one step. **Check mapping** counts those with at least one linked check. Both use all required items as the denominator. Optional ideas and unresolved decisions appear separately. Follow a step or check link to inspect the instructions. Use **Generate checks** or **Regenerate checks** to address gaps.

Tick a check to record progress. You can also record an outcome for linked checks. **Reported implemented** records your statement. **Verified · user** requires a linked check in every assigned step and your confirmation of every linked outcome. Unticking clears that outcome. The Architect never runs the checks. See [requirement tracking and its limits](TRACEABILITY.md), including how older projects work.

### Reviewing implementation progress

Use the prompts on their own or open **Prompts → Implementation assistant**. Select a step to ask a question. The Architect has no access to the target repository and cannot guarantee that a coding agent followed the instructions.

1. Give the coding agent the current artifacts. Ask it to keep `ta_report.md` in the target project and append a record even when a step fails. **Copy** includes the step template.
2. Attach that file and any relevant UTF-8 files. Review the names, contents, project and revision warnings. Remove secrets and private data first. Automated detection can miss them. Only send material you want the selected provider to receive.
3. Confirm any new attempts and click **Send to assistant**. Inspect the claims beside the mapped requirements. The assistant can recommend repairs and flag possible violations. Verify the evidence yourself.
4. Compare a proposal with the original rule or task. Approve, defer or reject it. Approval flags work without running a writer. For dependent steps, confirm whether a change is necessary. Generate corrections for attempted work or replace affected instructions individually. Download fresh artifacts after changes. **Discuss → Undo** restores the previous plan for narrow assistant edits.

The browser retains chat, filenames, accepted report fields and analysis unencrypted. Raw attachments are temporary. **Clear feedback** removes this history while preserving approved changes, attempt markers and prompt history. See [the report format, controls and limits](IMPLEMENTATION-FEEDBACK.md).

### If a step stalls

- For an expired ChatGPT session, click **Sign in again**. If a model becomes unavailable, choose another model in Settings. An interrupted or incomplete response is discarded. **Cancel** stops the current request.
- If **Load models** works but **Test connection** fails, check the 9router key and the provider connection. Listing models can succeed even when chat requests fail.
- If you see **Generation paused**, click **Resume**. The app skips completed prompts and retries missing ones. You can also pause with **Cancel** and resume later.
- If a step cites the wrong step number or design reference, use **Regenerate**. A failed replacement preserves your previous prompt and checkmarks.
- If a prompt arrives without usable checks, the app saves it and continues. Click **Generate checks** under that prompt to request just the checklist. You can copy or download the prompt without checks.
- **Review before use** flags possible issues such as a stack change, a deferred feature, a missing interface or vague checks. The app also warns about some deployment instructions. These local checks can miss problems or flag valid wording. They never request another answer, pause generation or block copying or downloads. **Regenerate** replaces one prompt and resets its checks on success.

## Screenshots

### Idea

![Project idea for a boarding room management website with two blueprints selected](img/Idea.png)

### Discuss

![The design reviewer asks whether RoomLedger needs to support shared rooms](img/Discuss.png)

### Prompts

![RoomLedger’s first implementation prompt with options to copy it or download PROMPTS.md and AGENTS.md](img/Prompts.png)

## Credentials and project data

The app has no analytics. With ChatGPT, a local Node server holds the OAuth credentials in `~/.the-architect/credentials.json` and sends your request and relevant history to OpenAI. Protect this file like a password. With 9router, the browser sends requests directly to your local router, which may forward project content to your configured provider.

The browser derives a key from your passphrase with PBKDF2 and uses AES-GCM to encrypt the 9router API key. IndexedDB stores the encrypted API key, base URL, model ID, random salt and initialization vector. The app never saves the passphrase. The unlocked API key stays in this tab’s memory until you click **Lock**, reload or close the tab.

- Use a long, unique passphrase. A malicious extension or injected script could read the unlocked key. Revoke an exposed key in 9router.
- If you forget the passphrase, click **Delete key** on the unlock screen and reconnect. This clears the saved connection and leaves your projects intact. The key remains valid in 9router.
- Drafts, project history and Markdown downloads are **unencrypted**. Keep secrets out of ideas, discussions and prompts. Clearing site data removes the browser’s saved copy.
- Before you choose a blueprint, the browser saves the idea, experience level, target skills and count. Unchosen cards alone and unsent feedback do not survive a reload. After selection, the browser also saves the options, discussion and generated steps. Use one editing tab. If a concurrent save fails, preserve any unsaved notes before reopening the latest copy in History. Wait for saves to finish before closing.
- The selected provider receives your idea and submitted answers. Review and planning use the original idea and approved design. Step writers receive the applicable requirements and the approved technical rules. Review the provider selection before resuming a project with a different account or provider.

See [Architecture](ARCHITECTURE.md) for the design and [Security](SECURITY.md) for limitations and verification steps.

## Development

Run `npm run dev` for Vite hot reload, `npm test` for Vitest and `npm run build` for strict TypeScript checks and a production build. Use `npm start` for both providers. The Vite-only dev and preview servers don’t run the ChatGPT routes. Tests use simulated responses and need no credentials. GitHub Actions installs dependencies, tests and builds on every push.

## License

[MIT](LICENSE)
