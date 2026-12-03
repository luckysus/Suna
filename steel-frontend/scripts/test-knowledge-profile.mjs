// Durable generation state and stale responses in an isolated browser fixture.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {build} from './knowledge-test-build.mjs';

const require = process.env.KNOWLEDGE_TEST_NODE_MODULES
  ? createRequire(join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs')) : createRequire(import.meta.url);
const {chromium} = require('playwright');
const bundle = await build({stdin:{contents:`import React from 'react';import {createRoot} from 'react-dom/client';
import Panel from './src/components/knowledge/KnowledgeProfilePanel';
function App(){const [id,setId]=React.useState('a');window.selectKB=setId;return <Panel kbId={id}/>;}
createRoot(document.getElementById('root')).render(<App/>);`,resolveDir:process.cwd(),loader:'tsx'},
bundle:true,write:false,format:'esm',jsx:'automatic',loader:{'.css':'empty'},define:{'process.env.NODE_ENV':'"development"'}});
const profile = (gist,status='ready') => ({gist,topics:['Steel'],typical_questions:['What affects strength?'],status,
  stats:{document_count:3,profiled_count:2},aggregate_hash:'source',generation_config_hash:'config'});
const job = status => ({id:'job',knowledge_base_id:'a',user_id:1,force:true,status,attempt:1,error_message:status==='failed'?'Model unavailable':''});
let status=null, reads=0, fail=false, delay=false, pending, generated=0;
const server = createServer(async(req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  const json=value=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));};
  if(path==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].text);return;}
  if(path.endsWith('/profile/generate')){generated++;status='pending';reads=0;return json({job:job(status)});}
  if(path.endsWith('/profile')){
    if(path.includes('/b/'))return json({profile:profile('Welding description'),job:null});
    if(fail){res.statusCode=503;return json({detail:'Service unavailable'});}
    const respond=()=>{if(status==='pending'&&reads++>0)status='completed';json({profile:profile(status==='completed'?'Generated description':'Initial description'),job:status?job(status):null});};
    if(delay){pending=respond;return;}return respond();
  }
  res.setHeader('Content-Type','text/html');res.end('<html lang="zh"><meta charset="utf-8"><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
  browser=await chromium.launch({headless:true,...(process.env.KNOWLEDGE_TEST_CHROME ? {executablePath:process.env.KNOWLEDGE_TEST_CHROME} : {})});
  const page=await browser.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.getByText('Initial description',{exact:true}).waitFor();
  await page.getByRole('button',{name:'重新生成简介',exact:true}).click();
  await page.getByRole('button',{name:'生成中…',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'生成中…',exact:true}).isDisabled(),true);
  await page.getByText('Generated description',{exact:true}).waitFor();
  assert.equal(generated,1);
  assert.equal(await page.getByRole('button',{name:'重新生成简介',exact:true}).isEnabled(),true);
  delay=true;pending=null;
  await page.getByRole('button',{name:'重新生成简介',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('button').disabled);
  for(let index=0;index<100&&!pending;index++)await page.waitForTimeout(20);
  assert.ok(pending);
  await page.evaluate(()=>window.selectKB('b'));
  await page.getByText('Welding description',{exact:true}).waitFor();
  pending();delay=false;
  await page.waitForTimeout(100);
  assert.equal(await page.getByText('Welding description',{exact:true}).count(),1);
  assert.equal(await page.getByRole('button',{name:'重新生成简介',exact:true}).isEnabled(),true);
  status='failed';await page.evaluate(()=>window.selectKB('a'));
  await page.getByText('Model unavailable',{exact:true}).waitFor();
  await page.getByText('Initial description',{exact:true}).waitFor();
  fail=true;await page.evaluate(()=>window.selectKB('b'));await page.getByText('Welding description',{exact:true}).waitFor();
  await page.evaluate(()=>window.selectKB('a'));await page.getByText('Service unavailable',{exact:false}).waitFor();
  fail=false;await page.getByRole('button',{name:'重新加载',exact:true}).click();
  await page.getByText('Initial description',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('Knowledge profile generation/state browser checks passed.');
}finally{await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
