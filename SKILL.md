---
name: qa-skill-feature-diff
description: Compare two environments or versions of the same web app (Env 1 = source, Env 2 = compare, e.g. staging vs dev2, UAT vs prod, old UI vs revamp) and report per role, module, page, component, feature and condition whether it stayed the same, changed, disappeared, was added or moved, with screenshots of both sides, the reason, the test cases each change affects, and optionally a structural diff of API responses. Read-only on both sides; delivers one artifact page. Use whenever the user wants to know what differs between two environments or versions, e.g. "เทียบ dev2 กับ staging ว่าอะไรเปลี่ยน", "env ใหม่ต่างจากเดิมตรงไหน", "feature ไหนหายไปบ้าง", "module นี้ใน revamp เหมือนเดิมไหม", or gives two URLs and asks what changed, even without the words diff or compare. Do NOT use for testing one ticket (testing-ticket-workflow), retesting a bug (retest-bug-workflow), one screen vs Figma only, reviewing a TC document (tc-review-workflow), or a code diff with no running environment.
---

# Feature diff between two environments

Answers one question for a QA team: **what is different in Env 2 compared with Env 1**, feature by feature, so that nobody has to click through both apps side by side. Every difference ends up as a row with a result, a reason and evidence from both sides, in one artifact page.

Reply in the user's language (Thai if they write Thai). The result words in the report are always Thai: เหมือนเดิม · เปลี่ยน · หายไป · เพิ่มใหม่ · ย้ายที่ · ตรวจไม่ได้.

Both environments are only read. Nothing in this skill saves, submits, approves or deletes, because a comparison that changes data on either side is no longer a comparison, and one of the two may be shared or production. `scripts/capture.mjs` aborts every request that is not GET / HEAD / OPTIONS for this reason; keep it that way (details in `references/safety.md`).

## Step 0 — ask these questions first

Send this block once and wait (drop a line the user already answered in this conversation):

```
1. Env ต้นฉบับ (Env 1):          URL + ชื่อเรียก              เช่น https://school-staging.example.go.th  (staging)
2. Env เปรียบเทียบ (Env 2):       URL + ชื่อเรียก              เช่น https://dev2.example.go.th            (dev2)
3. บัญชีและ config:              path .env ของแต่ละ env + ชื่อ key บัญชีของแต่ละ role (ไม่ต้องพิมพ์รหัสผ่าน)
                                เช่น .env.staging / .env.dev2 · SCHOOL_ADMIN_USERNAME, SCHOOL_ADMIN_PASSWORD
4. Figma:                       ลิงก์ของแต่ละ env (เว้นว่างได้)
5. เอกสารประกอบ:                 ชื่อ module/feature · test cases (Sheet / CSV / Qase) · Jira / Confluence / spec (เว้นว่างได้)
6. ขอบเขต:                      role ไหน · module/หน้าไหน (ทั้งหมด หรือระบุเป็น list)
7. เทียบเรื่องอะไร:               ภาพรวม (เมนู หน้า คอลัมน์ ตัวกรอง การเรียง ปุ่ม ฟอร์ม ข้อความ เงื่อนไข) หรือเรื่องเดียว เช่น การเรียง
8. ตรวจ API response ด้วยไหม:     ไม่ (ค่าเริ่มต้น) | ใช่
9. อื่นๆ:                        branch/commit ของแต่ละ env (เว้นว่างได้)
```

Lines 1, 2, 3, 6 and 7 are needed before anything runs. If 6 or 7 is missing, ask again rather than assuming "everything": a full-app, all-dimension comparison of one role is already hundreds of rows, and the user usually cares about one area.

Line 3 is also a request to read those env files. Project rules commonly forbid reading `.env*` without explicit permission, so unless the user already said yes in this conversation, ask in one line: "อ่าน `<file1>` และ `<file2>` ได้ไหม (ใช้แค่ URL บัญชี และ flag ไม่แสดงรหัสผ่านหรือ token)". If they say no, use `login.mjs --manual` and skip the config comparison.

If either URL could be production (no dev / test / uat / staging / sandbox in the host, or the user says so), confirm once before logging in there.

## Step 1 — set up the run folder

Create `~/Documents/feature-diff/<env1>-vs-<env2>-<YYYYMMDD>/` (tell the user the path) with:

```
sessions/          storage-state files (live sessions: never publish, delete at the end)
env1/<role>/       capture output of Env 1, one folder per role (inventory/ inside)
env2/<role>/
pages.json         the page map (Step 3)
rows.json          the comparison rows (Step 5)
meta.json          title, summary, env names, notes (Step 7)
report/            built artifact (index.html + img/)
```

Find a folder where Playwright resolves (`node -e "require.resolve('playwright')"` succeeds there), usually the project's e2e package, and pass it as `--playwright-dir` to every script. If there is none, ask the user before installing anything.

## Step 2 — sessions, build and config

**Sessions**, one per env × role:
- If the project already has a login setup that writes Playwright storage-state files (e.g. an `auth.setup.ts`), prefer it, pointed at each env's file and writing into `sessions/`. It knows the app's quirks (consent pages, SSO).
- Otherwise: `node scripts/login.mjs --playwright-dir DIR --url <login page> --env-file <file> --user-key KEY --pass-key KEY --out sessions/env1-<role>.json`. It reads the values in-process and never prints them.
- If the form login fails (captcha, SSO, consent step), use `--manual`: a browser window opens and the user logs in.

Logging in may end other sessions of the same account (some backends allow one session per login). If a teammate may be running tests with these accounts, say so before logging in.

**Build**: `inventory` (next step) records version strings it finds on the page. Put each env's build in `meta.json`. A report without builds cannot be reproduced.

**Config** (when line 3 gave env files): `node scripts/env-keys-diff.mjs <file1> <file2> --name1 <env1> --name2 <env2> --out config-diff.json`. It prints keys that differ or exist on one side only. Values are shown only for keys that cannot be secrets or personal data (flags, numbers, URL origins). A differing flag is often the reason behind a difference, so keep this list at hand for the notes.

If the app exposes its own runtime config or feature-flag page, read that too. Test-runner env files usually hold accounts and URLs, while feature flags live in the deployed app's config.

## Step 3 — build the page map, then stop for the user (🔴 checkpoint)

1. For each env × role in scope: `node scripts/capture.mjs --mode inventory --playwright-dir DIR --base-url <url> --storage-state sessions/env1-<role>.json --out env1/<role>/inventory [--click-nav]`.
   - The script expands collapsed menu groups and lists every menu link with its group trail.
   - It takes `nav.jpg`.
   - Use `--click-nav` when menu items are buttons without links.
   - Look at `nav.jpg` as well: custom menus can hide items the script misses.
2. Write `pages.json`: one entry per logical page in scope (format below). Match pages of the two envs in this order:
   1. module and feature names from line 5;
   2. the same route;
   3. the same menu label;
   4. the same page heading.

   A page found on one side only gets `url1` or `url2` null. A pair you are not sure of gets `"match": "unsure"`.
3. Add the second-level pages the scope needs: detail pages, drawers, tabs reached by a button. Find them from the test cases, or by opening a row link (a GET).
4. **Stop and show the user** a list built from `pages.json`:
   - counts per role and module;
   - every page found on one side only;
   - every `unsure` pair;
   - how many pages will be captured.

   Wait for corrections. A wrong match makes a whole page read as "หายไป" plus "เพิ่มใหม่", and the user knows which menus were renamed.

`pages.json` entry (only `id`, `role` and one URL are required):

```json
{
  "id": "admin-users",
  "role": "ผู้ดูแลระบบ",
  "module": "ผู้ใช้และสิทธิ์",
  "page": "ผู้ใช้และสิทธิ์ › ผู้ใช้ทั้งหมด",
  "level": 1,
  "url1": "/users",
  "url2": "/access/users",
  "match": "route",
  "wait": "tbody tr",
  "mask": ["tbody td:nth-child(2)", "tbody td:nth-child(3)"],
  "actions": [{ "name": "เปิดกล่องเรียง", "click": "role=combobox[name='เรียงตาม']", "close": true }],
  "tcs": ["TC-USR-004", "TC-USR-010"]
}
```

- `wait`: a selector that must appear before the screenshot.
- `mask`: selectors greyed out in screenshots (names, emails, phones, ids).
- `actions`: read-only steps that reveal hidden states, such as opening a dropdown, switching a tab, typing in a search box or hovering. Each step gets its own screenshot and snapshot. Allowed keys: `click`, `hover`, `fill` + `value`, `press`, `goto`, then optional `waitFor`, `close: true` (press Escape afterwards) and `shot: false`.
- Side-specific overrides: `actions1` / `actions2`, `mask1` / `mask2`, `wait1` / `wait2`.

## Step 4 — capture both sides

For each env × role:

```
node scripts/capture.mjs --mode capture --playwright-dir DIR --base-url <url> --storage-state sessions/env1-<role>.json \
  --pages pages.json --side 1 --role "<role>" --out env1/<role> [--api] [--mask "<selector>"]
```

- Use `--side 2` and the Env 2 values for the other side.
- Add `--api` only when line 8 is ใช่.
- Use `--only <id>` to recapture single pages.

For each page the script writes:
- `<id>.jpg`, a 1920×1080 screenshot;
- `<id>.json`, a structure snapshot: breadcrumbs, headings, tabs, table columns with sort markers, buttons, form fields with labels and select options, open dropdown options and dialogs, alerts;
- with `--api`, the shape of each GET JSON response. The shape is field paths and types only, never values.

It also lists every write request it blocked. Read its console summary each time:
- `logged-out` means the session expired. Log in again, then rerun `--only` for the rest.
- `error` pages need a look before you trust their rows.

**Conditions.** A feature that appears only in some state (a button only on drafts, a column only for some role) needs data in that state on both sides. Look for it read-only: a filter, another record, another role. If one side has no such data, the row is **ตรวจไม่ได้** with that reason. It is not **หายไป**: missing data is not a missing feature, and reporting it as removed sends a developer after a bug that does not exist.

**Code (line 9).** When a branch or commit is given, read defaults and options that sit behind interactions from the code at that ref (`git show <ref>:<path>`), and mark those rows `"source": "โค้ด"`. Nothing is checked out or changed.

**Figma (line 4).** Use the Figma tools to look at the frame for each page that differs. Figma MCP can hit rate limits; then use the Figma desktop app through computer use, if available, or leave the column empty and say so in the notes. Figma only fills the `figma` column (ตรง / ไม่ตรง / ไม่มีแบบ). The result always compares Env 1 with Env 2.

Before searching Figma, read the tickets from line 5. Many tickets say there is no Figma ("ไม่มี Figma ให้ยึดหน้าจอ") and describe the design as a table of the old screen and what changes. That table is the design reference: set `figma` to ไม่มีแบบ, and write in `spec` which env matches which side and the row it comes from. It also gives most of the causes for the notes, and tells you whether an odd-looking screen is the documented old layout rather than a bug.

**Parallel work.** By default, capture in this session, one env × role after another. If there are more than about 40 pages per env, offer one subagent per env × role and let the user choose: it is faster but costs more tokens. Each subagent gets its `pages.json` slice, its session file and its own output folder.

## Step 5 — compare and write `rows.json`

For each page pair, compare the dimensions from line 7. Use both the structure snapshots and the screenshots. Open the screenshots of every page that differs: the snapshot misses hand-built widgets, such as a custom sort button or a chip filter. Write one row per feature (format in `references/output.md`).

How to judge:
- **Compare structure, not data.** Row counts, names, dates and totals differ between environments by nature. Columns, options, buttons, labels, defaults, validation and conditions are what count.
- **One row per feature, not per page.** "การเรียง", "ตัวกรอง สถานะ", "ปุ่ม ส่งออก" and "คอลัมน์ตาราง" are separate rows, because each can have its own result, reason and test cases.
- **The results:**

  | Result | Use when |
  |---|---|
  | เหมือนเดิม | same on both sides |
  | เปลี่ยน | exists on both sides but differs |
  | หายไป | in Env 1, not in Env 2 |
  | เพิ่มใหม่ | in Env 2 only |
  | ย้ายที่ | the same thing at another menu, route or position; set `page2` |
  | ตรวจไม่ได้ | could not be seen, with the reason |

- **Every row that is not เหมือนเดิม needs a note.** The note says what changed and, when known, why: a flag from the config diff, a ticket or BA decision from line 5, a code change from line 9. Do not invent a cause. Write "ยังไม่ทราบสาเหตุ" instead, because a guessed cause gets forwarded as fact.
- **Test cases (line 5).** For rows that are เปลี่ยน / หายไป / ย้ายที่, list in `tcs` the cases whose steps or expected results use that feature. This tells the user which test cases need updating.
- **Before calling something หายไป,** check the Env 2 screenshot yourself: the menu, the page, any tab or dropdown where it could have moved. If it turns up elsewhere, the row is ย้ายที่.
- **An empty list is not proof of anything.** When one side shows "no data" where the other has rows, check the API status of that page, e.g. with a short Playwright script that logs GET responses. A 500 shown as an empty state is a different finding from a real empty list. Write it as ตรวจไม่ได้ with the endpoint and status, and keep it apart from the features the empty list hides.
- **Features hidden by missing data:** pagers, count bars, row buttons and sort can still be checked in the code at that side's build. The build string often carries the commit, e.g. `22.34.0-015a12d9`. Read it with `git show <commit>:<path>` and mark the row `"source": "โค้ด"`.
- **`sortable` in a snapshot is a hint.** Before reporting a sort difference, click the header once on each side (read-only) and see whether the order or `aria-sort` changes. Some tables put `aria-sort="none"` on headers that cannot sort.

**API rows (line 8 = ใช่).** Run:

```
node scripts/api-shape-diff.mjs --dir1 env1 --dir2 env2 --pages pages.json --out api-rows.json
```

It writes one row per endpoint per page. It compares field paths, types, query parameters and status codes, never values. It reports two cases as uncertain rather than changed:
- a list that is empty on one side ("ตรวจไม่ได้เพราะรายการว่างฝั่งหนึ่ง");
- fields that differ only by null.

Read its `เปลี่ยน` rows and add the cause to the note when you know it. An endpoint reported as หายไป on one side and เพิ่มใหม่ on the other is often a renamed path: merge the two into one เปลี่ยน row.

The script writes one row per endpoint per page, so endpoints that every page calls (session, profile, notifications, config) repeat once per page. A 17-page run gave 199 rows. Before building, write a condensed file instead:
- one row per shared endpoint;
- one row per module endpoint, or per renamed pair;
- each row keeps the counts, status and query of both sides.

Pass it to `build-report.mjs` in place of the raw file.

Two cheap read-only checks make these rows much more useful:
- **Status 4xx/5xx on one side:** GET the other side's path on that backend too. A 404 means the backend lacks that path. A 500 on the shared path is a failure. Put the error body's `requestId` in the note, so a developer can find it in the logs.
- **The app's runtime config endpoint** (e.g. `/env/<app>`), when it differs: read the values of on/off flags only. A flag that one side lacks is often the cause of a whole module's UI differences.

## Step 6 — show the list before publishing (🔴 checkpoint)

In chat, show:
1. totals per result per role;
2. every row that is not เหมือนเดิม: role · page · feature · Env 1 → Env 2 · note;
3. the ตรวจไม่ได้ rows with their reasons;
4. pages with capture errors.

Ask for corrections and wait. The user often knows about renamed menus, BA decisions, and data on one env that is just test leftovers.

## Step 7 — build and publish the artifact

1. Write `meta.json`:
   - `title` states the finding, for example "dev2 เปลี่ยน 14 จุดจาก staging: การเรียงในธนาคารหน่วยกิตกลายเป็นกล่องเลือก". A title like "รายงานเปรียบเทียบ" tells the reader nothing.
   - `summary` is two or three sentences on what matters most.
   - Also fill `env1` / `env2` (`name`, `url`, `build`), `captured` (Thai date), `scope`, `dimensions`, `api`, `roles` in display order, and `notes`. Notes cover what was not checked and why, where test data in the images comes from, and which rows came from code.
2. Build:

   ```
   node scripts/build-report.mjs --rows rows.json [--rows api-rows.json] --meta meta.json --root <run folder> --out report
   ```

   It refuses to build when a row is missing its result, a needed note, `page2` for ย้ายที่, or an image file. It warns above 60 MB of images.
3. Look at `report/index.html` once. Check the masks: no real person's name, email, phone or ID may be readable. A report can be shared further than intended.
4. Call the artifact `guide` (intent `other`, then topic `pages`) if not done this session. Then publish with `publish_files`:
   - `report/index.html` as `index.html`, plus every file in `report/img/` as `img/<name>`;
   - the title from `meta.json`;
   - icon `compare`.
5. **Turn on saving** for the status and comment boxes (skip when `meta.triage` is `false`). Every row that is not เหมือนเดิม gets a status (To-do, In-progress, Waiting for confirm BA, Bug, Improvement, Not bug, Done) and a comment box, kept in the artifact's database so the team sees one shared state.
   - New artifact: publish first, then `declare_capabilities` with `{"db": {}, "user": {"scopes": ["profile"]}}`. `user` puts the saver's name next to "บันทึกล่าสุด".
   - Updating an artifact that already declares them: publish only. Keep the row `id`s of the earlier build, because each saved status is keyed on its row id (`triage/<id>`). A renamed id loses its status and comment.
   - Then `db_list` the `triage` collection once to see that the database answers. Do not write starter data: a row with no document shows To-do.
   - Do not test a save on the real page: test data would land in what the team shares.
6. Reply with:
   - the link;
   - the totals per result;
   - the three to five most important differences;
   - how many rows are ตรวจไม่ได้ and why;
   - the run folder path;
   - with status boxes on: the owner can save at once, and teammates save only at Contributor level or above (Viewers see the boxes locked). Claude cannot change sharing, so the user sets that in the Share menu. A page with a database also gets no automatic link-preview picture; the user can set one from the Share menu.

   Suggest deleting `sessions/` now that the run is over.

The artifact is the only deliverable: no CSV and no sheet. The run folder keeps the raw captures in case a row needs rechecking.

## When something goes wrong

| Output | Do this |
|---|---|
| `Playwright not found from …` | Point `--playwright-dir` at a folder where Playwright is installed. Ask before installing |
| `Login failed at /login` | Wrong key names, or the page needs a consent step, captcha or SSO: retry with `--manual` |
| `LOGGED-OUT <id>` during capture | Session expired or was taken by another login. Log in again, then `--only` the remaining ids |
| `Blocked N write request(s)` while just opening a page | The app reads with POST (search, GraphQL). If the page breaks without it, show the user the blocked URLs. Allow only those read endpoints with `--allow-post "<glob>"` after the user agrees |
| Page `error` / blank screenshot | Add a `wait` selector, or check the URL in the env by hand. If it stays blank, log the page's GET responses: a 4xx/5xx from the API makes the row ตรวจไม่ได้ with that endpoint |
| Every page lands on another host, or `LOGGED-OUT … token refresh was blocked` | The access token expired and its refresh is a POST the guard blocks. Log in again right before each capture, since a token often lasts about an hour. Check `finalUrl` in the page files before trusting a run |
| Inventory finds 0 links | The menu is tab buttons or a dropdown outside `nav`/`aside`. Retry with `--click-nav`, or click each menu item in a short script and record the URL. The app's router file (e.g. `*.routes.tsx`) lists the routes to match |
| `Not built: … needs a note` | Fill the note. Every difference needs a reason or "ยังไม่ทราบสาเหตุ" |
| Images above 60 MB | Drop images from เหมือนเดิม rows, or capture fewer action screenshots |
| `Not built: … id may use only letters, digits and _ ~ : @ + . -` | Rename the row id. Ids become the keys of saved statuses, so keep `r001`-style ids and never reuse one for another feature |
| Status boxes say "คุณดูได้อย่างเดียว" or stay locked | The viewer is a Viewer or Commenter. The user gives Contributor in the Share menu. "เปิดหน้านี้ใน claude.ai" means the page was opened as a local file, where nothing saves |
| `Cannot attach …: only files this session is allowed to read` | The run folder is outside the session's folders. Copy `report/` into the session scratchpad and publish from there, or ask the user to `/add-dir` the run folder |
| A name still readable after masking | Detail pages repeat the person in fields such as ชื่อ-นามสกุล, a byline or an attachment name. Header masks miss these, so open every level-2 image before publishing |

## References

- `references/output.md`: fields of `rows.json` and `meta.json`, example rows, and how the artifact lays them out. Read it before writing rows.
- `references/safety.md`: read-only rules, env files and secrets, sessions, production, and personal data in screenshots. Read it before the first login of a run.
