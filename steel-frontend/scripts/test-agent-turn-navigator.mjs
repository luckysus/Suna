import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildSync } from "esbuild";

const root = process.cwd();
const logicPath = path.join(root, "src", "components", "agent", "agentTurnNavigator.ts");
const componentPath = path.join(root, "src", "components", "agent", "AgentTurnNavigator.tsx");
const panelPath = path.join(root, "src", "components", "agent", "AgentChatPanel.tsx");
const userMessagePath = path.join(root, "src", "components", "agent", "AgentUserMessage.tsx");

assert.ok(fs.existsSync(logicPath), "agent turn navigation logic must exist");

const compiled = buildSync({ entryPoints: [logicPath], bundle: true, write: false, format: "esm", target: "es2020" }).outputFiles[0].text;
const moduleUrl = `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`;
const {
  buildUserTurns,
  calculateTurnRailTranslate,
  calculateTurnWaveWidth,
  getRevealedTurnIndex,
  getActiveTurnIndex,
} = await import(moduleUrl);

assert.deepEqual(
  buildUserTurns([
    { role: "agent", content: "回答 A" },
    { role: "user", content: "  第一个问题  " },
    { role: "user", content: "   " },
    { role: "agent", content: "回答 B" },
    { role: "user", content: "第二个问题" },
  ]),
  [
    { messageIndex: 1, question: "第一个问题" },
    { messageIndex: 4, question: "第二个问题" },
  ],
  "only non-empty raw user questions should become turns",
);

const waiting = status => ({ status, execution_status: status });
const clarificationHistory = [
  { role: "user", content: "计算采购成本和预算余量" },
  { role: "assistant", content: "预算是多少元？", response: waiting("needs_input") },
  { role: "user", content: "1100" },
  { role: "assistant", content: "用量是多少？", response: waiting("needs_input") },
  { role: "user", content: "8kg" },
  { role: "assistant", content: "成本960元，余量140元", response: waiting("completed") },
  { role: "user", content: "新的独立问题" },
];
assert.deepEqual(buildUserTurns(clarificationHistory), [
  { messageIndex: 0, question: "计算采购成本和预算余量" },
  { messageIndex: 6, question: "新的独立问题" },
], "clarification answers must not create separate task navigation items");
assert.deepEqual(buildUserTurns(JSON.parse(JSON.stringify(clarificationHistory))), buildUserTurns(clarificationHistory),
  "loading saved history must retain the same task boundaries");
assert.deepEqual(buildUserTurns(clarificationHistory.map(({response,...message})=>({
  ...message,executionStatus:response?.execution_status,
}))),buildUserTurns(clarificationHistory),"compact history retains execution status without full responses");
assert.deepEqual(buildUserTurns(clarificationHistory.map(({response,...message},index)=>({
  ...message,runId:'run-'+index,
  agentEvents:response?[{run_id:'run-'+index,phase:'run_completed',status:response.status}]:[],
}))),buildUserTurns(clarificationHistory),"legacy saved terminal events also retain the waiting boundary");
assert.deepEqual(buildUserTurns([
  {role:'user',content:'原问题'},
  {role:'assistant',content:'完成',runId:'root',agentEvents:[{run_id:'other',phase:'run_completed',status:'needs_input'}]},
  {role:'user',content:'新问题'},
]),[{messageIndex:0,question:'原问题'},{messageIndex:2,question:'新问题'}],"events from another run cannot join unrelated tasks");
assert.deepEqual(buildUserTurns([
  { role: "user", content: "原问题" },
  { role: "assistant", content: "已结束", response: { ...waiting("completed"), quality_status: "failed" } },
  { role: "user", content: "另一个问题" },
]), [{messageIndex:0,question:"原问题"},{messageIndex:2,question:"另一个问题"}],
  "quality failure must not be interpreted as waiting for a reply");
assert.deepEqual(buildUserTurns([
  { role: "user", content: "采购任务" },
  { role: "user", content: "预算改为1100", teamInstruction: {run_id:"run",message_id:"update",status:"read"} },
  { role: "assistant", content: "完成", response: waiting("completed") },
]), [{messageIndex:0,question:"采购任务"}], "in-flight instructions remain in their task");

assert.equal(getActiveTurnIndex([], 0, 600), -1);
assert.equal(getActiveTurnIndex([40, 240, 520], 0, 600), 0);
assert.equal(getActiveTurnIndex([40, 240, 520], 100, 600), 1);
assert.equal(getActiveTurnIndex([40, 240, 520], 500, 600), 2);

assert.equal(calculateTurnRailTranslate({
  activeIndex: 0,
  itemCount: 2,
  itemHeight: 10,
  viewportHeight: 100,
  edgePadding: 10,
}), 40, "a short rail should be centered");
assert.equal(calculateTurnRailTranslate({
  activeIndex: 0,
  itemCount: 10,
  itemHeight: 10,
  viewportHeight: 60,
  edgePadding: 10,
}), 10, "the first item should enter below the top fade");
assert.equal(calculateTurnRailTranslate({
  activeIndex: 5,
  itemCount: 10,
  itemHeight: 10,
  viewportHeight: 60,
  edgePadding: 10,
}), -25, "a middle active item should stay centered");
assert.equal(calculateTurnRailTranslate({
  activeIndex: 9,
  itemCount: 10,
  itemHeight: 10,
  viewportHeight: 60,
  edgePadding: 10,
}), -50, "the last item should enter above the bottom fade");

assert.equal(
  typeof calculateTurnWaveWidth,
  "function",
  "turn wave width helper must exist",
);
assert.deepEqual(
  Array.from({ length: 5 }, (_, index) => calculateTurnWaveWidth(index, null)),
  [8, 8, 8, 8, 8],
  "idle turn lines must all have the same width",
);
assert.deepEqual(
  Array.from({ length: 9 }, (_, index) => calculateTurnWaveWidth(index, 4)),
  [8, 12, 16, 24, 32, 24, 16, 12, 8],
  "hovered turn lines must form a stepped wave",
);
assert.equal(getRevealedTurnIndex(null, null), null);
assert.equal(getRevealedTurnIndex(3, 1), 1, "keyboard focus must remain visible over hover");
assert.equal(getRevealedTurnIndex(3, null), 3, "hover must drive the wave without keyboard focus");
assert.equal(getRevealedTurnIndex(null, 1), 1, "keyboard focus must drive the wave without hover");

assert.ok(fs.existsSync(componentPath), "AgentTurnNavigator component must exist");
const component = fs.readFileSync(componentPath, "utf8");
const panel = fs.readFileSync(panelPath, "utf8");
const userMessage = fs.readFileSync(userMessagePath, "utf8");

assert.match(component, /buildUserTurns\(messages\)/);
assert.match(component, /maskImage:\s*"linear-gradient\(/);
assert.match(component, /WebkitMaskImage:\s*"linear-gradient\(/);
assert.match(component, /max-md:hidden/);
assert.match(component, /aria-label="本次对话问题导航"/);
assert.match(component, /aria-current=\{active \? "location" : undefined\}/);
assert.match(component, /\{turn\.question\}/, "hover content must show the raw user question");
assert.match(component, /prefers-reduced-motion/);
assert.match(component, /scrollContainer\.scrollTo\(/);
assert.match(component, /TURN_ITEM_HEIGHT\s*=\s*24/, "turn targets need a stable 24px hit height");
assert.match(component, /RAIL_EDGE_PADDING\s*=\s*44/, "rail bounds must match the visual fade");
assert.match(component, /black 44px, black calc\(100% - 44px\)/, "active edge turns must clear the fade");
assert.match(component, /scrollContainer\.firstElementChild/, "content height changes must refresh turn offsets");
assert.match(component, /className="absolute inset-y-0 left-3 w-12 overflow-hidden"/);
assert.match(component, /style=\{\{\s*width:\s*calculateTurnWaveWidth\(index,\s*revealedIndex\)\s*\}\}/);
assert.match(component, /items-center justify-start outline-none/, "turn lines must grow right from one fixed left edge");
assert.match(component, /const revealedIndex = getRevealedTurnIndex\(hoveredIndex, focusedIndex\)/);
assert.match(component, /activeIndex:\s*focusedIndex \?\? activeIndex/, "keyboard focus must bring clipped turns into view");
assert.match(component, /onMouseLeave=\{\(\) => setHoveredIndex\(null\)\}/);
assert.match(component, /event\.currentTarget\.matches\(":focus-visible"\)/);
assert.match(component, /onBlur=\{\(\) => setFocusedIndex\(null\)\}/);
assert.match(component, /onClick=\{\(\) => scrollToTurn\(turn\.messageIndex,\s*index\)\}/);
assert.match(component, /onNavigate\?\.\(\);[\s\S]*scrollContainer\.scrollTo\(/, "turn navigation must pause auto-following before scrolling");
assert.match(component, /className="absolute left-14 z-30/);
assert.match(component, /role="tooltip"/);
assert.match(component, /aria-describedby=\{/);
assert.match(panel, /<AgentTurnNavigator[\s\S]*messages=\{messages\}[\s\S]*scrollContainerRef=\{messagesRef\}[\s\S]*onNavigate=\{onPauseFollowLatest\}/);
assert.match(panel, /<AgentUserMessage/);
assert.match(userMessage, /data-agent-user-turn=\{index\}/);
assert.match(panel, /\[--agent-turn-gutter:clamp\(/);
assert.match(panel, /max-md:\[--agent-turn-gutter:0px\]/);
assert.ok(
  (panel.match(/grid-cols-\[var\(--agent-turn-gutter\)_minmax\(0,1fr\)_var\(--agent-turn-gutter\)\]/g) || []).length >= 2,
  "messages and composer must use the same symmetric desktop gutter",
);
assert.match(panel, /max-md:grid-cols-1/);

console.log("agent turn navigator self-test passed");
