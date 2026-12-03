// Validate actual frontend-generated defaults against the formal backend schema.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from './knowledge-test-build.mjs';

const frontendRoot = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  stdin: {contents: "export {defaultParserRules} from './src/services/knowledgeWorkspace';", resolveDir: frontendRoot},
  bundle: true, write: false, format: 'esm', platform: 'node', define: {'import.meta.env': '{}'},
});
const {defaultParserRules} = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const engines = ['builtin', 'mineru', 'markitdown', 'anydoc', 'paddleocr_vl_cloud', 'opendataloader'];
const cases = engines.map(parser_engine => ({name: 'Parser contract', parser_engine, parser_rules: defaultParserRules(parser_engine)}));
const validate = spawnSync(process.env.KNOWLEDGE_TEST_PYTHON || 'python', ['-c', `
import json, sys
from backend.schemas.knowledge_workspace import KnowledgeBaseSettings
from backend.services.knowledge_parsers import parser_for_job
for body in json.load(sys.stdin):
    settings = KnowledgeBaseSettings.model_validate(body).model_dump()
    for rule in settings['parser_rules']:
        for extension in rule['file_types']:
            assert parser_for_job({'filenames': ['document.' + extension]}, None, settings=settings) == rule['engine']
print('All parser configurations and file routes are valid')
`], {cwd: resolve(frontendRoot, '..'), input: JSON.stringify(cases), encoding: 'utf8', timeout: 30000});
assert.equal(validate.error, undefined);
assert.equal(validate.status, 0, validate.stderr);
console.log(validate.stdout.trim());
