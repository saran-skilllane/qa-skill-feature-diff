#!/usr/bin/env node
// Compares two env files key by key. Prints values only for keys and values that cannot be secrets or personal data.
import { writeFileSync } from 'node:fs'
import { parseArgs, readEnvFile } from './lib.mjs'

const USAGE = `node env-keys-diff.mjs FILE1 FILE2 [--name1 staging] [--name2 dev2] [--out config-diff.json]`

const args = parseArgs(process.argv.slice(2))
if (args._.length !== 2) {
  console.error(USAGE)
  process.exit(2)
}
const [file1, file2] = args._
const name1 = args.name1 || 'Env 1'
const name2 = args.name2 || 'Env 2'

const SECRET_KEY =
  /PASS|SECRET|TOKEN|KEY|CREDENTIAL|PRIVATE|COOKIE|SESSION|AUTH|USER|LOGIN|EMAIL|MAIL|PHONE|TEL|OTP|SALT|SIGN|CERT|DSN|ACCOUNT|NAME|ID$/i

function showable(key, value) {
  if (SECRET_KEY.test(key)) return null
  if (value === '') return ''
  if (/@/.test(value)) return null
  if (/^https?:\/\//i.test(value)) {
    try {
      return new URL(value).origin
    } catch {
      return null
    }
  }
  if (/^(true|false|on|off|yes|no|enabled|disabled|\d{1,6})$/i.test(value))
    return value
  if (
    value.length <= 24 &&
    !/(?=.*\d)(?=.*[A-Za-z])[A-Za-z0-9+/_=-]{16,}/.test(value)
  )
    return value
  return null
}

const env1 = readEnvFile(file1)
const env2 = readEnvFile(file2)
const keys = [...new Set([...Object.keys(env1), ...Object.keys(env2)])].sort()

const rows = keys.map((key) => {
  const in1 = key in env1
  const in2 = key in env2
  const same = in1 && in2 && env1[key] === env2[key]
  const v1 = in1 ? showable(key, env1[key]) : undefined
  const v2 = in2 ? showable(key, env2[key]) : undefined
  return {
    key,
    status: !in1 ? 'only-2' : !in2 ? 'only-1' : same ? 'same' : 'different',
    value1: v1 === null ? '(hidden)' : v1,
    value2: v2 === null ? '(hidden)' : v2,
  }
})

const pick = (status) => rows.filter((r) => r.status === status)
const show = (v) => (v === undefined ? '-' : v === '' ? '(empty)' : v)
console.log(`Config ${name1} vs ${name2}: ${keys.length} keys`)
for (const [status, label] of [
  ['different', 'Different'],
  ['only-1', `Only in ${name1}`],
  ['only-2', `Only in ${name2}`],
]) {
  const list = pick(status)
  if (!list.length) continue
  console.log(`\n${label} (${list.length}):`)
  for (const r of list)
    console.log(`  ${r.key}: ${show(r.value1)} -> ${show(r.value2)}`)
}
console.log(`\nSame: ${pick('same').length} keys`)
if (args.out) {
  writeFileSync(args.out, JSON.stringify({ name1, name2, rows }, null, 2))
  console.log(`Wrote ${args.out}`)
}
