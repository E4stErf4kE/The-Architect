# Security review

Use The Architect on a trusted, single-user computer. Keep the app on localhost. Never expose it through a tunnel, reverse proxy or public host.

## ChatGPT credentials and local access

`npm start` serves the built app at `http://localhost:4173`. The Node server binds to `127.0.0.1` and accepts API requests only for the expected Host. It checks Origin, a custom header and browser request metadata. Same-origin GET requests can omit Origin when they include same-origin fetch metadata. The OAuth callback uses the numeric loopback address and a one-time state value. The server validates JSON bodies, account selection and model slugs and rejects redirects on authenticated upstream requests.

The server writes **`~/.the-architect/credentials.json`** under the operating system user’s home directory. On Windows this is normally **`%USERPROFILE%\.the-architect\credentials.json`**. The file contains OAuth access and refresh tokens in **plaintext**, their expiry and scopes, the host ID, issued client IDs, account identifiers and labels. The server verifies ID tokens against OpenAI’s signing keys and discards them. It replaces the file atomically, creating the directory with mode `0700` and files with `0600` on Unix. On Windows, access depends on the profile’s inherited permissions. Keep the directory private and out of synced folders.

- Processes running as your OS user, administrators, malware, backup tools and anyone with access to your profile, disk or process memory may read credentials. Other users may also have access if directory permissions are too broad. Never upload the file or include it in a bug report.
- The browser receives account labels, opaque local IDs, available models and completed replies. OAuth tokens stay in the server process and its credential file. The app uses fixed error messages and disables SDK logs. Avoid sharing OAuth redirect URLs, network traces or memory dumps.
- A malicious extension, injected script or another person using the same computer could use an active session to spend plan usage or read project text. Local software can imitate browser headers. Loopback and origin checks do not authenticate the OS user. Browser profiles on the same machine can access the running server’s saved accounts.
- **Settings → ChatGPT → Sign out** stops work, clears the selected account’s tokens in memory, updates the credential file and attempts to revoke the renewable session. It retains the host and account registration for future sign-ins. If saving fails, credentials may remain on disk. The app still attempts revocation and warns you. Check file permissions, disconnect the app in ChatGPT Settings and [review usage](https://chatgpt.com/settings/usage) if either operation fails. Clearing browser data alone leaves the credential file intact. See [OpenAI’s account and session guidance](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions).
- Concurrent requests for one registration share a token renewal. Cancelling an individual request leaves renewal running for up to 30 seconds. Sign-out cancels it. A new sign-in becomes available after the credential file is replaced. A failed rotation write disables that grant in memory and may require signing in again.

## 9router and browser storage

The browser contacts the configured 9router on `localhost` or `127.0.0.1` directly. The local Node server does not need your router key. The browser stores encrypted router settings and unencrypted projects in IndexedDB. Both providers can use the same projects. Check which provider and account are selected before sending sensitive data.

## Browser safeguards

- **Production CSP.** The built page previously had no policy. Vite now inserts a [CSP meta element](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP) before the first resource in the production HTML. The dev server keeps hot reload. A browser check caught Zod probing dynamic code generation during schema setup. All schemas now use `src/lib/zod.ts`, which enables `jitless` before schema creation.
- **AI output.** No application code uses `dangerouslySetInnerHTML`. React displays blueprint fields, prompts and checks as text. Reviews use Markdown with raw HTML and images disabled. Unsafe link destinations previously left an empty link that could reload the page. Those links now show only their labels.
- **Diagrams.** Mermaid runs in strict mode with size limits. The app rejects embedded configuration directives, displays the SVG as an [image](https://developer.mozilla.org/en-US/docs/Web/SVG/Guides/SVG_as_an_image) and falls back to plain source text on failure. Keep the SVG out of the page DOM.
- **Key handling.** Raw comparisons could miss keys containing JSON escapes. The client now checks messages before serialization and sends only the role and content of each message. It screens responses, decoded JSON, saved projects, clipboard text and Markdown downloads for the active key. It sends the key in `x-api-key`, refuses redirects and uses fixed error messages. The review found no application logging of credentials.
- **Storage.** Only `theme` goes into `localStorage`. IndexedDB settings contain the router URL, model, salt, IV and AES-GCM ciphertext. The passphrase derives the encryption key via PBKDF2. Drafts and project history exclude connection settings. The unlocked key stays in tab memory.
- **Repository.** The ignore rules cover npm credentials, common key files, the ChatGPT credential directory and temporary files, environment files, logs, browser artifacts, project memory and build output. Keep all credentials outside the repository even when an ignore rule matches.

## Implementation feedback

Treat report and source text as untrusted input. Local processing checks extension, byte limits, UTF-8 decoding, control characters, likely secrets and report structure. Never attach credentials or personal data. A text extension, valid metadata and a passing secret scan cannot prove safety. The file preview and assistant text render literally. No attachment opens links, runs a command or supplies a system message. Model interpretations may still follow misleading text. Review changes and generated instructions before use.

The selected provider receives new records and explicitly attached source text on submission. Chat and targeted generation can include relevant prior claims. Failed or cancelled requests may already have reached the provider. Raw attachments stay in form memory until removed, navigation, or successful submission. Filenames, accepted record fields and chat persist unencrypted. Provider replies may quote private content. Clearing feedback leaves approved data and prompt history intact. Deleting a project removes its local project record. Neither action deletes provider-side data or copies you downloaded.

## Verification

The server tests use temporary directories, synthetic credentials, locally signed ID tokens, a mock key set and mocked Responses streams. They exercise cancellation, timeout, interrupted streams, usage limits, malformed requests, credential redaction, session renewal and sign-out. The ChatGPT browser check simulates account selection, catalog changes, error recovery and the workflow through prompt generation. These tests do not establish a real account’s eligibility or spend subscription usage.

The Vitest suite and production build passed. In Edge, fresh light and dark browser contexts ran the production preview with synthetic credentials and mocked local 9router responses. No CSP violation events or console errors occurred. Image error handlers, `javascript:` links and malicious Mermaid labels did not execute. Prompts and checks preserved the supplied HTML as literal text, including after a reload and unlock.

The browser review also checked a reflected key, the Markdown downloads, the clipboard text, console output, browser storage and restored history. The synthetic key was absent from these outputs.

Run `npm test`, `npm audit` and `npm run build`, then start `npm start`. To repeat the browser checks with Playwright CLI installed, run the following in a second terminal.

```sh
playwright-cli -s=security open http://localhost:4173/ --browser=msedge
playwright-cli -s=security run-code --filename=tests/security.preview.js
playwright-cli -s=security run-code --filename=tests/chatgpt.preview.js
playwright-cli -s=security run-code --filename=tests/dropdown.preview.js
playwright-cli -s=security run-code --filename=tests/flowchart.preview.js
playwright-cli -s=security run-code --filename=tests/recovery.preview.js
playwright-cli -s=security run-code --filename=tests/clarification.preview.js
playwright-cli -s=security run-code --filename=tests/trace.preview.js
playwright-cli -s=security run-code --filename=tests/feedback.preview.js
playwright-cli -s=security close
```

To repeat the history scan with Gitleaks installed, run both commands from the repository root.

```sh
gitleaks git --redact=100 --log-opts="--all --full-history" .
git log --all --format=%B | gitleaks stdin --redact=100
```

## Limitations

- Clarification questions and answers are unencrypted project text. Unused answers can remain in the local draft and saved project after **Skip clarification**. The model receives the questions marked as skipped without those answers. Questions render as literal text. A bounded English filter catches some requests for sensitive data. Never paste real credentials or private details into an answer.
- Requirement links, prior plans, check outcomes and user statements stay in the same unencrypted project record. Restore validates references and editions. The checksums and labels cannot authenticate stored data or prove that a test ran. Treat generated checks, including their expected results, as untrusted instructions. No generated commands run in the browser.

- **XSS or a malicious browser extension can still read the API key while it is unlocked.** Lock or reload when finished. Revoke a suspected exposed key in 9router. Deleting the local copy does not revoke it.
- Project text and downloads are unencrypted. Copies and downloads check the current key and common credential patterns including authorization headers, private keys and secret assignments. They may block example strings and miss unfamiliar, encoded or partial secrets. Feedback also checks common patterns during attachment processing and analysis. There is no general sanitization of project storage or provider requests. Keep secrets out of prompts, notes and messages. Review generated instructions before giving them to a coding agent.
- The reviewer keeps generated blueprint text in user data. All three Markdown files include project text. The design label is a comparison aid, never a signature. Fences protect Markdown formatting, but a coding agent can still follow misleading instructions inside them. Review the design, planned interfaces, prompts and checks before use. Local warnings recognize only some wording and command patterns.
- The policy permits inline styles, data images and loopback connections on any port. It cannot authenticate the local service. Use a trusted 9router instance and review its own logging and forwarding settings. The browser tests did not use a live provider.
- Dependency advisories and secret scanners can miss issues. The history scan above covers commits reachable from local refs. It cannot check other clones, remote-only refs or external logs.
