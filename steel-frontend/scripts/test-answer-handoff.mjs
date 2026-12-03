import { build } from 'esbuild';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

// Render the real React/Markdown tree, not a stub of the answer component.
const outfile = 'node_modules/.cache/answer-handoff-test.mjs';
await build({ stdin: { contents: `
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import AgentAnswerRenderer from './src/components/agent/AgentAnswerRenderer';
const reportPath = '/api/agent/sessions/agent-test/attachments/12345678-1234-1234-1234-123456789abc/grain-analysis/87654321-1234-1234-1234-abcdef123456';
const shortReportPath = '/downloads/87654321123412341234abcdef123456';
const code = String.fromCharCode(96);
const renderAnswer = content => renderToStaticMarkup(React.createElement(AgentAnswerRenderer, {
  message:{role:'assistant',content},answerOnly:true
}));
for (const path of [shortReportPath, reportPath]) {
  for (const source of [
    '结果地址 ' + code + path + code,
    '[下载金相分析 ZIP](' + path + ')',
    '[' + code + path + code + '](' + path + ')',
  ]) {
    const html = renderAnswer(source);
    assert.ok(html.includes('href="' + path + '" download="grain-analysis.zip"'));
    assert.equal(html.match(/<a /g)?.length,1,'each report should be rendered as one download link');
  }
}
for (const source of [
  code + shortReportPath + '?report=other' + code,
  code + '//example.test' + shortReportPath + code,
  code + reportPath.replace('agent-test','..') + code,
  code + reportPath.replace('agent-test','%2e%2e') + code,
  code + reportPath.replace('agent-test','a%2fb') + code,
  code + '//' + reportPath.slice(1) + code,
  code.repeat(3) + '\\n' + reportPath + '\\n' + code.repeat(3),
]) {
  assert.doesNotMatch(renderAnswer(source), /download=|<a /, 'only standalone inline code holding a valid report URL is promoted');
}
const text = '终轧温度影响组织与韧性。';
const webSource = {index:1,title:'公开标准说明',url:'https://example.test/source'};
for (const message of [
  {role:'assistant',content:'公开资料[1]。',webSources:[webSource]},
  {role:'assistant',content:'',response:{run_id:'web',answer:'公开资料[1]。',evidence:[],web_sources:[webSource]}},
]) {
  const html = renderToStaticMarkup(React.createElement(AgentAnswerRenderer, {message}));
  assert.match(html, /已搜索 1 个网页/);
  assert.ok(html.includes('>1</sup>'), 'a saved web source resolves the inline citation');
}
const event = { event_id:'e1',run_id:'r',seq:1,timestamp:'2026-10-04T06:39:10Z',
  actor_id:'supervisor',actor_type:'agent',actor_name:'主智能体',phase:'assistant_message',
  status:'completed',task_id:'t',turn_id:'t1',title:'模型输出',detail:text,
  payload_summary:{is_final_answer:true} };
for (const response of [undefined, {answer:'', run_id:'r'}, {answer:text, run_id:'r', evidence:[]}]) {
  const html = renderToStaticMarkup(React.createElement(AgentAnswerRenderer, {
    message:{role:'assistant',content:'',agentEvents:[event],response},streaming:true
  }));
  assert.equal(html.includes(text), Boolean(response?.answer), 'candidate must remain hidden until authoritative final');
  assert.equal(html.split(text).length-1,response?.answer ? 1 : 0,'only final answer may appear');
}
const duringSettlement = {role:'assistant',content:text};
for (const message of [
  {...duringSettlement, agentEvents:[event], answerTextComplete:true},
  {...duringSettlement, answerTextComplete:true},
]) {
  const html = renderToStaticMarkup(React.createElement(AgentAnswerRenderer, {message, streaming:true}));
  assert.ok(html.includes(text), 'a supplied, already displayed answer stays visible while settling');
  assert.doesNotMatch(html, /stream-fade-tail/, 'a pending run must not keep the finished text faded');
}
const original = 'RAG 原始回答：检索增强生成使用外部资料。';
const followUp = '请介绍你能做什么';
const final = '引导后的回答：我可以协助材料计算。';
const rootEvent = (seq, phase, detail, extra={}) => ({...event,event_id:'guide-'+seq,seq,
  phase,detail,task_id:'r:supervisor',turn_id:'first',payload_summary:{},...extra});
const guideFlow = [
  rootEvent(2,'turn_started',''),
  rootEvent(23,'assistant_message',original,{status:'running',payload_summary:{is_delta:true}}),
  rootEvent(45,'user_instruction',followUp,{actor_type:'user',actor_id:'user',turn_id:null,
    status:'queued',payload_summary:{message_id:'guide',target_task_id:'r:supervisor'}}),
  rootEvent(235,'assistant_message',original,{payload_summary:{is_final_answer:true}}),
  rootEvent(237,'team_instruction_received',followUp,{turn_id:null,payload_summary:{message_id:'guide',sender_id:'user:1'}}),
  rootEvent(238,'turn_started','',{turn_id:'second'}),
  rootEvent(283,'assistant_message',final,{turn_id:'second',status:'running',payload_summary:{is_delta:true}}),
  rootEvent(347,'assistant_message',final,{turn_id:'second',payload_summary:{is_final_answer:true}}),
];
for (const count of [4,6,7,8]) {
  const settled = count===8;
  const html = renderToStaticMarkup(React.createElement(AgentAnswerRenderer, {
    message:{role:'assistant',content:settled?final:'',agentEvents:guideFlow.slice(0,count),
      response:settled?{run_id:'r',answer:final,evidence:[]}:undefined}, streaming:!settled,
  }));
  assert.equal(html.split(original).length-1,1,'an interrupted answer remains visible across final-candidate and steering transitions');
  assert(html.indexOf(original)<html.indexOf(followUp),'steering cannot move the original answer below the follow-up');
  if (settled) {
    assert.equal(html.split(final).length-1,1,'the current final answer is rendered once');
    assert(html.indexOf(followUp)<html.indexOf(final),'the steering answer stays after its user message');
  }
}
console.log('real React answer handoff regression passed');
`, resolveDir: process.cwd(), loader: 'tsx' }, outfile, bundle:true, packages:'external',
  platform:'node',format:'esm',jsx:'automatic', logLevel:'silent',
  plugins: [{name:'stub-browser-assets', setup(build) {
    build.onResolve({filter:/\.css$|\?(?:.*&)?(?:url|raw)$/}, () => ({path:'asset', namespace:'test'}));
    build.onLoad({filter:/.*/, namespace:'test'}, () => ({contents:'export default ""', loader:'js'}));
    build.onResolve({filter:/\/PdfCanvasViewer$/}, () => ({path:'preview', namespace:'preview-test'}));
    build.onLoad({filter:/.*/, namespace:'preview-test'}, () => ({contents:'export default () => null', loader:'js'}));
  }}] });
try { await import(pathToFileURL(`${process.cwd()}/${outfile}`).href); }
finally { fs.unlinkSync(outfile); }
