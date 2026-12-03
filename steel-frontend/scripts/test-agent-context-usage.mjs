import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import React from "react";
import ts from "typescript";

const source = fs.readFileSync("src/utils/agentContextUsage.ts", "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2020, target: ts.ScriptTarget.ES2020 } }).outputText;
const { CONTEXT_SECTIONS, latestContextUsage, contextCacheUsage, contextCacheHitRateLabel, contextTokenCount, contextUsageRatio, contextUsageSections } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
const model = { id: "profile", provider: "custom", model_name: "chat-model", base_url: "https://example.test/v1" };
const usage = { request_id: "request-1", provider: model.provider, model_name: model.model_name, base_url: model.base_url, cache_read_tokens: null,
  input_tokens: 1000, output_tokens: 200, used_tokens: 1200, measurement: "provider", update_kind: "model_completed",
  section_chars: { messages: 600, system_prompt: 200, meta_user_context: 50, skills: 0, tool_prompt: 50, system_tool_schemas: 100, mcp_tool_schemas: 0 } };
const event = (seq, data = usage) => ({ event_id: `e${seq}`, run_id: "main-run", seq, payload_summary: { context_usage: data } });
const assistant = events => ({ role: "assistant", content: "", agentEvents: events });

assert.equal(latestContextUsage([]), null);
assert.equal(latestContextUsage([assistant([event(1)])]), usage, "live messages expose numeric context metrics");
assert.equal(latestContextUsage([{ role: "assistant", response: { agentEvents: [event(1)] } }]), usage, "saved responses expose the same snapshot");
const switchedUsage = { ...usage, model_name: "other", provider: "other" };
assert.equal(latestContextUsage([assistant([event(1, switchedUsage)])]), switchedUsage,
  "the conversation retains its latest measured watermark across model changes");
const next = { ...usage, input_tokens: 2000, used_tokens: 2200, section_chars: { ...usage.section_chars, messages: 1300 } };
assert.equal(latestContextUsage([assistant([event(3, next), event(1)])]), next, "the newest round is a snapshot, not accumulated usage");
assert.equal(latestContextUsage([assistant([event(99, next)]), assistant([event(1)])]), usage, "sequence numbers are scoped to each run");
for (const invalid of [{ ...usage, input_tokens: -1 }, { ...usage, measurement: "estimated" }, { ...usage, measurement: "unknown" },
  { ...usage, measurement: "unavailable" }, { ...usage, used_tokens: null }, { ...usage, used_tokens: -1 },
  { ...usage, output_tokens: NaN }, { ...usage, update_kind: "other" },
  { ...usage, request_id: null }, { ...usage, request_id: "" }, { ...usage, cache_read_tokens: undefined },
  { ...usage, cache_read_tokens: -1 }, { ...usage, cache_read_tokens: 1001 },
  { ...usage, section_chars: {} }, { ...usage, section_chars: { ...usage.section_chars, messages: NaN } },
  { ...usage, section_chars: { system_prompt: 200, history: 300, tool_results: 250, current_request: 50, tool_schemas: 200 } }]) {
  assert.equal(latestContextUsage([assistant([event(1, invalid)])]), null);
}
const actual = { ...usage, input_tokens: 1234, used_tokens: 1434, measurement: "provider" };
assert.equal(latestContextUsage([assistant([event(1), event(2, actual)])]), actual, "upstream input tokens are independent of character counts");
const pending = { ...usage, request_id: "pending-request", input_tokens: null, output_tokens: null, used_tokens: null, measurement: "unavailable", update_kind: "request_started" };
assert.equal(latestContextUsage([assistant([event(1, actual), event(2, pending)])]), actual, "new requests preserve the last known watermark");
assert.equal(latestContextUsage([assistant([event(99, actual)]), assistant([event(1, pending)])]), actual, "preservation also works across user turns and saved history");
assert.equal(latestContextUsage([assistant([event(1, pending)])]), pending, "first request has no fabricated watermark");
const changedPrompt = { ...pending, section_chars: { ...pending.section_chars, skills: 2000 } };
const inFlight = latestContextUsage([assistant([event(1, actual), event(2, changedPrompt)])]);
assert.equal(inFlight.used_tokens, actual.used_tokens, "in-flight composition must retain the confirmed provider watermark");
assert.equal(inFlight.section_chars, changedPrompt.section_chars, "composition follows the actual latest request even before provider usage arrives");
const pendingBudget = { context_window_tokens: 4800, input_budget_tokens: 3500,
  compression_threshold_tokens: 3200, reserved_output_tokens: 1000, safety_tokens: 300 };
assert.deepEqual(latestContextUsage([assistant([event(1, actual), event(2, { ...pending, budget: pendingBudget })])]).budget,
  pendingBudget, "the current request budget replaces an older watermark's budget immediately");
assert.equal(latestContextUsage([assistant([event(1, { ...actual, input_tokens: 0, output_tokens: 0, used_tokens: 0 })])])?.used_tokens, 0, "reported zero is different from missing usage");
const compacted = { ...pending, request_id: null, update_kind: "compacted", measurement: "estimated", used_tokens: 320 };
const compactedEvents = [event(1, actual), event(3, pending), event(2, compacted)];
assert.equal(latestContextUsage([assistant(compactedEvents)]), compacted, "compaction prevents recovering a pre-compaction watermark even after a request failure");
assert.equal(latestContextUsage([{ role: "assistant", response: { agentEvents: compactedEvents } }]), compacted, "cold history recovery obeys the same boundary");
assert.equal(latestContextUsage([assistant([event(99, actual)]), assistant([event(1, compacted), event(2, pending)])]), compacted, "compaction boundary blocks older runs too");
const unknownCompaction = { ...compacted, used_tokens: null, measurement: "unavailable" };
assert.equal(latestContextUsage([assistant([event(1, actual), event(2, unknownCompaction)])]), unknownCompaction,
  "a boundary without a valid post-compact count still blocks the old watermark");
const failedCompletion = { ...pending, update_kind: "model_completed" };
assert.equal(latestContextUsage([assistant([event(1, compacted), event(2, failedCompletion)])]), compacted,
  "failed or missing provider usage must preserve the compacted watermark");
assert.deepEqual(latestContextUsage(JSON.parse(JSON.stringify([assistant(compactedEvents)]))), compacted,
  "cold recovery preserves a local post-compact count and its measurement source");
const earlierRun = { ...event(99, actual), run_id: "direct", timestamp: "2026-10-15T08:00:00.000" };
const fallbackRun = { ...event(1, compacted), run_id: "workflow", timestamp: "2026-10-15T08:00:01.000" };
assert.equal(latestContextUsage([assistant([fallbackRun, earlierRun])]), compacted, "fallback run sequences cannot revive an earlier watermark within the same answer");
const calibrated = { ...usage, input_tokens: 400, output_tokens: 50, used_tokens: 450 };
assert.equal(latestContextUsage([assistant([...compactedEvents, event(4, calibrated)])]), calibrated, "provider recalibrates the compacted watermark without accumulating old usage");
assert.equal(contextUsageRatio(latestContextUsage([assistant([event(1)])]).used_tokens, 2400), 0.5);
assert.equal(contextUsageRatio(1000, 10000), 0.1);
assert.equal(contextUsageRatio(11000, 10000), 1.1, "over-capacity usage must remain visible");
for (const capacity of [null, undefined, 0, -1, NaN, "1000"]) assert.equal(contextUsageRatio(1000, capacity), null);
assert.equal(contextUsageRatio(null, 10000), null, "no request does not mean zero usage");

assert.deepEqual(CONTEXT_SECTIONS.map(({ label }) => label), ["消息", "系统提示词", "其他", "技能", "工具提示词", "系统工具", "MCP 工具"]);
const sections = contextUsageSections(usage);
assert.deepEqual(sections.map(({ key }) => key), ["messages", "system_prompt", "system_tool_schemas", "meta_user_context", "tool_prompt"],
  "categories follow ZCode descending size and stable tie order; zero usage is omitted");
assert.deepEqual(sections.map(({ percent }) => percent), [0.6, 0.2, 0.1, 0.05, 0.05]);
assert.equal(contextUsageSections({ ...usage, used_tokens: 99999 })[0].percent, 0.6, "composition is independent of provider token counts");
assert.deepEqual(contextUsageSections(null), []);
assert.deepEqual(contextUsageSections({ ...usage, section_chars: Object.fromEntries(CONTEXT_SECTIONS.map(({ key }) => [key, 0])) }), []);
const withMcp = contextUsageSections({ ...usage, section_chars: { ...usage.section_chars, mcp_tool_schemas: 3000 } });
assert.equal(withMcp[0].key, "mcp_tool_schemas");
assert.equal(withMcp[0].percent, 0.75);
assert.equal(sections[0].color, "#3b82f6", "messages keep a fixed blue");
assert.equal(sections[1].color, "#b96549", "system prompt keeps accent terracotta");
assert.equal(withMcp[0].color, "#db2777", "each category has a stable distinct hue");
assert.notEqual(new Set(sections.map(({ color }) => color)).size, 1, "section colors must be distinguishable");

const cached = (requestId, input, read) => ({ ...usage, request_id: requestId, input_tokens: input,
  output_tokens: 0, used_tokens: input, cache_read_tokens: read });
const firstCached = event(1, cached("first", 1000, 0));
const secondCached = event(2, cached("second", 9000, 8000));
const cacheMessages = [assistant([firstCached]), assistant([secondCached])];
const weightedCache = { request_count: 2, input_tokens: 10000, cache_read_tokens: 8000, hit_rate: 0.8 };
assert.deepEqual(contextCacheUsage(cacheMessages), weightedCache, "cache rate uses token-weighted totals, not a mean of per-request percentages");
assert.equal(latestContextUsage(cacheMessages).used_tokens, 9000, "cache totals do not replace the latest context watermark");
assert.deepEqual(contextCacheUsage(JSON.parse(JSON.stringify(cacheMessages))), weightedCache, "cold restore replays persisted cache readings");
assert.deepEqual(contextCacheUsage([{ ...assistant([firstCached, secondCached]), response: { agentEvents: [firstCached, secondCached] } }]),
  weightedCache, "live events and saved response copies are counted once");
assert.deepEqual(contextCacheUsage([...cacheMessages, assistant([event(3, pending), event(4, compacted)])]), weightedCache,
  "pending and compaction observations do not reset accumulated cache statistics");
assert.deepEqual(contextCacheUsage([assistant([event(1, cached("first", 1000, null)), event(2, cached("first", 1000, 800))])]),
  { request_count: 1, input_tokens: 1000, cache_read_tokens: 800, hit_rate: 0.8 }, "a newer reading replaces earlier partial usage for the same request");
const crossModelMessages = [assistant([firstCached]), assistant([event(2, { ...secondCached.payload_summary.context_usage,
  provider: "other", model_name: "other-model", base_url: "https://other.test/v1" })])];
assert.deepEqual(contextCacheUsage(crossModelMessages), weightedCache, "main-session cache totals include different providers and models");
const auxiliary = { ...event(3), payload_summary: { usage: { prompt_tokens: 90000, prompt_tokens_details: { cached_tokens: 90000 } } } };
assert.deepEqual(contextCacheUsage([...cacheMessages, assistant([auxiliary]), { role: "user", content: "context", agentEvents: [event(4, cached("fake", 1000, 0))] }]),
  weightedCache, "auxiliary usage and user messages never enter main-session cache accounting");
assert.equal(contextCacheUsage([...cacheMessages, assistant([event(3, cached("missing-cache", 1000, null))])]).hit_rate, 8000 / 11000,
  "missing cache reads count as zero while reported input stays in the weighted denominator");
for (const read of [undefined, -1, 1001, NaN]) {
  const result = contextCacheUsage([...cacheMessages, assistant([event(3, cached("unknown", 1000, read))])]);
  assert.deepEqual(result, weightedCache, "invalid contract records cannot poison valid request statistics");
}
const unknownCompletion = { ...pending, request_id: "no-usage", update_kind: "model_completed" };
assert.deepEqual(contextCacheUsage([...cacheMessages, assistant([event(3, unknownCompletion)])]), weightedCache,
  "a request without usage is excluded instead of erasing the session average");
assert.equal(contextCacheUsage([assistant([event(1, cached("zero", 1000, 0))])]).hit_rate, 0, "reported zero remains a known zero");
assert.equal(contextCacheUsage([assistant([event(1, cached("empty", 0, 0))])]), null, "zero input has no defined hit rate");
assert.equal(contextCacheUsage([assistant([event(1, cached("max", Number.MAX_SAFE_INTEGER, 0)), event(2, cached("over", 1, 0))])]).hit_rate, null,
  "unsafe cumulative totals cannot produce a precise-looking rate");
assert.equal(contextCacheUsage([]), null);
assert.equal(contextCacheUsage([assistant([event(1, cached("duplicate", 1000, 800)), event(2, { ...cached("duplicate", 1000, 800), cache_read_tokens: -1 })])]), null,
  "an invalid latest observation never revives an older reading for the same request");
for (const rate of [null, undefined, NaN, Infinity, -0.1, 1.1]) assert.equal(contextCacheHitRateLabel(rate, true), null);
assert.equal(contextCacheHitRateLabel(0.7799), null, "production threshold is applied before rounding");
assert.equal(contextCacheHitRateLabel(0.78), "78%");
assert.equal(contextCacheHitRateLabel(0.8), "80%");
assert.equal(contextCacheHitRateLabel(0), null);
assert.equal(contextCacheHitRateLabel(0, true), "0%", "development shows actual low and zero rates");
assert.equal(contextCacheHitRateLabel(0.12345, true), "12.3%");
assert.equal(contextTokenCount(32000, "en-US"), "32K");
assert.equal(contextTokenCount(128000, "en-US", 0), "128K");
assert.equal(contextTokenCount(32000, "zh-CN"), "3.2万");
assert.equal(contextTokenCount(128000, "zh-CN", 0), "13万");
assert.equal(contextTokenCount(100000000, "zh-CN"), "1亿");
assert.equal(contextTokenCount(999, "en-US"), "999");
assert.equal(contextTokenCount(NaN, "en-US"), "");

const panel = fs.readFileSync("src/components/agent/AgentChatPanel.tsx", "utf8");
const modelButton = panel.match(/<button\s+ref=\{modelButtonRef\}[\s\S]*?<\/button>/)?.[0] || "";
assert.match(modelButton, /whitespace-nowrap/);
assert.doesNotMatch(modelButton, /truncate|max-w-|line-clamp|break-all/);
assert.match(panel, /flex shrink-0 items-center gap-2[^]*?<AgentContextIndicator[^]*?ref=\{modelButtonRef\}/, "ring and model share a fixed flex gap");
assert.match(panel, /overflow-x-auto/, "full model names remain reachable on narrow screens");
const indicator = fs.readFileSync("src/components/agent/AgentContextIndicator.tsx", "utf8");
assert.match(indicator, /var\(--app-surface\)/, "popover follows light and dark theme tokens");
assert.match(indicator, /useDismissiblePopover/);
assert.match(indicator, /createPortal/, "toolbar scrolling must not clip the capacity popover");
assert.match(indicator, /最近一次主模型请求的输入、输出用量/);
assert.match(indicator, /压缩后水位：本地计算/);
assert.match(indicator, /内容构成（按字符数）/);
assert.doesNotMatch(indicator, /estimated_input_tokens|section_tokens_estimate|分项估算/);
assert.match(indicator, /contextUsageSections/);
assert.match(indicator, /percent \* 100/);
assert.match(indicator, /不代表 Token 占比/);
assert.doesNotMatch(indicator, /\} 字符/, "ZCode composition rows show percentages only");

const require = createRequire(import.meta.url);
const indicatorCode = ts.transpileModule(indicator.replaceAll("import.meta.env.DEV", "development"), { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX,
} }).outputText;
function indicatorForEnvironment(development) {
  const indicatorModule = { exports: {} };
  new Function("require", "module", "exports", "document", "development", indicatorCode)(name => {
  if (name === "react") return { useState: () => [true, () => {}], useEffect: () => {}, useRef: () => ({ current: null }), useId: () => "context-test" };
  if (name === "react-dom") return { createPortal: children => children };
  if (name === "../../utils/agentContextUsage") return { contextCacheHitRateLabel, contextTokenCount, contextUsageRatio, contextUsageSections };
  if (name.startsWith("../../hooks/")) return { default: () => ({}) };
  return require(name);
  }, indicatorModule, indicatorModule.exports, { body: {} }, development);
  return indicatorModule.exports.default;
}
const Indicator = indicatorForEnvironment(false);
function elements(node) {
  if (!React.isValidElement(node)) return [];
  return [node, ...React.Children.toArray(node.props.children).flatMap(elements)];
}
const indicatorNodes = (data, capacity, cacheUsage = null, locale = "en-US") => elements(Indicator({ usage: data, capacity, cacheUsage, locale }));
const progressBar = nodes => nodes.find(node => node.props["aria-label"] === "上下文占用");
const quarterNodes = indicatorNodes(usage, 4800);
assert.ok(!quarterNodes.some(node => node.type === "p"), "the compact panel keeps explanations in titles rather than visible paragraphs");
assert.equal(quarterNodes.filter(node => node.props.role === "progressbar").length, 1, "capacity and composition share one progress bar");
const quarterBar = progressBar(quarterNodes);
assert.equal(quarterBar.props["aria-valuenow"], 25);
const quarterFill = elements(quarterBar.props.children)[0];
assert.equal(quarterFill.props.style.width, "25%", "the filled region follows actual token occupancy");
const coloredSegments = React.Children.toArray(quarterFill.props.children);
assert.deepEqual(coloredSegments.map(node => node.props.style.flexBasis), ["60%", "20%", "10%", "5%", "5%"]);
assert.deepEqual(coloredSegments.map(node => node.props.style.backgroundColor), sections.map(section => section.color), "segments match the sorted legend");
assert.equal(parseFloat(quarterFill.props.style.width) * parseFloat(coloredSegments[0].props.style.flexBasis) / 100, 15,
  "25% occupancy and 60% messages cover 15% of the whole capacity");
for (const [used, expectedWidth, expectedValue] of [[1, "0.1%", 0.1], [1000, "100%", 100], [1100, "100%", 100]]) {
  const nodes = indicatorNodes({ ...usage, used_tokens: used }, 1000);
  const bar = progressBar(nodes);
  assert.equal(elements(bar.props.children)[0].props.style.width, expectedWidth, "bar stays within capacity without minimum-width distortion");
  assert.equal(bar.props["aria-valuenow"], expectedValue);
  if (used > 1000) assert.equal(bar.props["aria-valuetext"], "100%", "ZCode clamps displayed occupancy while retaining the actual used count");
}
for (const [data, capacity] of [[null, 4800], [pending, 4800], [unknownCompaction, 4800], [usage, null], [usage, 0], [usage, -1], [{ ...usage, used_tokens: 0 }, 4800]]) {
  assert.deepEqual(indicatorNodes(data, capacity), [], "no valid positive watermark and capacity means no context trigger or panel");
}
assert.equal(progressBar(indicatorNodes(compacted, 1280)).props["aria-valuenow"], 25,
  "a persisted post-compact local count is immediately renderable");
assert.ok(indicatorNodes(compacted, 1280).some(node => node.props.title === "压缩后水位：本地计算，等待上游校准"
  && React.Children.toArray(node.props.children).includes("≈")), "compact estimated usage remains visibly marked and explained on hover");
const summaryText = nodes => nodes.filter(node => Array.isArray(node.props.children)).map(node => node.props.children.join(""));
const budgetNodes = indicatorNodes({ ...usage, budget: pendingBudget }, 4800);
for (const label of ["可用输入预算", "压缩触发阈值", "输出预留", "安全空间"]) {
  assert.ok(!budgetNodes.some(node => node.props.children === label), "runtime budgets stay out of the capacity panel");
}
assert.ok(summaryText(indicatorNodes({ ...usage, used_tokens: 32000 }, 128000)).includes("32K/128K (25%)"));
assert.ok(summaryText(indicatorNodes({ ...usage, used_tokens: 32000 }, 128000, null, "zh-CN")).includes("3.2万/13万 (25%)"));
const noComposition = { ...usage, section_chars: Object.fromEntries(CONTEXT_SECTIONS.map(({ key }) => [key, 0])) };
const plainFill = elements(progressBar(indicatorNodes(noComposition, 4800)).props.children)[0];
assert.equal(plainFill.props.style.width, "25%", "provider occupancy remains usable when composition is absent");
assert.equal(React.Children.count(plainFill.props.children), 0);
assert.ok(plainFill.props.style.backgroundColor, "missing composition uses a single color");
const hasCacheLabel = nodes => nodes.some(node => node.props.children === "平均缓存命中率");
const highCacheNodes = indicatorNodes(usage, 4800, weightedCache);
assert.ok(hasCacheLabel(highCacheNodes));
assert.ok(highCacheNodes.some(node => node.props.children === "80%"));
assert.equal(progressBar(highCacheNodes).props["aria-valuenow"], 25, "cache tokens are not added to or removed from capacity usage");
assert.ok(!hasCacheLabel(indicatorNodes(usage, 4800, { ...weightedCache, hit_rate: null })));
assert.ok(!hasCacheLabel(indicatorNodes(usage, 4800, { ...weightedCache, hit_rate: 0.5 })));
const DevIndicator = indicatorForEnvironment(true);
const devNodes = elements(DevIndicator({ usage, capacity: 4800, cacheUsage: { ...weightedCache, hit_rate: 0 }, locale: "en-US" }));
assert.ok(hasCacheLabel(devNodes), "development panel displays a real zero instead of hiding it as unknown");

const positionCode = ts.transpileModule(fs.readFileSync("src/hooks/usePopoverPosition.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
function positionedPopover(rect, viewportWidth, alignment) {
  let result;
  const listeners = new Map();
  const positionModule = { exports: {} };
  new Function("require", "module", "exports", "window", positionCode)(() => ({
    useState: () => [{}, next => { result = next; }],
    useLayoutEffect: callback => callback(),
  }), positionModule, positionModule.exports, {
    innerWidth: viewportWidth, innerHeight: 900,
    addEventListener: (name, listener) => listeners.set(name, listener), removeEventListener: () => {},
  });
  positionModule.exports.default(true, { current: { getBoundingClientRect: () => rect } }, 320, alignment);
  return { get value() { return result; }, update: listeners.get("scroll") };
}
const triggerRect = { left: 600, right: 632, width: 32, top: 700 };
const centeredPopover = positionedPopover(triggerRect, 1280, "center");
assert.equal(centeredPopover.value.left + centeredPopover.value.width / 2, 616, "capacity panel is centered above its ring");
assert.equal(centeredPopover.value.bottom, 208);
Object.assign(triggerRect, { left: 700, right: 732, top: 650 });
centeredPopover.update();
assert.equal(centeredPopover.value.left + centeredPopover.value.width / 2, 716, "scrolling keeps the panel centered on the moved ring");
assert.equal(centeredPopover.value.bottom, 258);
assert.equal(positionedPopover(triggerRect, 1280).value.left, 412, "model menu retains its default end alignment");
assert.equal(positionedPopover({ ...triggerRect, left: 0, right: 32 }, 1280, "center").value.left, 12);
assert.equal(positionedPopover({ ...triggerRect, left: 1240, right: 1272 }, 1280, "center").value.left, 948);
const narrowPopover = positionedPopover(triggerRect, 280, "center").value;
assert.equal(narrowPopover.left, 12);
assert.equal(narrowPopover.width, 256, "narrow screens keep the complete panel inside the viewport");
console.log("Agent context usage checks passed");
