// Isolated browser fixtures: no application service or user database.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { build } from './knowledge-test-build.mjs';
import {readFileSync, readdirSync} from 'node:fs';

const require = process.env.KNOWLEDGE_TEST_NODE_MODULES
  ? createRequire(join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs'))
  : createRequire(import.meta.url);
const { chromium } = require('playwright');
const bundle = await build({
  stdin: { contents: `import React, {useState} from 'react'; import {createRoot} from 'react-dom/client'; import Wiki from './src/components/knowledge/KnowledgeWiki';
    import {AppSettingsProvider} from './src/context/AppSettingsContext';
    import {AuthProvider} from './src/context/AuthContext';
    const root = createRoot(document.getElementById('root')); const kb = {id:'kb',can_write:false};
    function Controlled({initial}) { const [id,setId] = useState(initial); window.navigateWiki = setId; return <Wiki kb={kb} pageId={id} onPageChange={(next,replace)=>{window.navigationEvents.push([next,Boolean(replace)]);setId(next);}}/>; }
    window.mountWiki = initial => {window.navigationEvents=[];root.render(<AuthProvider><AppSettingsProvider><Controlled initial={initial}/></AppSettingsProvider></AuthProvider>);};
    root.render(<AuthProvider><AppSettingsProvider><Wiki kb={kb}/></AppSettingsProvider></AuthProvider>);`, resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true, write: false, format: 'esm', jsx: 'automatic', loader: { '.css': 'empty' },
  define: { 'process.env.NODE_ENV': '"development"' },
  plugins: [{ name: 'vite-worker-test', setup(build) { build.onResolve({ filter: /\?worker&url$/ }, args => ({ path: args.path, namespace: 'worker' })); build.onLoad({ filter: /.*/, namespace: 'worker' }, () => ({ contents: 'export default "/worker.js"' })); } }],
});
const browser = await chromium.launch({headless: true, ...(process.env.KNOWLEDGE_TEST_CHROME ? {executablePath: process.env.KNOWLEDGE_TEST_CHROME} : {})});
const css = readFileSync(join('dist/assets', readdirSync('dist/assets').find(name => name.endsWith('.css'))), 'utf8');
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const first = {id: 'a', title: 'Body match', slug: 'first', sources: [{document_id: 'doc', title: 'Source'}], revision: 1, page_type: 'summary'};
  const second = {id: 'b', title: 'Linked page', slug: 'second', sources: [], revision: 1, page_type: 'concept'};
  const queries = [];
  const pageRequests = [];
  let denyPage = false;
  let releaseSlow;
  const slow = new Promise(resolve => {releaseSlow = resolve;});
  await page.route('http://wiki.test/**', async route => {
    const url = new URL(route.request().url());
    const json = value => route.fulfill({json: value});
    if (url.pathname === '/') return route.fulfill({contentType: 'text/html', body: '<link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/bundle.js"></script>'});
    if (url.pathname === '/style.css') return route.fulfill({contentType: 'text/css', body: css});
    if (url.pathname.endsWith('.woff') || url.pathname.endsWith('.woff2')) return route.fulfill({status: 204});
    if (url.pathname === '/bundle.js') return route.fulfill({contentType: 'text/javascript', body: bundle.outputFiles[0].text});
    if (url.pathname === '/api/auth/me') return json({authenticated: false});
    if (url.pathname.endsWith('/wiki/folders')) return json({folders: [], total: 2, unclassified: 2});
    if (url.pathname.endsWith('/wiki-index')) return json({groups: []});
    if (url.pathname.endsWith('/wiki')) {
      const more = Number(url.searchParams.get('offset') || 0) > 0;
      return json({pages: more ? [second] : [first, ...Array.from({length: 49}, (_, i) => ({...first, id: `filler-${i}`, slug: `filler-${i}`, title: `Catalog page ${i}`}))], total: 51, next_offset: more ? null : 50});
    }
    if (url.pathname.endsWith('/wiki-search')) {
      const q = url.searchParams.get('q');
      if (q === null) return json({pages: [first, second], total: 2, next_offset: null});
      queries.push(q);
      if (q === 'slow') {await slow; return json({pages: [second], total: 1, next_offset: null});}
      if (q === 'failure') return route.fulfill({status: 500, json: {detail: 'Search failed'}});
      return json({pages: q === '正文 & 100%' ? [first] : [], total: q === '正文 & 100%' ? 1 : 0, next_offset: null});
    }
    if (/\/wiki\/[^/]+$/.test(url.pathname)) pageRequests.push(url.pathname);
    if (url.pathname.endsWith('/wiki/private-unlisted')) return route.fulfill({status: 404, json: {detail: 'Unavailable'}});
    if (url.pathname.endsWith('/wiki/a')) return denyPage ? route.fulfill({status: 404, json: {detail: 'Unavailable'}}) : json({...first, content: '![Micrograph](images/steel.png)\n\n[[second|Open linked page]]'});
    if (url.pathname.endsWith('/wiki/b')) return json({...second, content: 'Linked body'});
    if (url.pathname.endsWith('/wiki/remote')) return json({...second, id: 'remote', title: 'Unloaded deep link', content: 'Remote body'});
    if (url.pathname.endsWith('/wiki-by-slug/second')) return json({...second, content: 'Linked body'});
    if (url.pathname.endsWith('/image')) return route.fulfill({contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aY9sAAAAASUVORK5CYII=', 'base64')});
    throw new Error(`Unexpected request: ${url}`);
  });
  await page.goto('http://wiki.test/');
  assert.deepEqual(await page.evaluate(() => [isSecureContext, typeof crypto.randomUUID]), [false, 'undefined'],
    'the ordinary HTTP deployment must exercise the context without randomUUID');
  const search = page.getByRole('textbox', {name: '搜索Wiki'});
  await page.getByRole('button', {name: 'Body match', exact: true}).waitFor();
  await search.fill('slow');
  await page.waitForRequest(request => new URL(request.url()).searchParams.get('q') === 'slow');
  await search.fill('正文 & 100%');
  await page.getByRole('button', {name: 'Body match', exact: true}).waitFor();
  const slowResponse = page.waitForResponse(response => new URL(response.url()).searchParams.get('q') === 'slow');
  releaseSlow();
  await slowResponse;
  assert.equal(await page.getByRole('button', {name: 'Linked page', exact: true}).count(), 0);
  assert.ok(queries.includes('正文 & 100%'));
  await page.getByRole('button', {name: 'Body match', exact: true}).click();
  await page.getByRole('button', {name: '放大图片：Micrograph'}).click();
  const dialog = page.getByRole('dialog', {name: 'Wiki图片预览'});
  await dialog.waitFor();
  assert.match(await dialog.getByRole('img', {name: 'Micrograph'}).getAttribute('src'), /\/documents\/doc\/image\?path=images%2Fsteel.png$/);
  await page.waitForFunction(() => document.querySelector('dialog img')?.naturalWidth > 0);
  await page.keyboard.press('Escape');
  await dialog.waitFor({state: 'hidden'});
  await page.getByRole('button', {name: 'Open linked page'}).click();
  await page.getByText('Linked body', {exact: true}).waitFor();
  await search.fill('failure');
  await page.getByRole('alert').filter({hasText: 'Search failed'}).waitFor();
  assert.equal(await page.getByRole('button', {name: 'Body match', exact: true}).count(), 0);
  await search.fill('');
  await page.getByRole('button', {name: 'Body match', exact: true}).waitFor();
  assert.equal(await page.getByRole('button', {name: 'Linked page', exact: true}).count(), 0);
  await page.getByRole('navigation', {name: 'Wiki目录', exact: true}).evaluate(node => {node.scrollTop = node.scrollHeight;});
  await page.getByRole('button', {name: 'Linked page', exact: true}).waitFor();
  await page.evaluate(() => window.mountWiki('a'));
  await page.getByRole('heading', {name: 'Body match', exact: true}).waitFor();
  await page.getByRole('button', {name: 'Open linked page'}).click();
  await page.getByText('Linked body', {exact: true}).waitFor();
  assert.deepEqual(await page.evaluate(() => window.navigationEvents), [['b', false]]);
  await page.getByRole('button', {name: '关闭页面'}).click();
  await page.waitForFunction(() => window.navigationEvents.some(([id,replace]) => id === null && !replace));
  await page.evaluate(() => window.navigateWiki('remote'));
  await page.getByRole('heading', {name: 'Unloaded deep link', exact: true}).waitFor();
  assert.ok(pageRequests.some(path => path.endsWith('/remote')));
  await page.evaluate(() => window.navigateWiki('private-unlisted'));
  await page.waitForFunction(() => window.navigationEvents.some(([id,replace]) => id === null && replace));
  assert.ok(pageRequests.some(path => path.endsWith('/private-unlisted')), 'backend must authorize deep links to pages outside the loaded catalog');
  denyPage = true;
  await page.evaluate(() => {window.navigationEvents=[];window.navigateWiki('a');});
  await page.waitForFunction(() => window.navigationEvents.some(([id,replace]) => id === null && replace));
  assert.equal(await page.getByRole('heading', {name: 'Body match', exact: true}).count(), 0);
  assert.deepEqual(errors, []);
  console.log('Wiki pagination, search, stale responses, source image preview, links and controlled navigation passed.');
} finally {
  await browser.close();
}
