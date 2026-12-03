// Real React providers and settings UI; API fixtures never access application data.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { build } from 'esbuild';

const require = process.env.SETTINGS_TEST_NODE_MODULES
  ? createRequire(join(process.env.SETTINGS_TEST_NODE_MODULES, '_resolve.cjs'))
  : createRequire(import.meta.url);
const { chromium } = require('playwright');
const bundle = await build({
  stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import {AuthProvider, useAuth} from './src/context/AuthContext';
    import {AppSettingsProvider, useAppSettings} from './src/context/AppSettingsContext';
    import GeneralSettingsPanel from './src/components/profile/GeneralSettingsPanel';
    function Harness() {
      const auth = useAuth(), settings = useAppSettings();
      window.signIn = username => auth.markLoggedIn({username});
      window.signOut = auth.logoutAuth;
      return <><GeneralSettingsPanel/><output>{String(settings.showFollowUpSuggestions)}</output></>;
    }
    createRoot(document.getElementById('root')).render(<React.StrictMode><AuthProvider><AppSettingsProvider><Harness/></AppSettingsProvider></AuthProvider></React.StrictMode>);
  ` },
  bundle: true, write: false, format: 'esm', jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"development"' },
});
const database = new Map([['alice', false], ['bob', true]]);
const errors = [];
const browser = await chromium.launch({ headless: true });
async function openClient(initialUser = 'alice') {
  const context = await browser.newContext();
  const page = await context.newPage();
  const api = { user: initialUser, failRead: false, failSave: false, holdRead: null, holdSave: null };
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const key = 'steel_agent_settings_show_follow_up_suggestions';
    localStorage.setItem(key, 'true');
    for (const method of ['getItem', 'setItem']) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function(name, ...args) {
        if (name === key) throw new Error('Follow-up preferences must never access browser storage');
        return original.call(this, name, ...args);
      };
    }
  });
  await page.route('http://settings.test/**', async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<div id="root"></div><script type="module" src="/bundle.js"></script>' });
    if (pathname === '/bundle.js') return route.fulfill({ contentType: 'text/javascript', body: bundle.outputFiles[0].text });
    if (pathname === '/api/auth/me') return route.fulfill({ json: { authenticated: Boolean(api.user), username: api.user } });
    if (pathname === '/api/auth/logout') return route.fulfill({ json: { success: true } });
    assert.equal(pathname, '/api/user/conversation-settings');
    const owner = api.user;
    const saving = route.request().method() === 'PUT';
    const gate = saving ? api.holdSave : api.holdRead;
    if (saving) api.holdSave = null; else api.holdRead = null;
    const value = saving ? route.request().postDataJSON().show_follow_up_suggestions : database.get(owner);
    if (gate) { gate.started(); await gate.promise; }
    if (saving ? api.failSave : api.failRead) return route.fulfill({ status: 503, json: { detail: 'fixture unavailable' } });
    if (saving) database.set(owner, value);
    await route.fulfill({ json: { show_follow_up_suggestions: value } });
  });
  const toggle = page.getByRole('button', { name: '回答后推荐追问', exact: true });
  const checked = value => page.waitForFunction(value => {
    const button = document.querySelector('button[aria-label="回答后推荐追问"]');
    return button && !button.disabled && button.getAttribute('aria-pressed') === String(value);
  }, value);
  return { context, page, api, toggle, checked };
}
function hold() {
  let release, started;
  return { promise: new Promise(resolve => { release = resolve; }), arrived: new Promise(resolve => { started = resolve; }),
    release: () => release(), started: () => started() };
}
try {
  const first = await openClient();
  const read = hold(); first.api.holdRead = read;
  await first.page.goto('http://settings.test/'); await read.arrived;
  assert.equal(await first.toggle.isDisabled(), true);
  assert.equal(await first.page.locator('output').textContent(), 'false');
  read.release(); await first.checked(false);
  const save = hold(); first.api.holdSave = save;
  await first.toggle.click(); await save.arrived;
  assert.equal(await first.toggle.isDisabled(), true);
  assert.equal(await first.toggle.getAttribute('aria-pressed'), 'false');
  save.release(); await first.checked(true); assert.equal(database.get('alice'), true);
  await first.context.close();

  const second = await openClient();
  await second.page.goto('http://settings.test/'); await second.checked(true);
  await second.toggle.click(); await second.checked(false);
  await second.page.reload(); await second.checked(false);
  second.api.failSave = true; await second.toggle.click();
  await second.page.getByRole('alert').filter({ hasText: '保存追问设置失败' }).waitFor();
  await second.checked(false); assert.equal(database.get('alice'), false);
  second.api.failSave = false; await second.toggle.click(); await second.checked(true);
  second.api.failRead = true; await second.page.reload();
  await second.page.getByRole('alert').filter({ hasText: '读取追问设置失败' }).waitFor();
  assert.equal(await second.toggle.isDisabled(), true);
  second.api.failRead = false;
  await second.page.getByRole('button', { name: '重新读取' }).click(); await second.checked(true);

  database.set('bob', false);
  const slowRead = hold(); second.api.holdRead = slowRead;
  await second.page.evaluate(() => window.signOut());
  await second.page.evaluate(() => window.signIn('alice')); await slowRead.arrived;
  second.api.user = 'bob'; await second.page.evaluate(() => window.signIn('bob')); await second.checked(false);
  slowRead.release();
  const slowSave = hold(); second.api.holdSave = slowSave;
  await second.toggle.click(); await slowSave.arrived;
  database.set('alice', false); second.api.user = 'alice';
  await second.page.evaluate(() => window.signIn('alice')); await second.checked(false);
  slowSave.release();
  // A fresh read proves the current user stays authoritative after old requests finish.
  await second.page.reload(); await second.checked(false);
  await second.page.evaluate(() => window.signOut());
  assert.equal(await second.toggle.isDisabled(), true);
  assert.equal(await second.page.locator('output').textContent(), 'false');
  await second.context.close();
  assert.deepEqual(errors, []);
  console.log('Follow-up database settings: fresh browser, reload, read/save failure, retry, account switch, stale requests and logout passed.');
} finally { await browser.close(); }
