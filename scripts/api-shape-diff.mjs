#!/usr/bin/env node
// Compares the shape (field paths and types, never values) of the GET responses each page loaded in Env 1 and Env 2.
// Writes rows in the report's row format, one per endpoint per page.
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { mergeShapes, parseArgs } from './lib.mjs'

const USAGE = `node api-shape-diff.mjs --dir1 CAPTURE_DIR_ENV1 --dir2 CAPTURE_DIR_ENV2 --pages pages.json --out api-rows.json`

const args = parseArgs(process.argv.slice(2))
for (const name of ['dir1', 'dir2', 'pages', 'out'])
  if (!args[name]) {
    console.error(USAGE)
    process.exit(2)
  }

const pages = Object.fromEntries(
  JSON.parse(readFileSync(args.pages, 'utf8')).map((p) => [p.id, p]),
)

function records(dir) {
  const found = {}
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const file = path.join(d, name)
      if (statSync(file).isDirectory()) walk(file)
      else if (name.endsWith('.json')) {
        try {
          const record = JSON.parse(readFileSync(file, 'utf8'))
          if (record && record.id && Array.isArray(record.api))
            found[record.id] = record
        } catch {}
      }
    }
  }
  walk(dir)
  return found
}

function byEndpoint(record) {
  const groups = {}
  for (const call of record?.api || [])
    (groups[call.endpoint] ||= []).push(call)
  return Object.fromEntries(
    Object.entries(groups).map(([endpoint, calls]) => [
      endpoint,
      {
        shape: mergeShapes(calls.map((c) => c.shape)),
        query: [...new Set(calls.flatMap((c) => c.query))].sort(),
        status: [...new Set(calls.map((c) => c.status))].sort(),
      },
    ]),
  )
}

const arrayAncestors = (p) => {
  const list = []
  let i = p.indexOf('[]')
  while (i !== -1) {
    list.push(p.slice(0, i + 2))
    i = p.indexOf('[]', i + 2)
  }
  return list
}

function compare(a, b) {
  const keys1 = Object.keys(a.shape)
  const keys2 = Object.keys(b.shape)
  const has = (shape, prefix) =>
    Object.keys(shape).some(
      (k) =>
        k === prefix ||
        k.startsWith(prefix + '.') ||
        k.startsWith(prefix + '['),
    )
  const emptyArrayOn = (shape, p) =>
    arrayAncestors(p).some((anc) => (anc.slice(0, -2) || '$') in shape && !has(shape, anc))
  const out = {
    added: [],
    removed: [],
    noData: [],
    typeChanged: [],
    nullOnly: [],
  }
  for (const k of keys1)
    if (!(k in b.shape))
      (emptyArrayOn(b.shape, k) ? out.noData : out.removed).push(k)
  for (const k of keys2)
    if (!(k in a.shape))
      (emptyArrayOn(a.shape, k) ? out.noData : out.added).push(k)
  for (const k of keys1.filter((k) => k in b.shape)) {
    if (a.shape[k] === b.shape[k]) continue
    const strip = (t) =>
      t
        .split('|')
        .filter((x) => x !== 'null')
        .join('|')
    if (
      strip(a.shape[k]) === strip(b.shape[k]) ||
      !strip(a.shape[k]) ||
      !strip(b.shape[k])
    )
      out.nullOnly.push({ path: k, from: a.shape[k], to: b.shape[k] })
    else out.typeChanged.push({ path: k, from: a.shape[k], to: b.shape[k] })
  }
  const topMost = (list) => list.filter((p) => !list.some((q) => q !== p && (p.startsWith(q + '.') || p.startsWith(q + '['))))
  out.added = topMost(out.added)
  out.removed = topMost(out.removed)
  out.noData = topMost(out.noData)
  out.queryAdded = b.query.filter((q) => !a.query.includes(q))
  out.queryRemoved = a.query.filter((q) => !b.query.includes(q))
  out.statusChanged =
    a.status.join(',') !== b.status.join(',')
      ? { from: a.status, to: b.status }
      : null
  return out
}

const short = (list, n = 8) =>
  list.length > n
    ? `${list.slice(0, n).join(', ')} และอีก ${list.length - n}`
    : list.join(', ')

const recs1 = records(args.dir1)
const recs2 = records(args.dir2)
const ids = [...new Set([...Object.keys(recs1), ...Object.keys(recs2)])].sort()
const rows = []
let n = 0
const comparable = (id) => recs1[id]?.status === 'ok' && recs2[id]?.status === 'ok'
for (const id of ids.filter(comparable)) {
  const page = pages[id] || {}
  const e1 = byEndpoint(recs1[id])
  const e2 = byEndpoint(recs2[id])
  for (const endpoint of [
    ...new Set([...Object.keys(e1), ...Object.keys(e2)]),
  ].sort()) {
    const row = {
      id: `api-${String(++n).padStart(3, '0')}`,
      kind: 'api',
      role: page.role || '',
      module: page.module || '',
      page: page.page || id,
      pageId: id,
      level: page.level || 1,
      feature: endpoint,
      condition: '',
      source: 'API',
      tcs: page.tcs || [],
    }
    const a = e1[endpoint]
    const b = e2[endpoint]
    if (!a || !b) {
      const only = a || b
      rows.push({
        ...row,
        env1: a
          ? `${Object.keys(a.shape).length} field · status ${a.status.join(',')}`
          : 'ไม่ได้เรียก',
        env2: b
          ? `${Object.keys(b.shape).length} field · status ${b.status.join(',')}`
          : 'ไม่ได้เรียก',
        result: a ? 'หายไป' : 'เพิ่มใหม่',
        note: `หน้านี้${a ? 'ไม่ได้เรียก endpoint นี้แล้วใน Env 2' : 'เพิ่งเรียก endpoint นี้ใน Env 2'} (อาจเปลี่ยนชื่อ path: ตรวจกับ endpoint อื่นของหน้าเดียวกัน)`,
        detail: { fields: Object.keys(only.shape).length },
      })
      continue
    }
    const d = compare(a, b)
    const parts = []
    if (d.added.length) parts.push(`field ที่เพิ่ม: ${short(d.added)}`)
    if (d.removed.length) parts.push(`field ที่หาย: ${short(d.removed)}`)
    if (d.typeChanged.length)
      parts.push(
        `ชนิดเปลี่ยน: ${short(d.typeChanged.map((t) => `${t.path} (${t.from} → ${t.to})`))}`,
      )
    if (d.queryAdded.length)
      parts.push(`query ที่เพิ่ม: ${d.queryAdded.join(', ')}`)
    if (d.queryRemoved.length)
      parts.push(`query ที่หาย: ${d.queryRemoved.join(', ')}`)
    if (d.statusChanged)
      parts.push(
        `status ${d.statusChanged.from.join(',')} → ${d.statusChanged.to.join(',')}`,
      )
    const unsure = []
    if (d.noData.length)
      unsure.push(`ตรวจไม่ได้เพราะรายการว่างฝั่งหนึ่ง: ${short(d.noData)}`)
    if (d.nullOnly.length)
      unsure.push(
        `ต่างแค่ค่า null (อาจเป็นข้อมูลต่างกัน): ${short(d.nullOnly.map((t) => t.path))}`,
      )
    const changed = parts.length > 0
    rows.push({
      ...row,
      env1: `${Object.keys(a.shape).length} field · query ${a.query.join(', ') || '-'} · status ${a.status.join(',')}`,
      env2: `${Object.keys(b.shape).length} field · query ${b.query.join(', ') || '-'} · status ${b.status.join(',')}`,
      result: changed ? 'เปลี่ยน' : unsure.length ? 'ตรวจไม่ได้' : 'เหมือนเดิม',
      note: [...parts, ...unsure].join(' · '),
      detail: d,
    })
  }
}

writeFileSync(args.out, JSON.stringify(rows, null, 2))
const count = (r) => rows.filter((x) => x.result === r).length
console.log(
  `API rows: ${rows.length} · เหมือนเดิม ${count('เหมือนเดิม')} · เปลี่ยน ${count('เปลี่ยน')} · หายไป ${count('หายไป')} · เพิ่มใหม่ ${count('เพิ่มใหม่')} · ตรวจไม่ได้ ${count('ตรวจไม่ได้')}`,
)
const missing = ids.filter((id) => !comparable(id))
if (missing.length)
  console.log(
    `Pages not captured ok on both sides (no API compare): ${missing.join(', ')}`,
  )
console.log(`Wrote ${args.out}`)
