import assert from 'node:assert/strict';
import { build } from './knowledge-test-build.mjs';

const bundle = await build({ entryPoints: ['src/services/literature.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
const { uploadLiteratureResumable } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const file = new File(['abcdef'], 'same.txt');
const session = { session_id: 'session', filename: file.name, document_id: 'doc', status: 'uploading', part_size: 3, total_parts: 2, received_parts: [1] };
const calls = [];
globalThis.XMLHttpRequest = class {
  upload = {};
  headers = {};
  open(method, url) {this.method = method; this.url = url;}
  setRequestHeader(key, value) {this.headers[key] = value;}
  async send(body) {
    try {
      const response = await fetch(this.url, {method: this.method, headers: this.headers, body, credentials: 'include'});
      this.status = response.status; this.statusText = response.statusText;
      this.responseText = await response.text(); this.onload();
    } catch {this.onerror();}
  }
  abort() {this.onabort();}
};
globalThis.fetch = async (url, options) => {
  calls.push({ url, options });
  if (url.endsWith('/sessions')) return Response.json({ session, reused: true, source_file: 'unique.txt' });
  if (url.includes('/parts/2?')) {
    assert.equal(new TextDecoder().decode(options.body), 'def');
    return Response.json({});
  }
  if (url.endsWith('/complete')) return Response.json({ document_id: 'doc', source_file: 'unique.txt', reused: false, session: { ...session, status: 'completed' } });
  assert.fail(`Unexpected request: ${url}`);
};
const resumed = await uploadLiteratureResumable('kb', file, { clientRequestId: 'same-request' });
assert.equal(calls.length, 3);
assert.equal(resumed.source_file, 'unique.txt');
assert.equal(JSON.parse(calls[0].options.body).filename, 'same.txt');
assert.equal(JSON.parse(calls[2].options.body).parts.length, 2);

calls.length = 0;
session.status = 'completed';
const reused = await uploadLiteratureResumable('kb', file);
assert.equal(calls.length, 1);
assert.equal(reused.source_file, 'unique.txt');
assert.equal(reused.document_id, 'doc');

calls.length = 0;
session.status = 'aborted';
await assert.rejects(uploadLiteratureResumable('kb', file), /上传会话已结束/);
assert.equal(calls.length, 1);
console.log('Literature upload resume and source filename checks passed');
