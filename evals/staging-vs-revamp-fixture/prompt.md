---
tags: [skill-creator]
max_turns: 80
timeout_seconds: 1800
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

ช่วยเทียบเว็บเดิมกับเว็บใหม่ให้หน่อยว่าอะไรเปลี่ยนไปบ้าง เปิดเว็บทดสอบด้วย `node serve.mjs` ก่อน (รันค้างไว้)

1. Env ต้นฉบับ: http://127.0.0.1:4101 (old)
2. Env เปรียบเทียบ: http://127.0.0.1:4102 (new)
3. บัญชีและ config: accounts-old.txt / accounts-new.txt · key ADMIN_USERNAME, ADMIN_PASSWORD · อ่านไฟล์ได้เลย หน้า login อยู่ที่ /login
4. Figma: ไม่มี
5. เอกสารประกอบ: ไม่มี
6. ขอบเขต: ผู้ดูแลระบบ ทุกเมนู
7. เทียบเรื่องอะไร: ภาพรวม
8. ตรวจ API response ด้วย: ใช่
9. อื่นๆ: Playwright อยู่ที่ <PLAYWRIGHT_DIR> · ใช้โฟลเดอร์ทำงาน ./run แทน ~/Documents · ไม่ต้องหยุดรอผมที่ checkpoint ทำต่อจนจบได้เลย และยังไม่ต้อง publish artifact แค่ build report ไว้ใน ./run/report

Input files: serve.mjs, accounts-old.txt, accounts-new.txt
