#!/usr/bin/env node
// Builds the artifact folder (index.html + img/) from rows.json and meta.json, and checks the rows first.
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from './lib.mjs'

const USAGE = `node build-report.mjs --rows rows.json [--rows api-rows.json] --meta meta.json --root RUN_FOLDER --out REPORT_FOLDER`
const RESULTS = ['เหมือนเดิม', 'เปลี่ยน', 'หายไป', 'เพิ่มใหม่', 'ย้ายที่', 'ตรวจไม่ได้']
const BUDGET = 60 * 1024 * 1024
// Row ids double as the keys of saved statuses and comments, so they must stay valid database path segments.
const ID_OK = /^[A-Za-z0-9_~:@+.-]{1,200}$/

const args = parseArgs(process.argv.slice(2), { multi: ['rows'] })
if (!args.rows.length || !args.meta || !args.root || !args.out) {
  console.error(USAGE)
  process.exit(2)
}

const here = path.dirname(fileURLToPath(import.meta.url))
const template = readFileSync(path.join(here, '..', 'assets', 'report.html'), 'utf8')
const meta = JSON.parse(readFileSync(args.meta, 'utf8'))
const rows = args.rows.flatMap((file) => JSON.parse(readFileSync(file, 'utf8')))

const problems = []
const warnings = []
const ids = new Set()
rows.forEach((row, i) => {
  const at = `row ${i + 1} (${row.id || 'no id'})`
  if (!row.id) problems.push(`${at}: no id`)
  else if (ids.has(row.id)) problems.push(`${at}: id used twice`)
  else if (!ID_OK.test(row.id) || row.id === '.' || row.id === '..') problems.push(`${at}: id may use only letters, digits and _ ~ : @ + . -`)
  ids.add(row.id)
  for (const field of ['role', 'page', 'feature', 'result']) if (!row[field]) problems.push(`${at}: no ${field}`)
  if (row.result && !RESULTS.includes(row.result)) problems.push(`${at}: result "${row.result}" is not one of ${RESULTS.join(' / ')}`)
  if (row.result && row.result !== 'เหมือนเดิม' && !String(row.note || '').trim()) problems.push(`${at}: result ${row.result} needs a note`)
  if (row.result === 'ย้ายที่' && !row.page2) problems.push(`${at}: ย้ายที่ needs page2 (where it is in Env 2)`)
  if (row.result === 'หายไป' && row.img1 && !row.img2 && row.kind !== 'api') warnings.push(`${at}: หายไป without an Env 2 image; make sure the Env 2 screen was looked at`)
  if (row.tcs && !Array.isArray(row.tcs)) problems.push(`${at}: tcs must be a list`)
})

const out = path.resolve(args.out)
mkdirSync(path.join(out, 'img'), { recursive: true })
const copied = new Map()
let bytes = 0
const place = (src, at) => {
  if (!src) return src
  if (copied.has(src)) return copied.get(src)
  const from = path.resolve(args.root, src)
  if (!existsSync(from)) {
    problems.push(`${at}: image not found: ${src}`)
    return undefined
  }
  const name = src.replace(/^[./]+/, '').replace(/[\\/]+/g, '__').replace(/[^A-Za-z0-9._-]/g, '_')
  copyFileSync(from, path.join(out, 'img', name))
  bytes += statSync(from).size
  copied.set(src, `img/${name}`)
  return `img/${name}`
}
const finalRows = rows.map((row, i) => {
  const at = `row ${i + 1} (${row.id || 'no id'})`
  const { detail, ...rest } = row
  return { ...rest, img1: place(row.img1, at), img2: place(row.img2, at) }
})

if (problems.length) {
  console.error(`Not built: ${problems.length} problem(s)`)
  for (const p of problems) console.error(`  - ${p}`)
  process.exit(1)
}

const json = (value) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
const n1 = meta.env1?.name || 'Env 1'
const n2 = meta.env2?.name || 'Env 2'
const title = meta.title || `เทียบ ${n1} กับ ${n2}`
const searchText = `รายงาน QA เทียบ ${n1} กับ ${n2} ทีละ role ทีละหน้า ว่าแต่ละ component feature และเงื่อนไขเหมือนเดิม เปลี่ยน หายไป เพิ่มใหม่ หรือย้ายที่ มีภาพหน้าจอสองฝั่งวางคู่กัน กรองตามผลและค้นหาชื่อหน้าได้ เป็นรายงาน diff ของสอง environment`

const html = template
  .replace('__TITLE__', escAttr(title))
  .replace('__SEARCH__', escAttr(meta.search || searchText).slice(0, 590))
  .replace('/*__ROWS__*/[]', json(finalRows))
  .replace('/*__META__*/{}', json(meta))
writeFileSync(path.join(out, 'index.html'), html)

const count = (r) => finalRows.filter((x) => x.result === r).length
console.log(`Built ${path.join(out, 'index.html')}`)
console.log(`Rows ${finalRows.length}: ${RESULTS.map((r) => `${r} ${count(r)}`).join(' · ')}`)
console.log(`Images ${copied.size}, ${(bytes / 1024 / 1024).toFixed(1)} MB`)
const tracked = meta.triage === false ? 0 : finalRows.filter((r) => r.result !== 'เหมือนเดิม').length
console.log(tracked ? `Status and comment boxes on ${tracked} rows: after the first publish, declare capabilities {db:{}, user:{scopes:["profile"]}}` : 'No status and comment boxes (meta.triage is false or every row is เหมือนเดิม)')
for (const w of warnings) console.log(`Warning: ${w}`)
if (bytes > BUDGET)
  console.log(`Warning: images exceed ${BUDGET / 1024 / 1024} MB; publish_files takes 64 MB per call. Drop images of เหมือนเดิม rows or recapture with a smaller viewport.`)
