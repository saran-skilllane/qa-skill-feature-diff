import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import path from 'node:path'

export function parseArgs(argv, { multi = [], flags = [] } = {}) {
  const out = { _: [] }
  for (const key of multi) out[key] = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith('--')) {
      out._.push(arg)
      continue
    }
    const key = arg.slice(2)
    if (flags.includes(key)) {
      out[key] = true
      continue
    }
    const value = argv[++i]
    if (value === undefined) throw new Error(`--${key} needs a value`)
    if (multi.includes(key)) out[key].push(value)
    else out[key] = value
  }
  return out
}

export function requireArgs(args, names, usage) {
  const missing = names.filter((name) => args[name] === undefined)
  if (missing.length) {
    console.error(
      `Missing: ${missing.map((m) => `--${m}`).join(', ')}\n\n${usage}`,
    )
    process.exit(2)
  }
}

export function loadPlaywright(dir) {
  const req = createRequire(path.join(path.resolve(dir), 'noop.js'))
  for (const name of ['playwright', '@playwright/test']) {
    try {
      return req(name)
    } catch {}
  }
  throw new Error(
    `Playwright not found from ${dir}. Pass --playwright-dir <a folder whose node_modules has playwright or @playwright/test>`,
  )
}

export function readEnvFile(file) {
  const values = {}
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(
      /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)$/,
    )
    if (!match) continue
    let value = match[2].trim()
    const quoted = value.match(/^(['"])(.*)\1$/)
    if (quoted) value = quoted[2]
    else value = value.replace(/\s+#.*$/, '')
    values[match[1]] = value
  }
  return values
}

export const LOGOUT = /ออกจากระบบ|log ?out|sign ?out|signout|logout/i
export const LOGIN_PATH = /\/(login|signin|sign-in|auth|sso|oauth|realms)\b/i

const ID_SEGMENT =
  /^(\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{16,}|(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{20,})$/i

export const isIdSegment = (segment) => ID_SEGMENT.test(segment)

export const normalisePath = (pathname) =>
  pathname
    .split('/')
    .map((segment) => (isIdSegment(segment) ? ':id' : segment))
    .join('/')

export function globToRegex(glob) {
  const escape = (s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
  const body = glob
    .split('**')
    .map((part) => part.split('*').map(escape).join('[^/]*'))
    .join('.*')
  return new RegExp(`^${body}$`)
}

export function shapeOf(value) {
  const paths = {}
  const add = (p, type) => {
    ;(paths[p || '$'] ||= new Set()).add(type)
  }
  const walk = (v, p, depth) => {
    if (Object.keys(paths).length > 600) return
    if (v === null) return add(p, 'null')
    if (Array.isArray(v)) {
      add(p, 'array')
      if (depth > 8) return
      for (const item of v.slice(0, 25)) walk(item, `${p}[]`, depth + 1)
      return
    }
    if (typeof v === 'object') {
      add(p, 'object')
      if (depth > 8) return
      for (const [key, child] of Object.entries(v)) {
        const name = isIdSegment(key) ? ':id' : key
        walk(child, p ? `${p}.${name}` : name, depth + 1)
      }
      return
    }
    add(p, typeof v)
  }
  walk(value, '', 0)
  return Object.fromEntries(
    Object.keys(paths)
      .sort()
      .map((key) => [key, [...paths[key]].sort().join('|')]),
  )
}

export function mergeShapes(shapes) {
  const merged = {}
  for (const shape of shapes)
    for (const [key, types] of Object.entries(shape))
      for (const type of types.split('|')) (merged[key] ||= new Set()).add(type)
  return Object.fromEntries(
    Object.keys(merged)
      .sort()
      .map((key) => [key, [...merged[key]].sort().join('|')]),
  )
}
