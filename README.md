# qa-skill-feature-diff

Claude skill สำหรับ QA: เทียบเว็บแอปเดียวกันสอง environment หรือสองเวอร์ชัน (Env 1 = ต้นฉบับ, Env 2 = ที่ใช้เทียบ เช่น staging กับ dev2, UAT กับ prod, UI เดิมกับ revamp) แล้วรายงานทีละ role › module › หน้า › feature ว่า **เหมือนเดิม · เปลี่ยน · หายไป · เพิ่มใหม่ · ย้ายที่ · ตรวจไม่ได้** พร้อมภาพหน้าจอทั้งสองฝั่ง เหตุผล และ test case ที่ได้รับผลกระทบ เลือกเทียบโครงสร้าง API response ได้ด้วย

ผลงานมีอย่างเดียวคือหน้า artifact หนึ่งหน้า ไม่มี CSV หรือชีต

## หน้า report

- ตัวเลขแต่ละผลด้านบนกดได้ พาไปส่วน "แยกตามผล" ที่รวมทุกรายการของผลนั้น กดชื่อรายการเพื่อไปดูรายละเอียด และกดป้ายผลบนรายการเพื่อกลับมา
- ทุกรายการที่ไม่ใช่ เหมือนเดิม มีช่องให้ทีมติดตามงาน:
  - dropdown สถานะ (To-do, In-progress, Waiting for confirm BA, Bug, Improvement, Not bug, Done) เลือกแล้วบันทึกทันที
  - ช่องความเห็นพร้อมปุ่ม บันทึก (หรือ Ctrl/⌘ + Enter)
  - บอกว่าใครบันทึกล่าสุดเมื่อไร
- ทุกอย่างบันทึกในที่เก็บข้อมูลของ artifact ทุกคนที่เปิดหน้าเห็นค่าเดียวกันทันที คนที่จะบันทึกได้ต้องมีสิทธิ์ Contributor ขึ้นไป ถ้าไม่ต้องการช่องเหล่านี้ ใส่ `"triage": false` ใน `meta.json`

## ทำงานอย่างไร

```mermaid
flowchart LR
    A[ถามขอบเขต<br/>env · บัญชี · role · module] --> B[login.mjs<br/>session ต่อ env × role]
    B --> C[capture.mjs --mode inventory<br/>แผนที่หน้า pages.json]
    C -->|ผู้ใช้ตรวจ| D[capture.mjs --mode capture<br/>ภาพ + โครงสร้าง + API shape]
    D --> E[rows.json<br/>+ api-shape-diff.mjs]
    E -->|ผู้ใช้ตรวจ| F[build-report.mjs<br/>report/index.html]
    F --> G[artifact]
```

- **อ่านอย่างเดียวทั้งสองฝั่ง:** `capture.mjs` ยกเลิกทุกคำขอที่ไม่ใช่ GET / HEAD / OPTIONS และไม่ mock response
- **ไม่แสดงรหัสผ่านหรือ token:** `login.mjs` อ่านค่าจากไฟล์ env ในตัวสคริปต์ และ `env-keys-diff.mjs` แสดงค่าเฉพาะ key ที่ไม่ใช่ความลับ (flag ตัวเลข origin ของ URL)
- **หยุดให้ผู้ใช้ตรวจ 2 จุด:** หลังทำแผนที่หน้า และก่อน publish

## ติดตั้ง

```sh
git clone https://github.com/saran-skilllane/qa-skill-feature-diff.git ~/.claude/skills/qa-skill-feature-diff
```

ต้องมี:
- Node.js (ทดสอบบน Node 24)
- โฟลเดอร์ที่ติดตั้ง Playwright ไว้แล้ว ส่งให้ทุกสคริปต์ด้วย `--playwright-dir` (skill จะถามก่อนติดตั้งอะไรเพิ่ม)
- Claude Code ที่ publish artifact ได้ (`publish_files`) สำหรับขั้นสุดท้าย

## ใช้งาน

พิมพ์ใน Claude Code เช่น

> เทียบ dev2 กับ staging ว่า module ธนาคารหน่วยกิตของนักเรียนอะไรเปลี่ยนบ้าง

skill จะถาม 9 ข้อก่อนเริ่ม (URL ทั้งสองฝั่ง ไฟล์ env และชื่อ key บัญชี Figma เอกสาร ขอบเขต เรื่องที่เทียบ API branch)

## ไฟล์

| Path | คืออะไร |
|---|---|
| `SKILL.md` | ขั้นตอนทั้งหมดที่ Claude ทำตาม |
| `references/output.md` | field ของ `rows.json` / `meta.json` และตัวอย่าง |
| `references/safety.md` | กฎอ่านอย่างเดียว ไฟล์ env session production และการปิดข้อมูลส่วนบุคคลในภาพ |
| `scripts/login.mjs` | login แบบฟอร์ม แบบ API หรือให้ผู้ใช้ login เอง แล้วเก็บ storage state |
| `scripts/capture.mjs` | `inventory` = รายการเมนู · `capture` = ภาพ 1920×1080 + โครงสร้างหน้า + รูปร่าง API |
| `scripts/api-shape-diff.mjs` | เทียบชื่อ field ชนิด query และ status ของ API (ไม่เทียบค่า) |
| `scripts/env-keys-diff.mjs` | เทียบ key ของไฟล์ env สองไฟล์ |
| `scripts/build-report.mjs` + `assets/report.html` | สร้างหน้า report ตรวจว่าทุกแถวมีผล เหตุผล ภาพ และ id ที่ใช้เป็น key ได้ ส่วนสถานะและความเห็นของทีมอยู่ใน `assets/report.html` |
| `evals/` | test case ของ skill ในรูปแบบ case folder ของ skill-creator |

## Evals

- `asks-before-running`: ขอเทียบแบบไม่บอกรายละเอียด skill ต้องถามก่อนและไม่รันอะไร
- `staging-vs-revamp-fixture`: เว็บจำลองสองเวอร์ชันใน `files/serve.mjs` (บัญชีใน `accounts-*.txt` เป็นค่าปลอม) ก่อนรันให้แทน `<PLAYWRIGHT_DIR>` ใน `prompt.md` ด้วยโฟลเดอร์ที่มี Playwright

ยังไม่ได้รัน eval ชุดนี้ skill ผ่านการใช้งานจริงมาแล้ว 1 รอบ (เทียบ 2 env ใน role นักเรียน 56 แถว รวม API)
