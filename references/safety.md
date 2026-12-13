# Safety: read-only, secrets, sessions, personal data

## Read-only on both environments

A comparison that writes data changes what it compares, and Env 1 is often a shared staging or production system. So:

- `capture.mjs` aborts every request whose method is not GET, HEAD or OPTIONS. It records each abort in the page file and in the console summary. Service workers are blocked so that they cannot send requests around the guard.
- Opening a dialog that would save (to see its fields) is fine. Its confirm button is not: the request would be blocked anyway, and the page can be left in a half-saved state.
- Some apps read with POST (search, GraphQL). When a page breaks because such a read was blocked, show the user the blocked URLs. Allow exactly those with `--allow-post "<glob>"` only after they agree. Never use a broad glob like `**/api/**`.
- Never mock or intercept responses to make a page "work". A mock that forwards requests can reach the real server. An earlier run lost two real holiday records that way.
- Logout links and actions that look like logout are skipped. Logging out kills the session for every remaining page.
- WebSocket messages are not intercepted. Do not interact with chat, live-class or real-time features beyond looking at them.

## Env files and secrets

- Read an env file only after the user has allowed it in this conversation (Step 0, line 3). Name the files you will read.
- `login.mjs` takes the key names and reads the values inside the script. Never echo, grep or print the file, and never put a password on a command line or in chat. If the user pastes a password or token in chat, do not use it; ask them to put it in the env file and change it.
- `env-keys-diff.mjs` prints values only for keys that cannot hold secrets or personal data. Even a flag is shown only when the value is short and plain.

## Sessions

- Files in `sessions/` are live logins. Keep them in the run folder: never in the project repo, never in the artifact, never in chat. Suggest deleting them when the run ends.
- One login can end another session of the same account. If teammates run automated tests with these accounts, tell the user before logging in, or use accounts nobody else is using.

## Production

If an env may be production, confirm before logging in. Keep the capture light: one pass and no `--click-nav` unless needed. Read-only still loads the system, and production data is real people's data (next section).

## Personal data in screenshots

The artifact holds screenshots and can be shared further than intended. Before publishing:

- Use `mask` selectors (in `pages.json` or `--mask`) for columns and fields with names, emails, phones, national ids, addresses and photos. Masks are applied when the screenshot is taken, so a missed mask means recapturing.
- Dev and test envs often hold made-up test data. Then say so in `meta.json` notes ("ข้อมูลในภาพเป็นข้อมูลทดสอบ") instead of masking everything. Staging, UAT and production may hold real people: mask.
- API rows hold field names and types only, never values. Do not paste response bodies into notes.
