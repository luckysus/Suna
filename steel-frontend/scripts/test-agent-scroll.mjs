import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const effects = [];
const states = [];
const react = {
  useRef: current => ({ current }),
  useState: initial => [initial, value => states.push(value)],
  useCallback: callback => callback,
  useMemo: factory => factory(),
  useEffect: effect => effects.push(effect),
  isAgentScrollNearBottom: ({ scrollTop, clientHeight, scrollHeight }, threshold = 64) => (
    scrollHeight - scrollTop - clientHeight <= threshold
  ),
};
const observers = [];
class ResizeObserver {
  constructor(callback) { this.callback = callback; observers.push(this); }
  observe() {}
  disconnect() { this.disconnected = true; }
}
const source = fs.readFileSync('src/hooks/useAgentScroll.ts', 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const exports = {};
new Function('require', 'exports', 'ResizeObserver', js)(() => react, exports, ResizeObserver);
const panel = exports.useFollowLatestScroll({ enabled: true, resetKey: 'conversation', contentVersion: [] });
// Parent effects can finish before the lazy chat page mounts.
effects.forEach(effect => effect());
function scroller() {
  let top = 0;
  const listeners = new Map();
  return {
    scrollHeight: 1000, clientHeight: 300, firstElementChild: {}, listeners,
    get scrollTop() { return top; },
    set scrollTop(value) { top = Math.max(0, Math.min(value, this.scrollHeight - this.clientHeight)); },
    addEventListener: (name, handler) => listeners.set(name, handler),
    removeEventListener: name => listeners.delete(name),
    fire(name, event = {}) { listeners.get(name)?.(event); },
  };
}
const element = scroller();
panel.containerRef(element);
assert.equal(panel.containerRef.current, element);
assert.equal(element.scrollTop, 700);
const stateBeforeLayoutScroll = states.at(-1);
element.scrollTop = 680;
element.fire('scroll');
assert.equal(states.at(-1), stateBeforeLayoutScroll, 'layout scroll events must not pause following');
element.scrollHeight += 200;
observers.at(-1).callback();
element.fire('scroll');
assert.equal(element.scrollTop, 900, 'automatic layout growth keeps the view at the latest content');
assert.equal(states.at(-1), stateBeforeLayoutScroll, 'automatic scroll events must not show return-to-bottom button');
panel.followLatest();
assert.equal(element.scrollTop, 900);
assert.equal(states.at(-1), true);
element.scrollHeight += 100;
observers.at(-1).callback();
assert.equal(element.scrollTop, 1000, 'resume following delayed markdown rendering');
element.scrollTop = 400;
element.fire('wheel');
element.fire('scroll');
assert.equal(states.at(-1), false, 'scrollbar/keyboard upward scrolling also pauses');
element.scrollHeight += 100;
observers.at(-1).callback();
assert.equal(element.scrollTop, 400, 'manual upward scrolling pauses automatic follow');
element.scrollTop = 1100;
element.fire('wheel');
element.fire('scroll');
assert.equal(states.at(-1), true, 'manual return to bottom resumes');
panel.pauseFollowing();
assert.equal(states.at(-1), false, 'navigator jump pauses following immediately');
element.scrollTop = 998;
element.fire('scroll');
assert.equal(states.at(-1), false, 'initial smooth-scroll frames near bottom must not re-enable following');
element.scrollTop = 0;
element.scrollHeight += 150;
observers.at(-1).callback();
assert.equal(element.scrollTop, 0, 'layout growth after navigator jump must not snap back to bottom');
panel.containerRef(null);
assert.equal(element.listeners.size, 0);
assert.equal(observers.at(-1).disconnected, true);
const reopened = scroller();
panel.containerRef(reopened);
assert.equal(reopened.listeners.has('scroll'), true, 'reopened panel rebinds without parent effects');
panel.containerRef(null);
effects.length = 0;
const history = exports.useFollowLatestScroll({ enabled: true, resetKey: 'settled-task', contentVersion: [], followOnReset: false });
effects.forEach(effect => effect());
const historicalElement = scroller();
history.containerRef(historicalElement);
assert.equal(historicalElement.scrollTop, 0, 'finished task details open at the goal');
historicalElement.scrollHeight += 100;
observers.at(-1).callback();
assert.equal(historicalElement.scrollTop, 0, 'initial measurement does not send a finished task to its footer');
history.followLatest();
assert.equal(historicalElement.scrollTop, 800);
history.containerRef(null);
console.log('chat and subagent shared scroll lifecycle checks passed');
