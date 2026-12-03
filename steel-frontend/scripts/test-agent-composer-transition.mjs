// Real browser layout checks with isolated API fixtures; no application data is used.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import config from '../tailwind.config.js';

const require = createRequire(import.meta.url);
const { chromium } = process.env.COMPOSER_TEST_NODE_MODULES
  ? createRequire(join(process.env.COMPOSER_TEST_NODE_MODULES, '_resolve.cjs'))('playwright')
  : require('playwright');
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(), loader: 'tsx', contents: `
      import React, {useRef, useState} from 'react';
      import {createRoot} from 'react-dom/client';
      import Panel from './src/components/agent/AgentChatPanel';
      import {AppSettingsProvider,useAppSettings} from './src/context/AppSettingsContext';
      import {AuthProvider} from './src/context/AuthContext';
      import {saveAgentConversationRemote,normalizeAgentConversation} from './src/services/agentConversations';
      const noop = () => {};
      function Harness() {
        const [messages, setMessages] = useState([]);
        const [query, setQuery] = useState('');
        const [loading, setLoading] = useState(false);
        const {setFollowUpBehavior} = useAppSettings();
        const [response, setResponse] = useState(null);
        const [attachments, setAttachments] = useState([]);
        const messagesRef = useRef(null), messagesEndRef = useRef(null);
        window.resetChat = () => {setMessages([]); setLoading(false); setQuery(''); setResponse(null);};
        window.showFollowUp = questions => {
          const waiting = {run_id:'waiting-'+Date.now(),session_id:'test',status:'needs_input',
            follow_up_questions:questions,answer:questions.join('\\n')};
          setMessages([{role:'user',content:'计算采购成本和预算余量'},
            {role:'assistant',content:waiting.answer,response:waiting,runStartedAt:Date.now()-9000,runEndedAt:Date.now()}]);
          setResponse(waiting); setLoading(false); setQuery('');
          window.replySubmissions = []; window.replyBehavior = 'complete';
        };
        window.stopClicks ??= 0;
        window.supplementClicks ??= 0;
        window.setFollowUpBehavior = setFollowUpBehavior;
        window.finishRun = (overrides = {}) => {
          const result = {run_id:'reply-'+Date.now(),session_id:'test',status:'completed',answer:'测试答案',follow_up_questions:[],...overrides};
          setMessages(previous => previous.map((message, index) => index === previous.length - 1
            ? {...message, content:result.answer, response:result, runEndedAt:Date.now()} : message));
          setResponse(result); setLoading(false);
        };
        window.saveConversation = () => saveAgentConversationRemote({sessionId:'test',title:'测试任务',messages,response});
        window.restoreConversation = saved => {const restored=normalizeAgentConversation(saved);setMessages(restored.messages);setResponse(restored.response);setLoading(false);};
        return <Panel messagesRef={messagesRef} messagesEndRef={messagesEndRef}
          isFollowingLatest onFollowLatest={noop} messages={messages} loading={loading}
          teamMessagesEnabled
          streaming={loading} error="" progress={{}} response={response} sessionId="test"
          query={query} setQuery={setQuery} attachmentController={{drafts:attachments,canSend:()=>true,upload:noop,remove:noop,retry:noop}}
          editingMessageIndex={null} editingMessageText="" copiedMessageIndex={null}
          modelMenuOpen={false} availableChatModels={[]}
          activeModelDisplayName="Test model" currentChatModelName="test"
          webSearchEnabled={false} onToggleWebSearch={noop} setEditingMessageText={noop}
          setModelMenuOpen={noop} onCancelEdit={noop} onSubmitEditedMessage={noop}
          onCopyMessage={noop} onBeginEditMessage={noop} onOpenOptimizer={noop}
          onFeedback={noop} onConfirmAction={noop} onStop={() => {window.stopClicks++;}} onSwitchModel={noop}
          renderAnswer={message => message.content}
          onSubmit={async value => {
            const text = value || query;
            if (!text.trim()) return;
            if (response?.follow_up_questions?.length) {
              window.replySubmissions.push({message:text,session_id:'test'});
              if (window.replyBehavior === 'reject') throw new Error('fixture reply rejected');
              if (window.replyBehavior === 'delay') await new Promise(resolve => {window.releaseReply = resolve;});
              setResponse(null);
            }
            if (loading) {window.supplementClicks++; setQuery(''); return;}
            setMessages(previous => [...previous, {role:'user', content:text},
              {role:'assistant', content:'', runStartedAt:Date.now()}]);
            setLoading(true); setQuery('');
          }} />;
      }
      createRoot(document.getElementById('root')).render(<React.StrictMode><AuthProvider><AppSettingsProvider><Harness /></AppSettingsProvider></AuthProvider></React.StrictMode>);
    `,
  },
  bundle: true, write: false, format: 'esm', jsx: 'automatic', loader: { '.css': 'empty' },
  define: { 'process.env.NODE_ENV': '"development"', 'import.meta.env': '{}' },
  // Windows esbuild otherwise confuses this helper with AgentTurnNavigator.tsx.
  plugins: [{name: 'turn-navigator-helper', setup(build) {
    build.onResolve({filter: /^\.\/agentTurnNavigator$/}, () => ({path: resolve('src/components/agent/agentTurnNavigator.ts')}));
    build.onResolve({filter: /RawDocumentViewer$/}, () => ({path: 'unrelated-viewer', namespace: 'fixture'}));
    build.onLoad({filter: /.*/, namespace: 'fixture'}, () => ({contents: 'export default ()=>null;', loader: 'js'}));
  }}],
});
const css = (await postcss([tailwind(config)]).process(
  fs.readFileSync('src/index.css','utf8'), { from: undefined },
)).css;
const server = createServer((req, res) => {
  if (req.url === '/bundle.js') {res.setHeader('Content-Type', 'text/javascript'); res.end(bundle.outputFiles[0].text);}
  else if (req.url === '/style.css') {res.setHeader('Content-Type', 'text/css'); res.end(css);}
  else res.end('<!doctype html><link rel="stylesheet" href="/style.css"><style>html,body,#root{height:100%;margin:0}#root{display:flex}</style><div id="root"></div><script type="module" src="/bundle.js"></script>');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({ headless: true, channel: process.env.COMPOSER_TEST_BROWSER_CHANNEL || undefined });
const errors = [];
try {
  for (const scenario of ['empty-result', 'resized', 'send-button', 'recommendation', 'reduced-motion']) {
    const page = await browser.newPage({ viewport: {width: 1280, height: 900}, reducedMotion: scenario === 'reduced-motion' ? 'reduce' : 'no-preference' });
    page.on('pageerror', error => errors.push(error.message));
    let releaseQuestions;
    const questionsReady = new Promise(resolve => {releaseQuestions = resolve;});
    await page.route('**/api/**', async route => {
      if (route.request().url().includes('recommended-questions')) {
        await questionsReady;
        const questions = scenario === 'empty-result' ? [] : Array.from({length: 6}, (_, i) => ({
          id: String(i), question: '如何选择耐磨钢的热处理工艺？', source: 'document',
        }));
        await route.fulfill({json: {questions}});
      } else await route.fulfill({json: {enabled: false}});
    });
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.locator('textarea').waitFor().catch(error => { throw new Error(`${error.message}; browser errors: ${JSON.stringify(errors)}`); });
    releaseQuestions();
    await page.waitForFunction(() => !document.querySelector('[aria-label="正在加载推荐问题"]'));
    if (scenario === 'resized') await page.setViewportSize({width: 1040, height: 780});
    if (scenario !== 'recommendation') await page.locator('textarea').fill('分析耐磨钢热处理工艺');
    await page.evaluate(() => {
      const composer = document.querySelector('textarea').parentElement;
      window.originalComposer = composer;
      const rect = () => {
        const r = composer.getBoundingClientRect(), style = getComputedStyle(composer);
        return {x:r.x, y:r.y, width:r.width, height:r.height, opacity:style.opacity,
          connected:composer.isConnected, transform:style.transform,
          visible:composer.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))};
      };
      window.sourceRect = rect();
      window.animationStarts = [];
      const animate = composer.animate.bind(composer);
      composer.animate = (...args) => {
        const animation = animate(...args);
        window.animationStarts.push(rect());
        return animation;
      };
      window.frames = [];
      const startSampling = () => {
        const start = performance.now();
        const sample = () => {
          window.frames.push(rect());
          if (performance.now() - start < 550) requestAnimationFrame(sample);
          else window.samplingDone = true;
        };
        requestAnimationFrame(sample);
      };
      document.addEventListener('keydown', startSampling, {capture:true, once:true});
      document.addEventListener('click', startSampling, {capture:true, once:true});
    });
    if (scenario === 'recommendation') {
      await page.getByRole('button', {name:'如何选择耐磨钢的热处理工艺？', exact:true}).first().click();
    } else if (scenario === 'send-button') await page.getByRole('button', {name: '发送', exact: true}).click();
    else await page.locator('textarea').press('Enter');
    assert.equal(await page.getByText(/^正在处理 /).evaluate(element => {
      const rect = element.getBoundingClientRect();
      return element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    }), true,
      `${scenario}: elapsed time must be visible before any response content or stream events arrive`);
    assert.equal(await page.locator('.ai-markdown-body').last().textContent(), '');
    await page.waitForFunction(() => window.samplingDone);
    const result = await page.evaluate(() => ({
      source:window.sourceRect, starts:window.animationStarts, frames:window.frames,
      sameNode:window.originalComposer === document.querySelector('textarea').parentElement,
    }));
    const end = result.frames.at(-1);
    assert.equal(result.sameNode, true, 'composer must stay mounted');
    assert.ok(end.y > result.source.y + 20, 'composer moves down to the conversation footer');
    if (scenario === 'reduced-motion') assert.equal(result.starts.length, 0);
    else {
      assert.equal(result.starts.length, 1, 'one animation per first submission');
      const start = result.starts[0];
      assert.ok(Math.abs(start.y - result.source.y) < 2,
        `${scenario}: animation jumped from y=${result.source.y} to stale y=${start.y}`);
      for (const frame of result.frames) {
        assert.ok(Math.abs(frame.x - result.source.x) < 1, `${scenario}: horizontal position changed`);
        assert.ok(Math.abs(frame.width - result.source.width) < 1, `${scenario}: width changed`);
        assert.ok(Math.abs(frame.height - result.source.height) < 1, `${scenario}: input was scaled`);
        assert.equal(frame.opacity, '1');
        assert.equal(frame.connected, true);
        assert.equal(frame.visible, true, 'message area must not cover the moving composer');
      }
      for (let i = 1; i < result.frames.length; i++) {
        assert.ok(result.frames[i].y >= result.frames[i - 1].y - 1, 'downward movement must not reverse');
      }
    }
    assert.equal(end.transform, 'none', 'animation must release its transform');
    if (scenario === 'send-button') {
      const send = page.getByRole('button', {name:'发送',exact:true});
      const stop = page.getByRole('button', {name:'停止整轮运行',exact:true});
      assert.equal(await send.count(), 0, 'an empty running composer shows only Stop');
      assert.equal(await stop.count(), 1);
      for (const [behavior, title] of [['queue', '发送并排队'], ['steer', '向本轮主管发送补充指令']]) {
        await page.evaluate(value => window.setFollowUpBehavior(value), behavior);
        await page.locator('textarea').fill('预算改为1100元');
        assert.equal(await stop.count(), 0, 'a draft shows only Send');
        assert.equal(await send.getAttribute('title'), title);
        const box = await send.boundingBox();
        await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
        await stop.waitFor();
        assert.equal(await send.count(), 0);
        assert.equal(await page.evaluate(() => window.supplementClicks), behavior === 'queue' ? 1 : 2);
        assert.equal(await page.evaluate(() => window.stopClicks), 0, 'double-clicking Send must not stop the run');
      }
      await page.waitForTimeout(520);
      await stop.click();
      assert.equal(await page.evaluate(() => window.stopClicks), 1);
    }
    await page.evaluate(() => window.finishRun());
    await page.getByText(/^用时 /).waitFor({state:'visible'});
    assert.equal(await page.getByText(/^用时 /).isVisible(), true, 'completed runs must keep their duration visible');
    await page.locator('textarea').fill('继续分析');
    await page.locator('textarea').press('Enter');
    assert.equal(await page.evaluate(() => window.animationStarts.length), result.starts.length, 'later questions must not replay the entry animation');
    await page.close();
    console.log(`${scenario}: composer layout and animation checks passed`);
  }
  const page = await browser.newPage({viewport: {width: 1280, height: 900}});
  page.on('pageerror', error => errors.push(error.message));
  const shortQuestions = [{id: 'short', question: '如何选择回火温度？', source: 'document'}];
  const longQuestions = Array.from({length: 6}, (_, i) => ({
    id: `long-${i}`, source: 'document',
    question: `如何${'根据生产数据确定耐磨钢的成分和热处理参数以提升强度和韧性'.repeat(3)}？`,
  }));
  let receiveRefresh;
  await page.route('**/api/**', async route => {
    if (route.request().url().includes('recommended-questions')) {
      const refresh = new URL(route.request().url()).searchParams.has('batch_token');
      const response = refresh
        ? await new Promise(resolve => receiveRefresh(resolve))
        : {status: 200, body: {questions: shortQuestions}};
      await route.fulfill({status: response.status, json: response.body});
    } else await route.fulfill({json: {enabled: false}});
  });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  const idle = () => page.waitForFunction(() => {
    const section = document.querySelector('section[aria-label="推荐提问"]');
    return section?.getAttribute('aria-busy') === 'false' && !section.style.height
      && !section.style.overflow && section.getAnimations().length === 0;
  });
  const measure = () => page.evaluate(() => {
    const section = document.querySelector('section[aria-label="推荐提问"]');
    const style = getComputedStyle(section);
    return {height: section.getBoundingClientRect().height, min: style.minHeight, max: style.maxHeight,
      welcomeY: document.querySelector('h3').getBoundingClientRect().y,
      composerY: document.querySelector('textarea').parentElement.getBoundingClientRect().y};
  });
  await idle();
  const initial = await measure();
  assert.ok(initial.height < 150, 'short recommendations must not keep the old 228px placeholder');
  assert.ok(['auto', '0px'].includes(initial.min), 'recommendations must not have a minimum height placeholder');
  assert.equal(initial.max, 'none');
  const refresh = async (response, reducedMotion = false) => {
    const before = await measure();
    const request = new Promise(resolve => {receiveRefresh = resolve;});
    await page.getByRole('button', {name: '换一批推荐问题', exact: true}).click();
    const deliver = await request;
    // Sample the actual layout while the new request is still pending.
    const waiting = await page.evaluate(() => new Promise(resolve => {
      const frames = [], start = performance.now();
      const sample = () => {
        const section = document.querySelector('section[aria-label="推荐提问"]');
        frames.push({height: section.getBoundingClientRect().height,
          welcomeY: document.querySelector('h3').getBoundingClientRect().y,
          composerY: document.querySelector('textarea').parentElement.getBoundingClientRect().y});
        if (performance.now() - start < 170) requestAnimationFrame(sample);
        else resolve(frames);
      };
      requestAnimationFrame(sample);
    }));
    for (const frame of waiting) {
      for (const key of ['height', 'welcomeY', 'composerY']) {
        assert.ok(Math.abs(frame[key] - before[key]) < 1, `refresh must lock ${key} while waiting`);
      }
    }
    assert.equal(await page.locator('[aria-label="正在加载推荐问题"]').count(), 0,
      'refresh should fade the existing questions without replacing them with differently sized skeletons');
    deliver(response);
    await page.waitForFunction(() => document.querySelector('section[aria-label="推荐提问"]').getAttribute('aria-busy') === 'false');
    if (reducedMotion) {
      assert.equal(await page.locator('section[aria-label="推荐提问"]').evaluate(section => section.getAnimations().length), 0);
    }
    await idle();
    const after = await measure();
    assert.ok(['auto', '0px'].includes(after.min), 'refresh must not leave a minimum height placeholder');
    assert.equal(after.max, 'none');
    return after;
  };
  const expanded = await refresh({status: 200, body: {questions: longQuestions}});
  assert.ok(expanded.height > 228, 'many rows must grow naturally without a maximum height');
  const failed = await refresh({status: 503, body: {detail: 'fixture temporarily unavailable'}});
  assert.ok(failed.height > expanded.height, 'error feedback must also fit naturally');
  await page.getByRole('status').waitFor();
  const compact = await refresh({status: 200, body: {questions: shortQuestions}});
  assert.ok(Math.abs(compact.height - initial.height) < 1, 'refresh must release the previous larger height');
  await page.emulateMedia({reducedMotion: 'reduce'});
  await refresh({status: 200, body: {questions: longQuestions}}, true);
  await page.emulateMedia({reducedMotion: 'no-preference'});
  const empty = await refresh({status: 200, body: {questions: []}});
  assert.equal(empty.height, 0, 'empty results must release all recommendation space');
  await page.close();
  console.log('recommendation natural height, refresh lock, error, retry and empty result checks passed');

  for (const [theme,width] of [['warm-white',1280],['charcoal',1280],['charcoal',390]]) {
    const followUpPage = await browser.newPage({viewport:{width,height:900}});
    followUpPage.on('pageerror',error=>errors.push(error.message));
    await followUpPage.addInitScript(theme=>localStorage.setItem('steel_agent_settings_theme',theme),theme);
    let savedConversation;
    await followUpPage.route('**/api/**',route=>{
      if(route.request().method()==='PUT' && route.request().url().includes('/conversations/')) savedConversation=route.request().postDataJSON();
      return route.fulfill({json:{enabled:false}});
    });
    await followUpPage.goto(`http://127.0.0.1:${server.address().port}`);
    await followUpPage.waitForFunction(()=>Boolean(window.showFollowUp));
    await followUpPage.evaluate(()=>window.showFollowUp(['预算是多少元？']));
    const form = followUpPage.getByRole('form',{name:'需要补充的信息'});
    const answer = form.getByRole('textbox',{name:'预算是多少元？'});
    const submit = form.getByRole('button',{name:'提交并继续'});
    await answer.waitFor();
    assert.equal(await followUpPage.locator('[data-agent-task-turn]').count(),1);
    assert.equal(await followUpPage.locator('[data-agent-turn-timing]').count(),1);
    assert.match(await followUpPage.locator('[data-agent-turn-timing]').textContent(),/等待回答/);
    assert.equal(await followUpPage.getByRole('button',{name:'有用',exact:true}).count(),0,'a waiting task must not look like a completed answer');
    assert.equal(await followUpPage.getByRole('button',{name:'从此回答创建分支',exact:true}).count(),0);
    assert.equal(await submit.isDisabled(),true,'an unanswered question cannot be submitted');
    const positions = await answer.evaluate(element=>({input:element.getBoundingClientRect().y,
      question:document.querySelector(`label[for="${element.id}"]`).getBoundingClientRect().bottom,
      overflow:document.documentElement.scrollWidth>innerWidth,
      background:getComputedStyle(element).backgroundColor,color:getComputedStyle(element).color}));
    assert.ok(positions.input>=positions.question,'the answer input must appear below its question');
    assert.equal(positions.overflow,false,'the form must fit a narrow viewport');
    assert.notEqual(positions.background,positions.color,'answer text must contrast with its background');
    assert.equal(await form.getByText('Enter 提交，Shift+Enter 换行',{exact:true}).count(),0);
    const shortHeight = (await answer.boundingBox()).height;
    assert.ok(shortHeight<=54,'short answers start at one line');
    await answer.fill('这是较长的补充回答，需要完整保留填写内容。'.repeat(30));
    await followUpPage.waitForFunction(height=>document.querySelector('form textarea').getBoundingClientRect().height>height+20,shortHeight);
    const longHeight = (await answer.boundingBox()).height;
    await followUpPage.setViewportSize({width:width===390?320:700,height:900});
    await followUpPage.waitForFunction(height=>{
      const input=document.querySelector('form textarea');
      return input.getBoundingClientRect().height>height && input.scrollHeight<=input.clientHeight+1;
    },longHeight);
    await followUpPage.setViewportSize({width,height:900});
    await answer.fill(' 1100元 ');
    await followUpPage.waitForFunction(height=>document.querySelector('form textarea').getBoundingClientRect().height<=height+1,shortHeight);
    if(process.env.AGENT_FOLLOW_UP_SCREENSHOT) await form.screenshot({path:`${process.env.AGENT_FOLLOW_UP_SCREENSHOT}-${theme}-${width}.png`});
    await followUpPage.evaluate(()=>{window.replyBehavior='delay';});
    await form.evaluate(element=>{element.requestSubmit();element.requestSubmit();});
    await form.getByRole('button',{name:'提交中…'}).waitFor();
    assert.equal(await answer.isDisabled(),true);
    assert.deepEqual(await followUpPage.evaluate(()=>window.replySubmissions),[{message:'1100元',session_id:'test'}],
      'submit the answer once through the existing chat callback, without resending the question');
    await followUpPage.evaluate(()=>window.releaseReply());
    await form.waitFor({state:'detached'});
    assert.equal(await followUpPage.locator('[data-agent-task-turn]').count(),1,'the reply resumes the existing task presentation');
    assert.equal(await followUpPage.locator('[data-agent-turn-timing]').count(),1,'resuming must not add a second elapsed-time header');
    assert.equal(await followUpPage.getByText('预算是多少元？',{exact:true}).count(),1,'retain the original question in its timeline');
    assert.equal(await followUpPage.locator('[data-agent-user-turn="2"]').textContent().then(text=>text.includes('1100元')),true,'retain the user answer after the question');
    assert.equal(await followUpPage.getByRole('button',{name:'有用',exact:true}).count(),0);
    await followUpPage.evaluate(()=>window.finishRun({status:'needs_input',answer:'交期上限是多少天？',follow_up_questions:['交期上限是多少天？']}));
    const nextAnswer = form.getByRole('textbox',{name:'交期上限是多少天？'});
    await nextAnswer.fill('6天');
    await followUpPage.evaluate(()=>{window.replyBehavior='complete';});
    assert.equal(await followUpPage.locator('[data-agent-task-turn]').count(),1,'multiple questions stay within one task');
    assert.equal(await followUpPage.getByRole('button',{name:'有用',exact:true}).count(),0);
    await submit.click();
    await form.waitFor({state:'detached'});
    await followUpPage.evaluate(()=>window.finishRun());
    await followUpPage.getByText('测试答案',{exact:true}).waitFor();
    assert.equal(await followUpPage.locator('[data-agent-task-turn]').count(),1);
    assert.equal(await followUpPage.locator('[data-agent-turn-timing]').count(),1);
    assert.equal(await followUpPage.getByRole('button',{name:'有用',exact:true}).count(),1,'show feedback only once after final completion');
    assert.equal(await followUpPage.getByRole('button',{name:'从此回答创建分支',exact:true}).count(),1);
    await followUpPage.evaluate(()=>window.saveConversation());
    const saved = savedConversation;
    assert.deepEqual(saved.messages.filter(message=>message.role==='assistant').map(message=>message.executionStatus),['needs_input','needs_input','completed']);
    assert.ok(saved.messages.every(message=>!message.response),'exercise the real compact history payload, which omits per-message responses');
    assert.deepEqual(saved.messages.filter(message=>message.role==='user').map(message=>message.content),['计算采购成本和预算余量','1100元','6天']);
    await followUpPage.evaluate(()=>window.resetChat());
    await followUpPage.locator('[data-agent-task-turn]').waitFor({state:'detached'});
    await followUpPage.evaluate(saved=>window.restoreConversation(saved),saved);
    await followUpPage.getByText('测试答案',{exact:true}).waitFor();
    assert.equal(await followUpPage.locator('[data-agent-task-turn]').count(),1,'saved history reconstructs the original task presentation');
    assert.equal(await followUpPage.locator('[data-agent-turn-timing]').count(),1);
    assert.equal(await followUpPage.getByRole('button',{name:'有用',exact:true}).count(),1);
    if(process.env.AGENT_FOLLOW_UP_SCREENSHOT) await followUpPage.locator('[data-agent-task-turn]').screenshot({path:`${process.env.AGENT_FOLLOW_UP_SCREENSHOT}-resumed-${theme}-${width}.png`});
    await followUpPage.locator('textarea').fill('这是完成后的独立问题');
    await followUpPage.getByRole('button',{name:'发送',exact:true}).click();
    assert.equal(await followUpPage.locator('[data-agent-task-turn]').count(),2,'a new question after completion must remain a separate task');
    assert.equal(await followUpPage.locator('[data-agent-turn-timing]').count(),2);
    await followUpPage.evaluate(()=>window.finishRun());
    assert.equal(await followUpPage.getByRole('button',{name:'有用',exact:true}).count(),2);

    await followUpPage.evaluate(()=>window.showFollowUp(['预算是多少元？']));
    await answer.fill('1100元');
    await followUpPage.evaluate(()=>{window.replyBehavior='reject';});
    await submit.click();
    await form.getByRole('alert').waitFor();
    assert.equal(await answer.inputValue(),'1100元','a failed submission preserves the answer for retry');
    assert.equal(await submit.isEnabled(),true);
    await followUpPage.evaluate(()=>{window.replyBehavior='complete';});
    await submit.click();
    await form.waitFor({state:'detached'});

    await followUpPage.evaluate(()=>window.showFollowUp(['预算是多少元？','交期上限是多少天？']));
    await answer.fill('1100元');
    await answer.press('Shift+Enter');
    assert.equal(await submit.isDisabled(),true,'each required question needs an answer');
    await form.getByRole('textbox',{name:'交期上限是多少天？'}).fill('6天');
    await answer.dispatchEvent('keydown',{key:'Enter',code:'Enter',isComposing:true,keyCode:229,bubbles:true});
    assert.equal(await followUpPage.evaluate(()=>window.replySubmissions.length),0,'IME confirmation must not submit');
    await answer.press('Enter');
    await form.waitFor({state:'detached'});
    assert.deepEqual(await followUpPage.evaluate(()=>window.replySubmissions),[
      {message:'预算是多少元？\n1100元\n\n交期上限是多少天？\n6天',session_id:'test'}]);
    await followUpPage.close();
    console.log(`${theme} ${width}px: clarification task continuation, history, input autosizing, duplicate prevention, retry and keyboard checks passed`);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
