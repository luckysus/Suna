import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {build} from './knowledge-test-build.mjs';
const require = process.env.KNOWLEDGE_TEST_NODE_MODULES ? createRequire(join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs')) : createRequire(import.meta.url);
const {chromium} = require('playwright');
const bundle = await build({stdin: {contents: `import React from 'react'; import {createRoot} from 'react-dom/client';
  import References from './src/components/agent/WikiReferences';
  import {buildAgentTraceSteps} from './src/utils/agentTimeline';
  const page={id:'page',knowledge_base_id:'kb',title:'Steel Wiki',slug:'steel'};
  const base={run_id:'run',actor_type:'tool',actor_id:'supervisor',actor_name:'主智能体',tool_name:'wiki_read_page',status:'completed',detail:'',title:'Wiki',timestamp:'2026-10-04T00:00:00'};
  const events=[{...base,event_id:'a',seq:1,phase:'tool_result',payload_summary:{call_id:'call',wiki_references:[page]}},
    {...base,event_id:'b',seq:2,phase:'tool_call_completed',payload_summary:{call_id:'call'}}];
  window.steps=buildAgentTraceSteps(events);
  createRoot(document.getElementById('root')).render(<References references={window.steps[0].wikiReferences}/>);`, resolveDir:process.cwd(),loader:'tsx'},
  bundle:true,write:false,format:'esm',jsx:'automatic',loader:{'.css':'empty'},define:{'process.env.NODE_ENV':'"development"'},
  plugins:[{name:'workers',setup(build){build.onResolve({filter:/\?worker&url$/},args=>({path:args.path,namespace:'worker'}));build.onLoad({filter:/.*/,namespace:'worker'},()=>({contents:'export default "/worker.js"'}));}}]});
const browser = await chromium.launch({headless:true,...(process.env.KNOWLEDGE_TEST_CHROME?{executablePath:process.env.KNOWLEDGE_TEST_CHROME}:{})});
try {
  const page = await browser.newPage();
  const errors=[];
  page.on('pageerror', error=>errors.push(error.message));
  await page.route('http://wiki.test/**', route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/') return route.fulfill({contentType:'text/html',body:'<div id="root"></div><script type="module" src="/bundle.js"></script>'});
    if(path==='/bundle.js') return route.fulfill({contentType:'text/javascript',body:bundle.outputFiles[0].text});
    if(path.endsWith('/wiki')) return route.fulfill({json:{pages:[{id:'page',slug:'steel'}]}});
    if(path.endsWith('/wiki/page')) return route.fulfill({json:{id:'page',title:'Steel Wiki',slug:'steel',content:'Verified source content',revision:1,sources:[],page_type:'concept',status:'published'}});
    throw new Error('Unexpected request '+path);
  });
  await page.goto('http://wiki.test/');
  await page.waitForFunction(()=>Boolean(window.steps));
  assert.deepEqual(errors,[]);
  assert.ok(await page.evaluate(()=>window.steps[0]?.wikiReferences?.length), JSON.stringify(await page.evaluate(()=>window.steps)));
  await page.getByRole('button',{name:/Steel Wiki/}).click();
  await page.getByText('Verified source content',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.steps.length),1);
  assert.deepEqual(errors,[]);
  console.log('Wiki references survive tool event folding and open the permission-checked reader.');
} finally {await browser.close();}
