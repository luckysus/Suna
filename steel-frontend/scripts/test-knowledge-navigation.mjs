import assert from 'node:assert/strict';
import {build} from './knowledge-test-build.mjs';

const bundle = await build({
  stdin: {contents: `export {sanitizeKnowledgeLocation} from './src/components/knowledge/useKnowledgeLocation';`, resolveDir: process.cwd(), loader: 'ts'},
  bundle: true, write: false, platform: 'node', format: 'esm',
  define: {'process.env.NODE_ENV': '"development"'},
});
const {sanitizeKnowledgeLocation} = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const manager = {id: 'kb', kind: 'document', can_manage: true, can_write: true};
const viewer = {...manager, can_manage: false, can_write: false};
const editor = {...manager, can_manage: false};
const location = {open: true, kbId: 'kb', tab: 'activity', documentId: null, pageId: null};

for (const tab of ['gallery', 'activity', 'dataSources', 'members', 'processing']) {
  assert.equal(sanitizeKnowledgeLocation({...location, tab}, [manager]).tab, tab, `manager must be able to open ${tab}`);
}
for (const tab of ['activity', 'dataSources', 'members', 'transfers', 'processing']) {
  assert.equal(sanitizeKnowledgeLocation({...location, tab}, [viewer]).tab, 'content', `viewer must not retain ${tab}`);
}
assert.equal(sanitizeKnowledgeLocation({...location, tab: 'activity'}, [editor]).tab, 'content');
assert.equal(sanitizeKnowledgeLocation({...location, tab: 'transfers'}, [editor]).tab, 'transfers');
assert.equal(sanitizeKnowledgeLocation({...location, tab: 'gallery'}, [{...manager, kind: 'faq'}]).tab, 'content');
assert.equal(sanitizeKnowledgeLocation({...location, kbId: 'missing'}, [manager]).kbId, null);
assert.equal(sanitizeKnowledgeLocation({...location, tab: 'wiki', pageId: 'page'}, [manager]).pageId, 'page');
assert.equal(sanitizeKnowledgeLocation({...location, tab: 'gallery', pageId: 'page', documentId: 'doc'}, [manager]).pageId, null);
console.log('Knowledge navigation, auxiliary access and stale-location checks passed.');
