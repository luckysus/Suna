import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

// Exercise the real hook with a paused animation clock (background tab or
// final snapshot arriving before the next animation frame).
function mountHook() {
  const slots = [];
  let cursor = 0;
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], value => { slots[i] = value; }];
    },
    useRef(initial) {
      const i = cursor++;
      return slots[i] ??= { current: initial };
    },
    useMemo: fn => fn(),
    useEffect() {},
  };
  const source = fs.readFileSync('src/hooks/useTypewriter.ts', 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
  } }).outputText;
  const context = { exports: {}, require: name => {
    assert.equal(name, 'react');
    return react;
  } };
  vm.runInNewContext(code, context);
  return (text, complete, options) => {
    cursor = 0;
    return context.exports.useTypewriter(text, complete, options);
  };
}

const render = mountHook();
assert.equal(render('', false), '');
render('正在输出的正文', false);
assert.equal(render('最终完整正文', true), '最终完整正文',
  'completion must show the final snapshot without waiting for an animation frame');
assert.equal(render('修正正文', true), '修正正文');
assert.equal(render('', true), '', 'a different empty answer must not reuse stale text');
const restored = mountHook();
assert.equal(restored('恢复的历史正文', true), '恢复的历史正文');

// Also cover the component boundary: final arrives while the outer stream
// flag is still true, then a stale/empty message snapshot is rendered.
const rendererCode = ts.transpileModule(
  fs.readFileSync('src/components/agent/AgentAnswerRenderer.tsx', 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } },
).outputText;
const writer = mountHook();
const context = { exports: {}, require(name) {
  if (name === 'react') return { useMemo: fn => fn(), useState: () => [false, () => {}], useEffect: () => {}, useRef: value => ({ current: value }), useContext: () => null };
  if (name === 'react/jsx-runtime') return { jsx: (type, props) => ({ type, props }),
    jsxs: (type, props) => ({ type, props }), Fragment: 'fragment' };
  if (name.endsWith('/useTypewriter')) return { useTypewriter: writer };
  if (name.endsWith('/agentRunDisplay')) return { stripInternalAgentBlocks: text => text.trim() };
  if (name.endsWith('/agentTeamMessages')) return { instructionTimelineEvents: events => events };
  if (name.endsWith('/agentFlow')) return {
    agentEvidenceToLiteratureResults: () => [], agentEvidenceToImageReferences: () => ({}),
  };
  return { default: name };
} };
vm.runInNewContext(rendererCode, context);
function answerProps(message, streaming) {
  const tree = context.exports.default({ message, streaming });
  return tree.props.children.find(child => child?.props?.['data-agent-answer']).props.children.props;
}
answerProps({ role: 'assistant', content: '' }, true);
const message = { role: 'assistant', content: '', response: { answer: '最终完整正文' } };
assert.equal(answerProps(message, true).answer, '最终完整正文');
assert.equal(answerProps(message, false).answer, '最终完整正文');
assert.equal(answerProps(message, false).streaming, false);
const finalEvent = { phase: 'assistant_message', detail: '时间线中已完成的正文', payload_summary: { is_final_answer: true } };
assert.equal(answerProps({ role: 'assistant', content: '', agentEvents: [finalEvent] }, true).answer,
  '', 'unverified final candidate must stay hidden');
assert.equal(answerProps({ role: 'assistant', content: '', agentEvents: [finalEvent] }, false).answer,
  '', 'replayed candidate must not become the saved answer');
console.log('typewriter completion regression passed');
const live = {
  role: 'assistant', content: '已经实时展示过的完整答案',
  agentEvents: [{ ...finalEvent, status: 'completed' }],
  answerReveal: {text:''},
};
assert.equal(answerProps(live, true).answer, '', 'the timeline event must not jump ahead of the display buffer');
assert.equal(answerProps({ ...live, response: { answer: live.content } }, false).streaming, true,
  'arrival of the final snapshot does not complete a live display buffer');
assert.equal(mountHook()('已显示的文字和未显示的后缀', false, {revealedPrefix:'已显示的文字'}), '已显示的文字',
  'a remounted live answer keeps the already visible prefix');
