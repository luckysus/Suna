// Metadata saves, durable summary status and stale-response isolation in a real browser.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {build} from './knowledge-test-build.mjs';

const require = createRequire(import.meta.url);
const {chromium} = process.env.KNOWLEDGE_TEST_NODE_MODULES
  ? createRequire(join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs'))('playwright')
  : require('playwright');
const bundle = await build({stdin: {contents: `import React from 'react'; import {createRoot} from 'react-dom/client';
import Details from './src/components/knowledge/KnowledgeDocumentDetails';
function App(){const [id,setId]=React.useState('a');window.selectDocument=setId;
return <Details kb={{id:'kb',can_write:true}} document={{id}} onUpdated={async()=>{}}/>;}
createRoot(document.getElementById('root')).render(<App/>);`, resolveDir: process.cwd(), loader: 'tsx'},
bundle: true, write: false, format: 'esm', jsx: 'automatic', loader: {'.css': 'empty'},
define: {'process.env.NODE_ENV': '"development"'}});
const details = id => ({title: id === 'a' ? 'Steel A' : 'Steel B', summary: '', semantic_profile: id === 'a' ? {gist:'Steel microstructure',topics:['Steel'],doc_type:'Research paper',typical_question:'What affects strength?'} : null, authors: '', year: null,
  doi: '', questions: [], custom_metadata: {department: 'Research'}, revision: 1, summary_status: 'failed',
  summary_error_code: 'OLD_FAILURE', summary_error_message: 'Previous failure'});
let saved, generated = false, delayState = false, pendingState;
const job = {id:'job',user_id:1,knowledge_base_id:'kb',document_id:'a',status:'pending',attempt:0,
  error_code:'',error_message:'',created_at:'2026-10-14T00:00:00Z',updated_at:'2026-10-14T00:00:00Z',started_at:null,finished_at:null};
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  const json = value => {res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));};
  if(path === '/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].text);return;}
  if(path.startsWith('/api/')){
    if(path.endsWith('/regenerate-summary')) return json({job});
    if(path.endsWith('/summary-jobs/job')){
      const complete = () => {generated = true; json({job:{...job,status:'completed',attempt:1}});};
      if(delayState){pendingState=complete;return;} return complete();
    }
    if(path.endsWith('/details')){
      if(req.method === 'PUT'){let raw='';for await(const chunk of req)raw+=chunk;saved=JSON.parse(raw);return json({revision:2});}
      const id = path.includes('/documents/a/') ? 'a' : 'b';
      return json({...details(id),...(id === 'a' && generated ? {summary:'Generated summary',questions:['Core question?'],summary_status:'completed'} : {})});
    }
    res.statusCode=404;return json({detail:'Unexpected route'});
  }
  res.setHeader('Content-Type','text/html');res.end('<div id="root"></div><script type="module" src="/bundle.js"></script>');
});
let browser;
try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage();
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.getByLabel('文献标题',{exact:true}).waitFor();
  await page.getByRole('button',{name:'保存元数据',exact:true}).click();
  await page.getByText('元数据已保存。',{exact:true}).waitFor();
  assert.deepEqual(Object.keys(saved).sort(),['title','summary','semantic_profile','authors','year','doi','questions','custom_metadata','expected_revision'].sort());
  assert.equal(saved.semantic_profile.gist,'Steel microstructure');
  await page.getByLabel('文档画像',{exact:true}).waitFor();
  assert.equal(saved.expected_revision,1);
  await page.getByRole('button',{name:'后台生成摘要',exact:true}).click();
  await page.getByText('摘要已生成并保存。',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('摘要',{exact:true}).inputValue(),'Generated summary');
  delayState=true;
  await page.getByRole('button',{name:'后台生成摘要',exact:true}).click();
  for(let attempt=0;attempt<100&&!pendingState;attempt++)await page.waitForTimeout(20);
  assert.ok(pendingState,'Summary polling must reach the server');
  await page.evaluate(()=>window.selectDocument('b'));
  await page.waitForFunction(()=>document.querySelector('input').value==='Steel B');
  pendingState();
  await page.waitForTimeout(150);
  assert.equal(await page.getByLabel('摘要',{exact:true}).inputValue(),'');
  assert.equal(await page.getByRole('button',{name:'保存元数据',exact:true}).isEnabled(),true);
  assert.deepEqual(errors,[]);
  console.log('Knowledge document metadata/summary browser checks passed.');
}finally{await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
