import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/utils/conversationGroups.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
const { groupConversations } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const now = new Date(2026, 8, 14, 12);
const item = (sessionId, days, pinned = false) => ({ sessionId, pinned, updatedAt: new Date(2026, 8, 14 - days, 8).toISOString() });
const input = [item('old', 30), item('week', 6), item('today', 0), item('yesterday', 1), item('month', 7), item('pinned', 80, true), { sessionId: 'invalid', updatedAt: 'invalid' }];
const groups = groupConversations(input, now);
assert.deepEqual(groups.map(g => g.label), ['置顶', '今天', '昨天', '近7天', '近30天', '更早']);
assert.deepEqual(groups.flatMap(g => g.conversations.map(c => c.sessionId)), ['pinned', 'today', 'yesterday', 'week', 'month', 'old', 'invalid']);
assert.equal(input[0].sessionId, 'old', 'must not mutate the source list');
assert.deepEqual(groupConversations([], now), []);
assert.equal(groupConversations([item('last-month-day', 29)], now)[0].label, '近30天');
assert.equal(groupConversations([item('today', 0)], new Date(2026, 8, 15, 0))[0].label, '昨天');
console.log('Conversation grouping checks passed.');
