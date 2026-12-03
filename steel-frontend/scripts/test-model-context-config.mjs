import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";

function compile(path, imports) {
  const code = ts.transpileModule(fs.readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", "window", "document", code)(name => {
    assert.ok(name in imports, `unexpected import ${name}`);
    return imports[name];
  }, module, module.exports, browser, documentSurface);
  return module.exports;
}
const timers = new Map();
const intervals = new Map();
const windowEvents = new Map();
const documentEvents = new Map();
let timerId = 0;
const browser = {
  setTimeout: callback => { timers.set(++timerId, callback); return timerId; },
  clearTimeout: id => timers.delete(id),
  setInterval: callback => { intervals.set(++timerId, callback); return timerId; },
  clearInterval: id => intervals.delete(id),
  addEventListener: (name, callback) => windowEvents.set(name, callback),
  removeEventListener: name => windowEvents.delete(name),
};
const documentSurface = { visibilityState: "visible", addEventListener: (name, callback) => documentEvents.set(name, callback), removeEventListener: name => documentEvents.delete(name) };
const flush = async () => { for (const [id, callback] of [...timers]) { timers.delete(id); callback(); } await Promise.resolve(); await Promise.resolve(); };
const settings = compile("src/types/modelContext.ts", {});
assert.deepEqual(settings.recommendedContextWindow(), { mode: "recommended", tokens: null });
assert.deepEqual(settings.contextWindowSettings({ mode: "manual", tokens: 123456, effective_tokens: 123456, rules_revision: 31 }),
  { mode: "manual", tokens: 123456 }, "resolved fields are never saved as personal overrides");
for (const value of [null, { mode: "recommended", tokens: null }, { mode: "manual", tokens: 200000 }]) assert.ok(settings.validContextWindow(value));
for (const tokens of [null, 0, -1, 1.2, NaN, 2147483648]) assert.equal(settings.validContextWindow({ mode: "manual", tokens }), false);

const jsx = (type, props) => ({ type, props });
function hookHarness() {
  const slots = [];
  let cursor = 0;
  return {
    render: callback => { cursor = 0; return callback(); },
    close: () => slots.forEach(slot => slot?.cleanup?.()),
    react: {
      useState: initial => {
        const index = cursor++;
        if (!(index in slots)) slots[index] = { value: initial };
        return [slots[index].value, value => { slots[index].value = value; }];
      },
      useEffect: (callback, deps) => {
        const index = cursor++;
        const previous = slots[index];
        if (previous && deps.every((value, i) => Object.is(value, previous.deps[i]))) return;
        previous?.cleanup?.();
        slots[index] = { deps, cleanup: callback() };
      },
      useRef: initial => {
        const index = cursor++;
        if (!(index in slots)) slots[index] = { current: initial };
        return slots[index];
      },
      useCallback: (callback, deps) => {
        const index = cursor++;
        const previous = slots[index];
        if (previous && deps.every((value, i) => Object.is(value, previous.deps[i]))) return previous.callback;
        slots[index] = { deps, callback };
        return callback;
      },
    },
  };
}
function elements(node) {
  if (!node || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap(elements);
  return [node, ...elements(node.props?.children)];
}
const pending = [];
const requests = [];
const harness = hookHarness();
const Editor = compile("src/components/profile/ModelContextWindowEditor.tsx", {
  react: harness.react,
  "react/jsx-runtime": { jsx, jsxs: jsx },
  "../../types/modelContext": settings,
  "../../services/knowledgeWorkspace": { knowledgeRequest: (path, method, body, options) => {
    requests.push({ path, method, body, options });
    return new Promise(resolve => pending.push(resolve));
  } },
}).default;
let value = settings.recommendedContextWindow();
let modelName = "model-a";
const render = () => harness.render(() => Editor({ provider: "custom", modelName, baseUrl: "https://api.example/v1", value, onChange: next => { value = next; } }));
render();
await flush();
assert.deepEqual(requests[0].body.context_window, settings.recommendedContextWindow());
assert.equal(requests[0].path, "/model-context/resolve");
modelName = "model-b";
render();
assert.equal(requests[0].options.signal.aborted, true, "model changes invalidate in-flight recommendations");
await flush();
pending[1]({ mode: "recommended", tokens: null, effective_tokens: 500000, recommended_tokens: 500000, source: "model_rule", rules_revision: 31 });
await Promise.resolve();
let tree = elements(render());
assert.equal(tree.find(node => node.props?.["aria-label"] === "上下文容量 Token").props.placeholder, "500000");
pending[0]({ recommended_tokens: 100000 });
await Promise.resolve();
tree = elements(render());
assert.equal(tree.find(node => node.props?.["aria-label"] === "上下文容量 Token").props.placeholder, "500000", "late stale response cannot replace current capacity");
tree.find(node => node.props?.["aria-label"] === "上下文容量模式").props.onChange({ target: { value: "manual" } });
assert.deepEqual(value, { mode: "manual", tokens: 500000 }, "manual mode materializes the current effective value");
tree = elements(render());
tree.find(node => node.props?.["aria-label"] === "上下文容量 Token").props.onChange({ target: { value: "123456" } });
assert.deepEqual(value, { mode: "manual", tokens: 123456 });
tree = elements(render());
tree.find(node => node.props?.["aria-label"] === "上下文容量模式").props.onChange({ target: { value: "recommended" } });
tree = elements(render());
tree.find(node => node.props?.["aria-label"] === "上下文容量 Token").props.onChange({ target: { value: "" } });
assert.deepEqual(value, { mode: "recommended", tokens: null }, "clearing a sparse override restores inheritance");
harness.close();

const profileHarness = hookHarness();
const profileRequests = [];
let defaultCapacity = 128000;
const { useChatModelProfiles } = compile("src/hooks/useChatModelProfiles.ts", {
  react: profileHarness.react,
  "../services/knowledgeWorkspace": {
    listChatModelProfiles: () => new Promise(resolve => profileRequests.push(resolve)),
    knowledgeRequest: async (_path, _method, body) => {
      assert.equal(body.model_name, "default-model");
      return { mode: "recommended", tokens: null, effective_tokens: defaultCapacity, recommended_tokens: defaultCapacity, rules_revision: 31, source: "model_rule" };
    },
  },
});
let identity = "alice";
let defaultModel = null;
const profileRender = () => profileHarness.render(() => useChatModelProfiles(identity, defaultModel));
profileRender();
profileRequests[0]({ models: [{ id: "alice-model", kind: "chat", context_window: { effective_tokens: 200000 } }] });
await flush();
assert.equal(profileRender().models[0].context_window.effective_tokens, 200000);
windowEvents.get("steel-agent:model-profiles-changed")();
profileRequests[1]({ models: [{ id: "alice-model", kind: "chat", context_window: { effective_tokens: 500000 } }] });
await flush();
assert.equal(profileRender().models[0].context_window.effective_tokens, 500000, "saved capacity refreshes immediately without changing model identity");
windowEvents.get("focus")();
identity = "bob";
assert.deepEqual(profileRender().models, [], "switching users must not display another user's capacities");
profileRequests[3]({ models: [{ id: "bob-model", kind: "chat", context_window: { effective_tokens: 300000 } }] });
await flush();
profileRequests[2]({ models: [{ id: "stale-alice-model", kind: "chat" }] });
await flush();
assert.equal(profileRender().models[0].id, "bob-model", "late requests from another identity cannot replace current model configuration");
assert.equal(intervals.size, 1, "one visible-tab refresh loop handles independent catalog updates");
defaultModel = { provider: "custom", model_name: "default-model", base_url: "https://api.example/v1" };
profileRender();
profileRequests[4]({ models: [] });
await flush();
assert.equal(profileRender().defaultContextWindow.effective_tokens, 128000);
defaultCapacity = 256000;
[...intervals.values()][0]();
profileRequests[5]({ models: [] });
await flush();
assert.equal(profileRender().defaultContextWindow.effective_tokens, 256000, "default models also follow independent rule updates");
identity = null;
assert.deepEqual(profileRender().models, []);
assert.equal(intervals.size, 0);
profileHarness.close();

const profileCode = fs.readFileSync("src/components/profile/ProfileModelManager.tsx", "utf8");
assert.ok(!profileCode.includes("current?.context_window"), "upstream discovery must not overwrite personal capacity settings");
const panelCode = fs.readFileSync("src/components/agent/AgentChatPanel.tsx", "utf8");
assert.ok(panelCode.includes("capacity={selectedModel?.context_window?.effective_tokens}"));
assert.ok(panelCode.includes('key={`${sessionId}:${currentChatModelId}`}'), "capacity updates must retain the same usage state");
console.log("Model context configuration checks passed");
