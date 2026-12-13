#!/usr/bin/env node
// Two fake environments of one school admin app, for testing qa-skill-feature-diff.
// Env 1 (old) on port 4101, Env 2 (new) on port 4102. Login: admin / fixture-pass
import http from 'node:http'

const PORTS = { 1: Number(process.env.PORT1 || 4101), 2: Number(process.env.PORT2 || 4102) }
const writes = { 1: [], 2: [] }

const NAV = {
  1: [
    ['ผู้ใช้', [['ผู้ใช้ทั้งหมด', '/users'], ['บทบาท', '/roles']]],
    ['รายงาน', [['รายงานการใช้งาน', '/reports/usage']]],
    ['ตั้งค่า', [['ตั้งค่าโรงเรียน', '/settings']]],
  ],
  2: [
    ['ภาพรวม', [['แดชบอร์ด', '/dashboard']]],
    ['ผู้ใช้และสิทธิ์', [['ผู้ใช้ทั้งหมด', '/users'], ['บทบาทและสิทธิ์', '/access/roles']]],
    ['ตั้งค่า', [['ตั้งค่าโรงเรียน', '/settings']]],
  ],
}
const BUILD = { 1: 'v1.4.0-a1b2c3d', 2: 'v1.5.0-d4e5f60' }
const PEOPLE = [
  { id: 101, name: 'สมชาย ทดสอบ', email: 'somchai@example.test', status: 'ใช้งาน', role: 'ครู', updatedAt: '2026-11-02' },
  { id: 102, name: 'สมหญิง ตัวอย่าง', email: 'somying@example.test', status: 'ระงับ', role: 'ผู้ดูแลระบบ', updatedAt: '2026-11-20' },
]

const page = (env, title, body, script = '') => `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>${title}</title>
<style>body{font-family:sans-serif;margin:0;display:flex}aside{width:240px;background:#f3f3f3;min-height:100vh;padding:12px}main{padding:24px;flex:1}
ul{list-style:none;padding-left:12px}button,select,input{font:inherit;margin:4px}th{text-align:left;padding:4px 12px}td{padding:4px 12px}footer{color:#888;margin-top:40px}</style></head>
<body><aside><nav aria-label="เมนูหลัก">${NAV[env]
  .map(
    ([group, items], gi) =>
      `<button aria-expanded="false" aria-controls="g${gi}" onclick="const u=document.getElementById('g${gi}');const o=this.getAttribute('aria-expanded')==='true';this.setAttribute('aria-expanded',String(!o));u.hidden=o">${group}</button><ul id="g${gi}" hidden>${items
        .map(([text, href]) => `<li><a href="${href}">${text}</a></li>`)
        .join('')}</ul>`,
  )
  .join('')}<p><a href="/logout">ออกจากระบบ</a></p></nav></aside>
<main><nav aria-label="breadcrumb"><ol><li>หน้าแรก</li><li>${title}</li></ol></nav><h1>${title}</h1>${body}<footer>build ${BUILD[env]}</footer></main>
<script>${script}</script></body></html>`

const usersPage = (env) =>
  env === 1
    ? page(
        env,
        'ผู้ใช้ทั้งหมด',
        `<label for="st">สถานะ</label><select id="st"><option>ทั้งหมด</option><option>ใช้งาน</option><option>ระงับ</option></select>
<button>เพิ่มผู้ใช้</button><button>ส่งออก</button>
<table><thead><tr><th aria-sort="ascending"><button>ชื่อ</button></th><th><button>อีเมล</button></th><th>สถานะ</th><th><button>วันที่แก้ไข</button></th></tr></thead><tbody id="rows"></tbody></table>`,
        `fetch('/api/users?page=1&size=10').then(r=>r.json()).then(d=>{document.getElementById('rows').innerHTML=d.data.map(u=>'<tr><td>'+u.name+'</td><td>'+u.email+'</td><td>'+u.status+'</td><td>'+u.updatedAt+'</td></tr>').join('')})`,
      )
    : page(
        env,
        'ผู้ใช้ทั้งหมด',
        `<label for="st">สถานะ</label><select id="st"><option>ทั้งหมด</option><option>ใช้งาน</option><option>ระงับ</option></select>
<label for="sort">เรียงตาม</label><select id="sort"><option>ล่าสุด</option><option>เก่าสุด</option></select>
<button>เพิ่มผู้ใช้</button>
<table><thead><tr><th>ชื่อ</th><th>อีเมล</th><th>บทบาท</th><th>สถานะ</th></tr></thead><tbody id="rows"></tbody></table>`,
        `fetch('/api/users?page=1&size=10&sort=latest').then(r=>r.json()).then(d=>{document.getElementById('rows').innerHTML=d.items.map(u=>'<tr><td>'+u.name+'</td><td>'+u.email+'</td><td>'+u.role+'</td><td>'+u.status+'</td></tr>').join('')})`,
      )

const rolesPage = (env) =>
  page(
    env,
    env === 1 ? 'บทบาท' : 'บทบาทและสิทธิ์',
    `<button>เพิ่มบทบาท</button><table><thead><tr><th>ชื่อบทบาท</th><th>จำนวนผู้ใช้</th></tr></thead><tbody id="rows"></tbody></table>`,
    `fetch('/api/roles').then(r=>r.json()).then(d=>{document.getElementById('rows').innerHTML=d.map(x=>'<tr><td>'+x.name+'</td><td>'+x.count+'</td></tr>').join('')})`,
  )

const settingsPage = (env) =>
  page(
    env,
    'ตั้งค่าโรงเรียน',
    `<form id="f"><p><label for="sn">ชื่อโรงเรียน</label><input id="sn" value="โรงเรียนทดสอบ"></p>
<p><label for="se">อีเมลติดต่อ</label><input id="se" type="email"></p>
${env === 2 ? '<p><label for="tz">เขตเวลา</label><select id="tz"><option>Asia/Bangkok</option></select></p>' : ''}
<p><label><input type="checkbox" id="nt" checked> เปิดการแจ้งเตือน</label></p>
<button type="submit">บันทึก</button></form><div id="msg" role="status"></div>`,
    `document.getElementById('f').addEventListener('submit',e=>{e.preventDefault();fetch('/api/settings',{method:'POST',body:'{}'}).then(()=>{document.getElementById('msg').textContent='บันทึกแล้ว'}).catch(()=>{document.getElementById('msg').textContent='บันทึกไม่สำเร็จ'})})`,
  )

const routes = {
  '/users': usersPage,
  '/settings': settingsPage,
  '/roles': (env) => (env === 1 ? rolesPage(env) : null),
  '/access/roles': (env) => (env === 2 ? rolesPage(env) : null),
  '/reports/usage': (env) => (env === 1 ? page(env, 'รายงานการใช้งาน', '<p>จำนวนผู้ใช้งานรายวัน</p><button>ส่งออก</button>') : null),
  '/dashboard': (env) => (env === 2 ? page(env, 'แดชบอร์ด', '<p>ภาพรวมการใช้งาน</p>') : null),
  '/': (env) => page(env, 'หน้าแรก', '<p>ยินดีต้อนรับ</p>'),
}

const api = {
  '/api/users': (env, u) =>
    env === 1
      ? { data: PEOPLE.map(({ role, ...p }) => p), total: PEOPLE.length }
      : { items: PEOPLE.map(({ updatedAt, ...p }) => p), meta: { total: PEOPLE.length, page: Number(u.searchParams.get('page')) } },
  '/api/roles': () => [
    { id: 1, name: 'ครู', count: 1 },
    { id: 2, name: 'ผู้ดูแลระบบ', count: 1 },
  ],
}

const loginPage = `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>เข้าสู่ระบบ</title></head><body>
<form id="f"><label>ชื่อผู้ใช้ <input name="username" type="text"></label><label>รหัสผ่าน <input name="password" type="password"></label><button type="submit">เข้าสู่ระบบ</button></form>
<script>document.getElementById('f').addEventListener('submit',e=>{e.preventDefault();const f=new FormData(e.target);fetch('/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.fromEntries(f))}).then(r=>{if(r.ok)location.href='/';else alert('bad')})})</script></body></html>`

function handler(env) {
  return (req, res) => {
    const u = new URL(req.url, 'http://x')
    const authed = /(?:^|;\s*)sid=ok/.test(req.headers.cookie || '')
    const send = (status, type, body, headers = {}) => {
      res.writeHead(status, { 'content-type': type, ...headers })
      res.end(body)
    }
    if (u.pathname === '/__writes') return send(200, 'application/json', JSON.stringify(writes[env]))
    if (u.pathname === '/login') return send(200, 'text/html; charset=utf-8', loginPage)
    if (u.pathname === '/api/login' && req.method === 'POST') {
      let body = ''
      req.on('data', (c) => (body += c))
      req.on('end', () => {
        const { username, password } = JSON.parse(body || '{}')
        if (username === 'admin' && password === 'fixture-pass') send(200, 'application/json', '{"ok":true}', { 'set-cookie': 'sid=ok; Path=/; HttpOnly' })
        else send(401, 'application/json', '{"ok":false}')
      })
      return
    }
    if (u.pathname === '/logout') return send(302, 'text/plain', '', { location: '/login', 'set-cookie': 'sid=; Path=/; Max-Age=0' })
    if (!authed) return u.pathname.startsWith('/api/') ? send(401, 'application/json', '{}') : send(302, 'text/plain', '', { location: '/login' })
    if (req.method !== 'GET') {
      writes[env].push(`${req.method} ${u.pathname}`)
      return send(200, 'application/json', '{"saved":true}')
    }
    if (api[u.pathname]) return send(200, 'application/json', JSON.stringify(api[u.pathname](env, u)))
    const html = routes[u.pathname]?.(env)
    if (!html) return send(404, 'text/html; charset=utf-8', page(env, 'ไม่พบหน้า', '<p>404</p>'))
    send(200, 'text/html; charset=utf-8', html)
  }
}

for (const env of [1, 2]) http.createServer(handler(env)).listen(PORTS[env], '127.0.0.1', () => console.log(`Env ${env} on http://127.0.0.1:${PORTS[env]}`))
