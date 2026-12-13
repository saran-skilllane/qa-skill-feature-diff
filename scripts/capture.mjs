#!/usr/bin/env node
// Read-only Playwright capture for qa-skill-feature-diff.
// Every request that is not GET/HEAD/OPTIONS is aborted unless it matches --allow-post.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  LOGIN_PATH,
  LOGOUT,
  globToRegex,
  loadPlaywright,
  normalisePath,
  parseArgs,
  requireArgs,
  shapeOf,
} from './lib.mjs'

const USAGE = `Inventory (menu links of one env x role):
  node capture.mjs --mode inventory --playwright-dir DIR --base-url URL --storage-state FILE --out DIR
                   [--start /path] [--click-nav]

Capture (pages of one env x role):
  node capture.mjs --mode capture --playwright-dir DIR --base-url URL --storage-state FILE --out DIR
                   --pages pages.json --side 1|2 [--role ROLE] [--only ID ...] [--api]
                   [--allow-post GLOB ...] [--mask SELECTOR ...] [--viewport 1920x1080] [--full-page]`

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

const args = parseArgs(process.argv.slice(2), {
  multi: ['allow-post', 'mask', 'only'],
  flags: ['api', 'click-nav', 'full-page', 'headed'],
})
requireArgs(
  args,
  ['mode', 'playwright-dir', 'base-url', 'storage-state', 'out'],
  USAGE,
)
if (!['inventory', 'capture'].includes(args.mode)) {
  console.error(USAGE)
  process.exit(2)
}

const base = new URL(args['base-url']).origin
const allowPost = args['allow-post'].map(globToRegex)
const [vw, vh] = (args.viewport || '1920x1080').split('x').map(Number)
mkdirSync(args.out, { recursive: true })

const { chromium } = loadPlaywright(args['playwright-dir'])
const browser = await chromium.launch({ headless: !args.headed })
const context = await browser.newContext({
  storageState: args['storage-state'],
  viewport: { width: vw, height: vh },
  serviceWorkers: 'block',
  locale: 'th-TH',
})

try {
  if (args.mode === 'inventory') await inventory()
  else await capture()
} catch (error) {
  if (!error.reported) console.error(String(error.stack || error))
  process.exitCode ||= 1
} finally {
  await browser.close()
}

function guardWrites(page, blocked) {
  return page.route('**/*', (route) => {
    const request = route.request()
    const method = request.method()
    if (
      SAFE_METHODS.has(method) ||
      allowPost.some((re) => re.test(request.url()))
    )
      return route.continue()
    blocked.push({ method, url: request.url().split('?')[0] })
    return route.abort('blockedbyclient')
  })
}

async function settle(page, waitSelector) {
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {})
  if (waitSelector)
    await page.locator(waitSelector).first().waitFor({ timeout: 15000 })
  await page.waitForTimeout(400)
}

async function shot(page, file, maskSelectors) {
  await page.screenshot({
    path: file,
    type: 'jpeg',
    quality: 70,
    fullPage: !!args['full-page'],
    mask: maskSelectors.map((selector) => page.locator(selector)),
    maskColor: '#8a8f98',
  })
  return path.basename(file)
}

// An expired session often sends the app to another host (a landing page or SSO), not to /login.
function loggedOut(requestedPath, page) {
  const now = new URL(page.url())
  if (now.origin !== base) return true
  return LOGIN_PATH.test(now.pathname) && !LOGIN_PATH.test(requestedPath)
}

async function expandNav(page) {
  const toggles =
    'nav [aria-expanded="false"], aside [aria-expanded="false"], [role=navigation] [aria-expanded="false"]'
  for (let round = 0; round < 4; round++) {
    const list = page.locator(toggles)
    const count = Math.min(await list.count(), 60)
    if (!count) return
    let clicked = 0
    for (let i = count - 1; i >= 0; i--) {
      const item = list.nth(i)
      const label = (await item.innerText().catch(() => '')) || ''
      if (LOGOUT.test(label)) continue
      if (
        await item.click({ timeout: 2000 }).then(
          () => true,
          () => false,
        )
      )
        clicked++
      await page.waitForTimeout(120)
    }
    if (!clicked) return
  }
}

async function inventory() {
  const blocked = []
  const page = await context.newPage()
  await guardWrites(page, blocked)
  const start = args.start || '/'
  await page.goto(new URL(start, base).href, { waitUntil: 'domcontentloaded' })
  await settle(page)
  if (loggedOut(start, page))
    fail(
      `Session is logged out: ${page.url()}. Log in again for this env and role.`,
    )
  await expandNav(page)

  const facts = await page.evaluate(() => {
    const clean = (s) => (s || '').replace(/\s+/g, ' ').trim()
    const roots = [
      ...document.querySelectorAll(
        'nav, aside, [role=navigation], [role=menu], [role=tree]',
      ),
    ]
    const trailOf = (el) => {
      const trail = []
      for (
        let node = el.parentElement;
        node && !roots.includes(node);
        node = node.parentElement
      ) {
        if (
          !['UL', 'OL'].includes(node.tagName) &&
          node.getAttribute('role') !== 'group'
        )
          continue
        const header = node.previousElementSibling
        const label = clean(
          header?.innerText || header?.getAttribute('aria-label'),
        )
        if (label && label.length < 80) trail.unshift(label)
      }
      return trail
    }
    const links = new Map()
    for (const root of roots)
      for (const a of root.querySelectorAll('a[href]')) {
        const u = new URL(a.href, location.href)
        if (u.origin !== location.origin) continue
        const key = u.pathname + u.search
        if (!links.has(key))
          links.set(key, {
            path: key,
            text: clean(a.innerText || a.getAttribute('aria-label')),
            trail: trailOf(a),
          })
      }
    const buttons = new Set()
    for (const root of roots)
      for (const el of root.querySelectorAll(
        '[role=menuitem], [role=treeitem], button',
      )) {
        if (
          el.closest('a[href]') ||
          el.querySelector('a[href]') ||
          el.hasAttribute('aria-expanded')
        )
          continue
        const text = clean(el.innerText || el.getAttribute('aria-label'))
        if (text && text.length < 80) buttons.add(text)
      }
    const build = new Set()
    for (const m of document.querySelectorAll(
      'meta[name*=version i], meta[name*=build i]',
    ))
      build.add(m.content)
    const re = /\bv?\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?\b/g
    for (const el of document.querySelectorAll(
      'footer, [class*=version i], [class*=build i], [id*=version i]',
    ))
      for (const m of (el.innerText || '').matchAll(re)) build.add(m[0])
    return {
      title: document.title,
      links: [...links.values()],
      navButtons: [...buttons],
      build: [...build].slice(0, 10),
    }
  })

  for (const link of facts.links)
    if (LOGOUT.test(`${link.text} ${link.path}`)) link.logout = true
  const navButtons = []
  if (args['click-nav']) {
    for (const text of facts.navButtons.slice(0, 80)) {
      if (LOGOUT.test(text)) {
        navButtons.push({ text, skipped: 'logout' })
        continue
      }
      await page.goto(new URL(start, base).href, {
        waitUntil: 'domcontentloaded',
      })
      await settle(page)
      await expandNav(page)
      const before = page.url()
      const target = page
        .locator('nav, aside, [role=navigation]')
        .getByText(text, { exact: true })
        .first()
      const ok = await target.click({ timeout: 3000 }).then(
        () => true,
        () => false,
      )
      await settle(page)
      const after = new URL(page.url())
      navButtons.push({
        text,
        path:
          ok && page.url() !== before ? after.pathname + after.search : null,
      })
    }
  }

  await page.goto(new URL(start, base).href, { waitUntil: 'domcontentloaded' })
  await settle(page)
  await expandNav(page)
  const navShot = await shot(page, path.join(args.out, 'nav.jpg'), args.mask)
  const result = {
    base,
    start,
    finalUrl: page.url(),
    title: facts.title,
    build: facts.build,
    links: facts.links,
    navButtons: args['click-nav']
      ? navButtons
      : facts.navButtons.map((text) => ({ text })),
    blocked,
    shot: navShot,
  }
  writeFileSync(
    path.join(args.out, 'inventory.json'),
    JSON.stringify(result, null, 2),
  )
  console.log(
    `Inventory ${base}: ${result.links.length} links, ${result.navButtons.length} nav buttons, build ${facts.build.join(', ') || '-'}`,
  )
  console.log(`Wrote ${path.join(args.out, 'inventory.json')} and nav.jpg`)
  if (blocked.length)
    console.log(
      `Blocked ${blocked.length} write request(s): ${blocked.map((b) => `${b.method} ${b.url}`).join(', ')}`,
    )
}

async function capture() {
  requireArgs(args, ['pages', 'side'], USAGE)
  const side = String(args.side)
  if (!['1', '2'].includes(side)) fail('--side must be 1 or 2')
  const all = JSON.parse(readFileSync(args.pages, 'utf8'))
  const entries = all.filter(
    (entry) =>
      (!args.role || entry.role === args.role) &&
      (!args.only.length || args.only.includes(entry.id)),
  )
  if (!entries.length) fail('No page in --pages matches --role / --only')

  const summary = []
  for (const entry of entries) {
    const record = await capturePage(entry, side)
    writeFileSync(
      path.join(args.out, `${entry.id}.json`),
      JSON.stringify(record, null, 2),
    )
    summary.push({
      id: entry.id,
      status: record.status,
      url: record.url,
      shot: record.shot || null,
      actions:
        record.actions.filter((a) => a.ok).length + '/' + record.actions.length,
      api: record.api.length,
      blocked: record.blocked.length,
      error: record.error || null,
    })
    const flag = record.status === 'ok' ? 'ok ' : record.status.toUpperCase()
    console.log(
      `${flag} ${entry.id} ${record.url || '-'}${record.error ? `  (${record.error})` : ''}`,
    )
    if (record.status === 'logged-out') {
      writeFileSync(
        path.join(args.out, 'summary.json'),
        JSON.stringify(summary, null, 2),
      )
      const refreshBlocked = (record.blocked || []).some((b) =>
        /refresh|token/i.test(typeof b === 'string' ? b : b?.url || ''),
      )
      fail(
        `Session logged out at ${entry.id}. Log in again for this env and role, then rerun with --only for the rest.` +
          (refreshBlocked
            ? ' A token refresh (POST) was blocked just before: the access token expired. Log in right before each capture, or ask the user to allow that one endpoint with --allow-post.'
            : ''),
      )
    }
  }
  writeFileSync(
    path.join(args.out, 'summary.json'),
    JSON.stringify(summary, null, 2),
  )
  const count = (s) => summary.filter((x) => x.status === s).length
  console.log(
    `\nDone: ${count('ok')} ok, ${count('absent')} absent on this side, ${count('error')} error, ${count('skipped')} skipped`,
  )
  const writes = summary.reduce((n, x) => n + x.blocked, 0)
  if (writes)
    console.log(
      `Blocked ${writes} write request(s) in total; see "blocked" in each page file.`,
    )
}

async function capturePage(entry, side) {
  const url = entry[`url${side}`]
  const record = {
    id: entry.id,
    side: Number(side),
    role: entry.role || null,
    url: url || null,
    status: 'ok',
    actions: [],
    api: [],
    blocked: [],
  }
  if (!url) return { ...record, status: 'absent' }
  if (LOGOUT.test(url))
    return { ...record, status: 'skipped', error: 'looks like a logout URL' }

  const page = await context.newPage()
  const pending = []
  await guardWrites(page, record.blocked)
  if (args.api) {
    page.on('response', (response) => {
      const request = response.request()
      if (
        request.method() !== 'GET' ||
        !['xhr', 'fetch'].includes(request.resourceType())
      )
        return
      if (!(response.headers()['content-type'] || '').includes('json')) return
      pending.push(
        response
          .json()
          .then((body) => {
            const u = new URL(response.url())
            record.api.push({
              endpoint: `GET ${normalisePath(u.pathname)}`,
              host: u.host,
              status: response.status(),
              query: [...new Set(u.searchParams.keys())].sort(),
              shape: shapeOf(body),
            })
          })
          .catch(() => {}),
      )
    })
  }

  const masks = [...args.mask, ...(entry[`mask${side}`] || entry.mask || [])]
  const wait = entry[`wait${side}`] ?? entry.wait
  try {
    const response = await page.goto(new URL(url, base).href, {
      waitUntil: 'domcontentloaded',
      timeout: 45000,
    })
    record.httpStatus = response?.status() ?? null
    await settle(page, wait)
    record.finalUrl = page.url()
    if (loggedOut(new URL(url, base).pathname, page)) {
      record.status = 'logged-out'
      return record
    }
    record.shot = await shot(
      page,
      path.join(args.out, `${entry.id}.jpg`),
      masks,
    )
    record.structure = await page.evaluate(extractStructure)

    const actions = entry[`actions${side}`] || entry.actions || []
    for (const [index, action] of actions.entries()) {
      record.actions.push(await runAction(page, entry, action, index, masks))
    }
  } catch (error) {
    record.status = 'error'
    record.error = String(error.message || error).split('\n')[0]
  }
  await Promise.allSettled(pending)
  await page.close()
  return record
}

async function runAction(page, entry, action, index, masks) {
  const result = {
    n: index + 1,
    name: action.name || `step-${index + 1}`,
    ok: true,
  }
  const target = action.click || action.hover || action.fill || ''
  try {
    if (LOGOUT.test(target)) throw new Error('refused: looks like logout')
    if (action.click)
      await page.locator(action.click).first().click({ timeout: 8000 })
    else if (action.hover)
      await page.locator(action.hover).first().hover({ timeout: 8000 })
    else if (action.fill)
      await page
        .locator(action.fill)
        .first()
        .fill(String(action.value ?? ''), { timeout: 8000 })
    else if (action.press) await page.keyboard.press(action.press)
    else if (action.goto)
      await page.goto(new URL(action.goto, base).href, {
        waitUntil: 'domcontentloaded',
      })
    else throw new Error('action needs one of click, hover, fill, press, goto')
    await settle(page, action.waitFor)
    if (action.shot !== false)
      result.shot = await shot(
        page,
        path.join(args.out, `${entry.id}.a${index + 1}.jpg`),
        masks,
      )
    result.structure = await page.evaluate(extractStructure)
  } catch (error) {
    result.ok = false
    result.error = String(error.message || error).split('\n')[0]
  }
  if (action.close) await page.keyboard.press('Escape').catch(() => {})
  return result
}

function fail(message) {
  console.error(message)
  process.exitCode = 3
  throw Object.assign(new Error(message), { reported: true })
}

function extractStructure() {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim().slice(0, 160)
  const visible = (el) => {
    if (!el?.getBoundingClientRect) return false
    const r = el.getBoundingClientRect()
    if (r.width === 0 && r.height === 0) return false
    const s = getComputedStyle(el)
    return (
      s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'
    )
  }
  const text = (el) =>
    clean(
      el.innerText ||
        el.getAttribute('aria-label') ||
        el.getAttribute('title') ||
        '',
    )
  const uniq = (list) => [...new Set(list.filter(Boolean))]
  const root = document.querySelector('main, [role=main]') || document.body
  const inRoot = (sel) => [...root.querySelectorAll(sel)].filter(visible)
  const anywhere = (sel) => [...document.querySelectorAll(sel)].filter(visible)
  const outsideNav = (el) => !el.closest('nav, aside, [role=navigation]')
  const labelOf = (f) => {
    const aria = f.getAttribute('aria-label')
    if (aria) return clean(aria)
    const by = f.getAttribute('aria-labelledby')
    if (by)
      return clean(
        by
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.innerText || '')
          .join(' '),
      )
    if (f.id) {
      const label = document.querySelector(`label[for="${CSS.escape(f.id)}"]`)
      if (label) return text(label)
    }
    const wrap = f.closest('label')
    if (wrap) return text(wrap)
    const group = f.closest(
      '[class*="FormControl"], [class*="form-group"], [class*="field" i]',
    )
    const label = group?.querySelector('label, legend')
    if (label) return text(label)
    return clean(f.getAttribute('placeholder') || f.getAttribute('name') || '')
  }
  // aria-sort="none" and class names that merely contain "sort" (CSS hashes) appear on
  // headers that cannot be sorted, so only a sort control or an active sort counts.
  const sortable = (th) =>
    /^(ascending|descending)$/.test(th.getAttribute('aria-sort') || '') ||
    /sortable/i.test(th.className || '') ||
    !!th.querySelector(
      '[class*="SortLabel"], [class*="sortable" i], [aria-sort="ascending"], [aria-sort="descending"], button, svg[data-testid*="Arrow"], svg[data-testid*="Sort"]',
    )
  const tableSel = 'table, [role=table], [role=grid], [role=treegrid]'

  return {
    url: location.pathname + location.search,
    title: document.title,
    breadcrumbs: anywhere(
      '[aria-label*="breadcrumb" i] li, [class*="readcrumb"] li',
    )
      .map(text)
      .filter(Boolean),
    headings: inRoot('h1, h2, h3, h4, [role=heading]').map((h) => ({
      level: Number(h.getAttribute('aria-level') || h.tagName[1]) || null,
      text: text(h),
    })),
    tabs: inRoot('[role=tab]').map((t) => ({
      text: text(t),
      selected: t.getAttribute('aria-selected') === 'true',
    })),
    tables: inRoot(tableSel)
      .filter((t) => !t.parentElement?.closest(tableSel))
      .map((t) => ({
        columns: [...t.querySelectorAll('th, [role=columnheader]')]
          .filter(visible)
          .map((th) => ({
            text: text(th),
            sortable: sortable(th),
            sort:
              th.getAttribute('aria-sort') ||
              th.querySelector('[aria-sort]')?.getAttribute('aria-sort') ||
              null,
          })),
        hasRows:
          t.querySelectorAll('tbody tr, [role=rowgroup] [role=row]').length > 0,
      })),
    buttons: uniq(
      inRoot('button, [role=button], input[type=submit], input[type=button]')
        .filter((b) => outsideNav(b) && !b.closest('th, [role=columnheader]'))
        .map(text),
    ),
    fields: inRoot(
      'input:not([type=hidden]), select, textarea, [role=combobox], [role=searchbox], [role=switch], [role=checkbox], [role=radio]',
    )
      .filter(
        (f) =>
          !(
            f.tagName === 'INPUT' && f.parentElement?.closest('[role=combobox]')
          ),
      )
      .map((f) => {
        const role = f.getAttribute('role')
        const kind =
          role ||
          (f.tagName === 'INPUT' ? f.type || 'text' : f.tagName.toLowerCase())
        const field = {
          kind,
          label: labelOf(f),
          placeholder: clean(f.getAttribute('placeholder')) || null,
        }
        if (f.tagName === 'SELECT') {
          field.shown = clean(f.selectedOptions[0]?.text)
          field.options = [...f.options].map((o) => clean(o.text))
        } else if (role === 'combobox' && f.tagName !== 'INPUT')
          field.shown = text(f)
        else if (['checkbox', 'radio', 'switch'].includes(kind))
          field.shown = String(f.checked ?? f.getAttribute('aria-checked'))
        return field
      }),
    open: {
      options: uniq(
        anywhere(
          '[role=option], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox]',
        )
          .filter(outsideNav)
          .map(text),
      ),
      dialogs: anywhere('[role=dialog], [role=alertdialog], dialog[open]').map(
        (d) => ({
          title: text(
            d.querySelector('h1, h2, h3, [class*="Title"]') || d,
          ).slice(0, 120),
          buttons: uniq(
            [...d.querySelectorAll('button')].filter(visible).map(text),
          ),
        }),
      ),
    },
    alerts: uniq(anywhere('[role=alert], [role=status]').map(text)),
  }
}
