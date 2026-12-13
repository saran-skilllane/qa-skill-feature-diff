#!/usr/bin/env node
// Logs one account into one env and saves a Playwright storage state.
// Reads the username and password from the env file in-process and never prints them.
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import {
  LOGIN_PATH,
  loadPlaywright,
  parseArgs,
  readEnvFile,
  requireArgs,
} from './lib.mjs'

const USAGE = `Form login (values read from the env file, never printed):
  node login.mjs --playwright-dir DIR --url LOGIN_PAGE_URL --env-file FILE --user-key KEY --pass-key KEY --out state.json
                 [--user-selector S] [--pass-selector S] [--submit-selector S] [--success-selector S]

API login (POST JSON to the app's login endpoint; the session cookies it sets are saved):
  node login.mjs --playwright-dir DIR --api-login https://api.example/auth/login-with-email --env-file FILE --user-key KEY --pass-key KEY --out state.json
                 [--body '{"email":"{user}","password":"{pass}"}']

Manual login (a browser window opens; the person logs in, the script waits up to 5 minutes):
  node login.mjs --playwright-dir DIR --url LOGIN_PAGE_URL --out state.json --manual [--success-selector S]`

const args = parseArgs(process.argv.slice(2), { flags: ['manual'] })
requireArgs(args, ['playwright-dir', 'out'], USAGE)
if (!args['api-login']) requireArgs(args, ['url'], USAGE)
if (!args.manual) requireArgs(args, ['env-file', 'user-key', 'pass-key'], USAGE)

const playwright = loadPlaywright(args['playwright-dir'])
const { chromium } = playwright

if (args['api-login']) {
  await apiLogin()
  process.exit(process.exitCode || 0)
}

async function apiLogin() {
  const env = readEnvFile(args['env-file'])
  const user = env[args['user-key']]
  const pass = env[args['pass-key']]
  if (!user || !pass) {
    console.error(`${args['user-key']} or ${args['pass-key']} is empty or missing in the env file`)
    process.exitCode = 1
    return
  }
  const template = args.body || '{"email":"{user}","password":"{pass}"}'
  const body = JSON.parse(template, (key, value) =>
    value === '{user}' ? user : value === '{pass}' ? pass : value,
  )
  const context = await playwright.request.newContext({ storageState: { cookies: [], origins: [] } })
  try {
    const response = await context.post(args['api-login'], { data: body })
    if (!response.ok()) {
      let message = ''
      try {
        message = String((await response.json()).message || '').slice(0, 160)
      } catch {}
      console.error(`API login failed: HTTP ${response.status()} ${message}`)
      process.exitCode = 1
      return
    }
    const state = await context.storageState()
    if (!state.cookies.length) {
      console.error('API login answered OK but set no cookies; this app may keep the session in localStorage: use the form or --manual login')
      process.exitCode = 1
      return
    }
    mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true })
    await context.storageState({ path: args.out })
    console.log(`Logged in via API (HTTP ${response.status()}); ${state.cookies.length} cookies saved to ${args.out}`)
    console.log('It holds a live session: keep it private, delete it after the run')
  } finally {
    await context.dispose()
  }
}
const browser = await chromium.launch({ headless: !args.manual })
const context = await browser.newContext({
  viewport: { width: 1920, height: 1080 },
  locale: 'th-TH',
})
const page = await context.newPage()

const loggedIn = async (timeout) => {
  if (args['success-selector']) {
    await page.locator(args['success-selector']).first().waitFor({ timeout })
    return
  }
  await page.waitForURL((url) => !LOGIN_PATH.test(url.pathname), { timeout })
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {})
}

try {
  await page.goto(args.url, { waitUntil: 'domcontentloaded' })
  if (args.manual) {
    console.log(
      'A browser window is open. Log in there; this script saves the session once you are past the login page.',
    )
    await loggedIn(5 * 60 * 1000)
  } else {
    const env = readEnvFile(args['env-file'])
    const user = env[args['user-key']]
    const pass = env[args['pass-key']]
    if (!user || !pass)
      throw new Error(
        `${args['user-key']} or ${args['pass-key']} is empty or missing in the env file`,
      )
    const userField = page
      .locator(
        args['user-selector'] ||
          'input[type=email], input[name*=user i], input[name*=email i], input[id*=user i], input[type=text]',
      )
      .first()
    const passField = page
      .locator(args['pass-selector'] || 'input[type=password]')
      .first()
    await userField.fill(user, { timeout: 15000 })
    await passField.fill(pass, { timeout: 15000 })
    const submit = args['submit-selector']
      ? page.locator(args['submit-selector']).first()
      : page.locator('button[type=submit], input[type=submit]').first()
    if (await submit.count()) await submit.click()
    else await passField.press('Enter')
    await loggedIn(45000)
  }
  mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true })
  await context.storageState({ path: args.out })
  console.log(
    `Logged in; session saved to ${args.out} (it holds a live session: keep it private, delete it after the run)`,
  )
  console.log(`Landed on ${new URL(page.url()).pathname}`)
} catch (error) {
  console.error(
    `Login failed at ${new URL(page.url()).pathname}: ${String(error.message || error).split('\n')[0]}`,
  )
  console.error(
    'If the page needs a consent step, captcha or SSO, use --manual.',
  )
  process.exitCode = 1
} finally {
  await browser.close()
}
