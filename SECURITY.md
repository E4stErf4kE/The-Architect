# Security review

Reviewed on 2026-12-30 for local use. The Architect runs in the browser and sends requests to the configured 9router on `localhost` or `127.0.0.1`. Keep Vite on localhost. There is no application server.

## Findings and fixes

- **Production CSP.** The built page previously had no policy. Vite now inserts a [CSP meta element](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP) before the first resource in the production HTML. The dev server keeps hot reload. A browser check caught Zod probing dynamic code generation during schema setup. All schemas now use `src/lib/zod.ts`, which enables `jitless` before schema creation.
- **AI output.** No application code uses `dangerouslySetInnerHTML`. React displays blueprint fields, prompts and checks as text. Reviews use Markdown with raw HTML and images disabled. Unsafe link destinations previously left an empty link that could reload the page. Those links now show only their labels.
- **Diagrams.** Mermaid runs in strict mode with size limits. The app rejects embedded configuration directives, displays the SVG as an [image](https://developer.mozilla.org/en-US/docs/Web/SVG/Guides/SVG_as_an_image) and falls back to plain source text on failure. Keep the SVG out of the page DOM.
- **Key handling.** Raw comparisons could miss keys containing JSON escapes. The client now checks messages before serialization and sends only the role and content of each message. It screens responses, decoded JSON, saved projects, clipboard text and Markdown downloads for the active key. It sends the key in `x-api-key`, refuses redirects and uses fixed error messages. The review found no application logging of credentials.
- **Storage.** Only `theme` goes into `localStorage`. IndexedDB settings contain the router URL, model, salt, IV and AES-GCM ciphertext. The passphrase derives the encryption key via PBKDF2. Drafts and project history exclude connection settings. The unlocked key stays in tab memory.
- **Repository.** `npm audit` reported zero known vulnerabilities. Gitleaks 8.30.1 found no secrets in the patches or commit messages across all local Git refs. The ignore rules now cover npm credentials, common key files and credential JSON alongside environment files, logs, browser artifacts, project memory and build output. No ignored files were tracked.

## Verification

The Vitest suite and production build passed. In Edge, fresh light and dark browser contexts ran the production preview with synthetic credentials and mocked local 9router responses. No CSP violation events or console errors occurred. Image error handlers, `javascript:` links and malicious Mermaid labels did not execute. Prompts and checks preserved the supplied HTML as literal text, including after a reload and unlock.

The browser review also checked a reflected key, both Markdown downloads, the clipboard text, console output, browser storage and restored history. The synthetic key was absent from these outputs.

Run `npm test`, `npm audit` and `npm run build`, then start `npm run preview`. To repeat the CSP and XSS checks with Playwright CLI installed, use the localhost URL printed by Vite in a second terminal.

```sh
playwright-cli -s=security open http://localhost:4173/ --browser=msedge
playwright-cli -s=security run-code --filename=tests/security.preview.js
playwright-cli -s=security close
```

To repeat the history scan with Gitleaks installed, run both commands from the repository root.

```sh
gitleaks git --redact=100 --log-opts="--all --full-history" .
git log --all --format=%B | gitleaks stdin --redact=100
```

## Limitations

- **XSS or a malicious browser extension can still read the API key while it is unlocked.** Lock or reload when finished. Revoke a suspected exposed key in 9router. Deleting the local copy does not revoke it.
- Project text and downloads are unencrypted. The checks target the current key and cannot recognize every encoding, partial secret or unrelated credential. Keep secrets out of prompts, notes and messages. Review generated instructions before giving them to a coding agent.
- The policy permits inline styles, data images and loopback connections on any port. It cannot authenticate the local service. Use a trusted 9router instance and review its own logging and forwarding settings. The browser tests did not use a live provider.
- Dependency advisories and secret scanners can miss issues. The scan covered history reachable from local refs. It did not cover other clones, remote-only refs or external logs.
