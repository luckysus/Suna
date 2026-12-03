import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {build} from 'esbuild';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import config from '../tailwind.config.js';

const require=createRequire(import.meta.url);
const {chromium}=process.env.COMPOSER_TEST_NODE_MODULES
  ? createRequire(join(process.env.COMPOSER_TEST_NODE_MODULES,'_resolve.cjs'))('playwright') : require('playwright');
const first='第一次回答：RAG 使用检索出的资料生成答案。';
const guide='请介绍你能做什么';
const last='引导后的回答：我可以协助材料计算。';
const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
  import React,{useState} from 'react';
  import {createRoot} from 'react-dom/client';
  import AgentAnswerRenderer from './src/components/agent/AgentAnswerRenderer';
  const first=${JSON.stringify(first)},guide=${JSON.stringify(guide)},last=${JSON.stringify(last)};
  const event=(seq,phase,detail,extra={})=>({event_id:'e'+seq,run_id:'steer-run',seq,
    actor_type:'agent',actor_id:'supervisor',actor_name:'主管',task_id:'steer-run:supervisor',
    turn_id:'first',timestamp:new Date(1700000000000+seq*10).toISOString(),phase,title:phase,
    detail,status:'completed',payload_summary:{},...extra});
  const events=[event(2,'turn_started',''),event(3,'reasoning','核对第一个问题'),
    event(23,'assistant_message',first,{status:'running',payload_summary:{is_delta:true}}),
    event(45,'user_instruction',guide,{actor_type:'user',actor_id:'user',turn_id:null,status:'queued',
      payload_summary:{message_id:'guide',target_task_id:'steer-run:supervisor'}}),
    event(235,'assistant_message',first,{payload_summary:{is_final_answer:true}}),
    event(237,'team_instruction_received',guide,{turn_id:null,payload_summary:{message_id:'guide',sender_id:'user:1'}}),
    event(238,'turn_started','',{turn_id:'second'}),event(239,'reasoning','处理补充指令',{turn_id:'second'}),
    event(283,'assistant_message',last,{turn_id:'second',status:'running',payload_summary:{is_delta:true}}),
    event(347,'assistant_message',last,{turn_id:'second',payload_summary:{is_final_answer:true}}),
    event(350,'run_completed','')];
  function App(){
    const [stage,setStage]=useState(()=>Number(sessionStorage.getItem('stage')||0));
    window.setSteeringStage=value=>{sessionStorage.setItem('stage',String(value));setStage(value);};
    const final=stage===4;
    const message={role:'assistant',runId:'steer-run',content:final?last:'',agentEvents:events.slice(0,[4,5,8,9,11][stage]),
      response:final?{run_id:'steer-run',answer:last,evidence:[],status:'completed'}:undefined};
    return <div style={{maxWidth:900,margin:'0 auto',padding:24}}><AgentAnswerRenderer message={message} streaming={!final}/></div>;
  }
  createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);
`},bundle:true,write:false,format:'esm',jsx:'automatic',loader:{'.css':'empty'},
  define:{'process.env.NODE_ENV':'"development"','import.meta.env':'{}'},plugins:[{name:'unrelated-preview',setup(builder){
    builder.onResolve({filter:/RawDocumentViewer$/},()=>({path:'viewer',namespace:'fixture'}));
    builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export default ()=>null;',loader:'js'}));
  }}]});
const css=(await postcss([tailwind(config)]).process(fs.readFileSync('src/index.css','utf8'),{from:undefined})).css;
const server=createServer((req,res)=>{
  if(req.url==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].text);}
  else if(req.url==='/style.css'){res.setHeader('Content-Type','text/css');res.end(css);}
  else res.end('<!doctype html><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/bundle.js"></script>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
  browser=await chromium.launch({headless:true,channel:process.env.COMPOSER_TEST_BROWSER_CHANNEL||undefined});
  const page=await browser.newPage({viewport:{width:1100,height:900}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/api/**',route=>route.fulfill({json:{}}));
  await page.goto('http://127.0.0.1:'+server.address().port);
  const original=page.getByText(first,{exact:true}),instruction=page.getByText(guide,{exact:true});
  for(let stage=0;stage<=4;stage++){
    await page.evaluate(value=>window.setSteeringStage(value),stage);
    await original.waitFor();
    assert.equal(await original.count(),1,'the original answer stays visible once');
    assert.equal(await instruction.count(),1,'the steering bubble stays visible once');
    assert((await original.boundingBox()).y<(await instruction.boundingBox()).y,'the original answer must remain above its follow-up');
    if(stage>=3){
      const answer=page.getByText(last,{exact:true});await answer.waitFor();
      assert.equal(await answer.count(),1,'the new answer never duplicates the final container');
      assert((await instruction.boundingBox()).y<(await answer.boundingBox()).y);
    }
  }
  await page.reload();
  await original.waitFor();
  assert.equal(await page.getByText(last,{exact:true}).count(),1,'refresh retains both answers without duplication');
  await page.evaluate(()=>{document.documentElement.dataset.theme='charcoal';document.documentElement.dataset.scheme='dark';});
  assert.equal(await original.isVisible(),true);
  assert.equal(await instruction.isVisible(),true);
  assert.deepEqual(errors,[]);
  console.log('steering history checks passed — pending instruction, first answer completion, continued reasoning, new answer, final settlement and reload');
}finally{
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
