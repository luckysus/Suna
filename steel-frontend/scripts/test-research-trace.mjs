import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const panelPath = path.join(root, "src", "components", "agent", "ResearchTracePanel.tsx");
const rendererPath = path.join(root, "src", "components", "agent", "AgentAnswerRenderer.tsx");
const typesPath = path.join(root, "src", "agent", "types.ts");

assert.ok(fs.existsSync(panelPath), "research trace panel must exist");

const panel = fs.readFileSync(panelPath, "utf8");
const renderer = fs.readFileSync(rendererPath, "utf8");
const types = fs.readFileSync(typesPath, "utf8");

assert.match(panel, /ResearchTracePanel/);
assert.match(panel, /verification_issues/);
assert.match(panel, /next_actions/);
assert.match(panel, /task\.agent_type/);
assert.match(panel, /task\.status/);
assert.match(renderer, /<ResearchTracePanel/);
assert.match(types, /research\?: AgentResearchSnapshot \| null/);
assert.match(types, /interface AgentResearchSnapshot/);

console.log("research trace self-test passed");
