# Output: rows.json, meta.json and the artifact

`scripts/build-report.mjs` turns these two files into the artifact. It checks every row first and refuses to build when one is incomplete.

## rows.json: one array, one row per feature

| Field | Required | Content |
|---|---|---|
| `id` | yes | unique, e.g. `r001` (API rows from `api-shape-diff.mjs` use `api-001`). Letters, digits and `_ ~ : @ + . -` only: the id is also the key of the row's saved status and comment, so keep it the same when the report is rebuilt |
| `kind` | | `ui` (default) or `api` |
| `role` | yes | role as the user names it, e.g. `ผู้ดูแลระบบ` |
| `module` | | module/feature group; the artifact groups rows by it under each role |
| `page` | yes | menu path in Env 1 naming, `เมนู › หน้า` |
| `page2` | for ย้ายที่ | where it is in Env 2 |
| `level` | | `1` = in the menu, `2` = reached from a button inside a page |
| `feature` | yes | the component or feature: `การเรียงตาราง`, `ตัวกรอง สถานะ`, `ปุ่ม ส่งออก`, `คอลัมน์ตาราง`, `ฟอร์ม เพิ่มผู้ใช้`, `ข้อความเมื่อไม่มีข้อมูล`, `หน้า` (the page as a whole) |
| `condition` | | when it shows, e.g. `สถานะ = ฉบับร่าง`, `role ครูประจำชั้น`, `เปิด flag X` |
| `env1`, `env2` | yes | what each side shows, concrete: list the columns, options or labels and the default. `ไม่มี` when absent |
| `result` | yes | เหมือนเดิม · เปลี่ยน · หายไป · เพิ่มใหม่ · ย้ายที่ · ตรวจไม่ได้ |
| `note` | yes unless เหมือนเดิม | what changed and why (flag, ticket, BA decision, code), or `ยังไม่ทราบสาเหตุ`; for ตรวจไม่ได้, why it could not be seen |
| `figma` | | ตรง · ไม่ตรง · ไม่มีแบบ (Env 2 against its Figma), or empty |
| `spec` | | when the ticket is the design reference (no Figma, or a table of old vs new): which env matches it and where it says so, e.g. `dev2 ตรง ABC-123 Component Changes แถว 10 · dev3 ตรงของเดิม` |
| `tcs` | | list of test case ids that use this feature; fill it for เปลี่ยน / หายไป / ย้ายที่ |
| `source` | | หน้าจอ · โค้ด · API · Figma |
| `img1`, `img2` | | screenshot paths relative to the run folder, e.g. `env1/ผู้ดูแลระบบ/admin-users.a1.jpg`; use the action screenshot that shows the feature (an open dropdown) rather than the page screenshot when there is one |

Write `env1` / `env2` so that someone who never opened either env understands the difference without the images. `กดหัวคอลัมน์ได้ 3 คอลัมน์: ชื่อ (ค่าเริ่มต้น น้อยไปมาก), อีเมล, วันที่แก้ไข` is good. `มีการเรียง` is not.

### Example rows

```json
[
  {
    "id": "r001", "kind": "ui", "role": "ผู้ดูแลระบบ", "module": "ธนาคารหน่วยกิต",
    "page": "นักเรียนและหน่วยกิต › คำขอเทียบโอน", "level": 1, "feature": "การเรียงตาราง",
    "env1": "กดหัวคอลัมน์ได้ 6 คอลัมน์: เลขคำขอ, ชื่อ-นามสกุล, ชั้นปี, สถานะ, วันที่ขอเทียบโอน, อัปเดตล่าสุด",
    "env2": "กล่องเลือก ล่าสุด (ค่าเริ่มต้น) / เก่าสุด · หัวคอลัมน์กดไม่ได้",
    "result": "เปลี่ยน", "note": "มาจาก ABC-456 ซึ่งขัดกับที่ BA สรุปไว้ให้เป็นกดหัวคอลัมน์",
    "tcs": ["TC-REVCBT-012"], "source": "หน้าจอ",
    "img1": "env1/ผู้ดูแลระบบ/admin-cbt.jpg", "img2": "env2/ผู้ดูแลระบบ/admin-cbt.a1.jpg"
  },
  {
    "id": "r002", "kind": "ui", "role": "ครู", "module": "การสอนของฉัน",
    "page": "การสอนของฉัน › งานที่มอบหมาย", "level": 1, "feature": "ปุ่ม ตรวจงาน",
    "condition": "งานที่มีนักเรียนส่งแล้ว",
    "env1": "มีปุ่ม ตรวจงาน", "env2": "Env 2 ไม่มีงานที่นักเรียนส่งแล้วให้ดู",
    "result": "ตรวจไม่ได้", "note": "ไม่มีข้อมูลในสถานะนี้ใน Env 2 จึงยังไม่รู้ว่าปุ่มมีหรือไม่", "source": "หน้าจอ",
    "img1": "env1/ครู/t-assign.jpg"
  },
  {
    "id": "r003", "kind": "ui", "role": "ผู้ดูแลระบบ", "module": "ผู้ใช้และสิทธิ์",
    "page": "ผู้ใช้ › บทบาท", "page2": "ผู้ใช้และสิทธิ์ › บทบาทและสิทธิ์", "feature": "หน้า",
    "env1": "/roles ในกลุ่ม ผู้ใช้", "env2": "/access/roles ในกลุ่ม ผู้ใช้และสิทธิ์",
    "result": "ย้ายที่", "note": "ชื่อเมนูเปลี่ยน ตารางและปุ่มในหน้าเหมือนเดิม", "tcs": ["TC-ROL-001"], "source": "หน้าจอ",
    "img1": "env1/ผู้ดูแลระบบ/roles.jpg", "img2": "env2/ผู้ดูแลระบบ/roles.jpg"
  }
]
```

Leave out unchanged details that nobody asked about. Rows of เหมือนเดิม are worth writing for the dimensions in line 7, because "the sort on this page is unchanged" is an answer too. They do not need a note.

## meta.json

```json
{
  "title": "dev2 เปลี่ยน 14 จุดจาก staging: การเรียงในธนาคารหน่วยกิตกลายเป็นกล่องเลือก",
  "summary": "สองถึงสามประโยค: เรื่องที่สำคัญที่สุดและสิ่งที่ต้องทำต่อ",
  "env1": { "name": "staging", "url": "https://school-staging.example.go.th", "build": "22.55.0-1a2b3c4d" },
  "env2": { "name": "dev2", "url": "https://dev2.example.go.th", "build": "22.56.0-5e6f7a8b" },
  "captured": "12 ธ.ค. 2569",
  "scope": "ผู้ดูแลระบบ และครู · ธนาคารหน่วยกิต",
  "dimensions": "การเรียง ตัวกรอง ปุ่ม",
  "api": false,
  "roles": ["ผู้ดูแลระบบ", "ครู", "นักเรียน"],
  "notes": [
    "ชื่อ อีเมล และเบอร์โทรในภาพเป็นข้อมูลทดสอบ / ถูกปิดไว้",
    "แถวที่มีที่มา โค้ด อ่านจาก branch refactor/revamp-ui ที่ commit 6456b398",
    "ไม่ได้ตรวจหน้าชั้น 2 ของรายงาน เพราะต้องมีข้อมูลสอบที่ประกาศผลแล้ว"
  ]
}
```

`search` (optional) replaces the page's generated search description.

`triage` (optional) is `true` by default. Set it to `false` for a read-only report with no status and comment boxes; then skip `declare_capabilities` in Step 7.

## How the artifact shows it

- **Top:** the title (the finding), the summary, both envs with their builds, and a large count per result. Each count is a link to that result's list in "แยกตามผล". Under that, one bar per role split by result.
- **แยกตามผล:** one box per result listing every row (page · feature, role · module) as a link to the row. เหมือนเดิม is folded. A line above the boxes counts the team's statuses, and each listed row shows its status.
- **Navigation bar:** a link to แยกตามผล and a link per role, then filters. The result filter has ทั้งหมด / เฉพาะที่ต่าง / each result. The type filter (หน้าจอ / API) appears only when there are API rows. Search covers page, feature, notes and TC ids.
- **Body:** one section per role, then one group per module.
  - A row that differs and has images becomes a card with Env 1 and Env 2 side by side, plus its note, Figma, TC and source.
  - Other rows become compact lines with buttons that open the images.
  - Each row's result tag links back to its list in แยกตามผล. A link to a row that the filters hide clears the filters first.
  - Every row that is not เหมือนเดิม ends with a status box: a status dropdown (To-do, In-progress, Waiting for confirm BA, Bug, Improvement, Not bug, Done) that saves on change, a comment box with a บันทึก button (or Ctrl/⌘ + Enter), and "บันทึกล่าสุด <time> · <name>". The current status also shows as a chip beside the result tag.
  - Saved data lives in the artifact's database, collection `triage`, one document per row id: `{status, comment, by, at}`, where `by` is the saver's user id. Everyone who opens the page sees the same state live. Viewers below Contributor see it locked, and a local copy of the page shows "เปิดหน้านี้ใน claude.ai". Two people saving the same comment: the later save wins, and the page warns the person still typing.
- **Bottom:** the notes from `meta.json`.
