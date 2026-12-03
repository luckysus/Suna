import type { AgentContextCacheUsage, AgentContextUsage, AgentMessage, AgentRunEvent } from "../agent/types";

export const CONTEXT_SECTIONS = [
  { key: "messages", label: "消息" },
  { key: "system_prompt", label: "系统提示词" },
  { key: "meta_user_context", label: "其他" },
  { key: "skills", label: "技能" },
  { key: "tool_prompt", label: "工具提示词" },
  { key: "system_tool_schemas", label: "系统工具" },
  { key: "mcp_tool_schemas", label: "MCP 工具" },
] as const;

const validTokens = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;

// Distinct hues per category — mono accent mixes look identical as 8px dots.
const SECTION_COLORS: Record<(typeof CONTEXT_SECTIONS)[number]["key"], string> = {
  system_prompt: "#b96549",
  messages: "#3b82f6",
  meta_user_context: "#16a34a",
  skills: "#9333ea",
  tool_prompt: "#d97706",
  system_tool_schemas: "#0891b2",
  mcp_tool_schemas: "#db2777",
};

/** ZCode uses character proportions, descending size, then its fixed category order. */
export function contextUsageSections(usage: AgentContextUsage | null) {
  const sections = CONTEXT_SECTIONS.map((section, index) => ({
    ...section, index, chars: usage?.section_chars[section.key] ?? 0,
  })).filter(section => validTokens(section.chars) && section.chars > 0);
  const totalChars = sections.reduce((sum, section) => sum + section.chars, 0);
  return sections.sort((left, right) => right.chars - left.chars || left.index - right.index)
    .map(section => ({ ...section, percent: section.chars / totalChars,
      color: SECTION_COLORS[section.key] }));
}

function readUsage(event: AgentRunEvent): AgentContextUsage | null {
  const usage = event.payload_summary?.context_usage as AgentContextUsage | undefined;
  if (!usage || !usage.section_chars) return null;
  if (usage.measurement === "unavailable" ? usage.used_tokens !== null
    : !["provider", "estimated"].includes(usage.measurement) || !validTokens(usage.used_tokens)) return null;
  if (usage.measurement === "estimated" && usage.update_kind !== "compacted") return null;
  if (!["request_started", "model_completed", "compacted"].includes(usage.update_kind)) return null;
  if (usage.update_kind === "compacted" ? usage.request_id !== null
    : typeof usage.request_id !== "string" || !usage.request_id.trim()) return null;
  if ([usage.input_tokens, usage.output_tokens].some(value => value !== null && !validTokens(value))) return null;
  if (usage.cache_read_tokens !== null && (!validTokens(usage.cache_read_tokens)
    || !validTokens(usage.input_tokens) || usage.cache_read_tokens > usage.input_tokens)) return null;
  if (!CONTEXT_SECTIONS.every(({ key }) => validTokens(usage.section_chars[key]))) return null;
  return usage;
}

function contextEvents(message: AgentMessage) {
  const events = [...(message.response?.agentEvents || []), ...(message.agentEvents || [])];
  // Fallback runs can share one answer; sequence numbers belong to one run only.
  return events.filter(event => event.payload_summary?.context_usage).sort((left, right) => left.run_id === right.run_id ? right.seq - left.seq
    : (Date.parse(right.timestamp) || 0) - (Date.parse(left.timestamp) || 0));
}

/** Keep the last known watermark across requests, but never cross a compaction boundary. */
export function latestContextUsage(messages: AgentMessage[]): AgentContextUsage | null {
  let pending: AgentContextUsage | null = null;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role !== "assistant") continue;
    for (const event of contextEvents(message)) {
      if (!event.payload_summary?.context_usage) continue;
      const usage = readUsage(event);
      if (!usage) return pending;
      if (usage.update_kind === "compacted" || usage.used_tokens !== null) {
        // New request composition is available before its provider usage.
        if (pending && (pending.section_chars !== usage.section_chars || pending.budget !== usage.budget)) {
          const current = { ...usage, section_chars: pending.section_chars };
          if (pending.budget) current.budget = pending.budget;
          else delete current.budget;
          return current;
        }
        return usage;
      }
      pending ??= usage;
    }
  }
  return pending;
}

function sumTokens(values: (number | null)[]): number | null {
  let total = 0;
  for (const value of values) {
    if (!validTokens(value)) return null;
    total += value;
  }
  return validTokens(total) ? total : null;
}

/** Replay persisted observations; compaction resets the watermark, not cache totals. */
export function contextCacheUsage(messages: AgentMessage[]): AgentContextCacheUsage | null {
  const requests = new Map<string, AgentContextUsage | null>();
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role !== "assistant") continue;
    for (const event of contextEvents(message)) {
      const raw = event.payload_summary?.context_usage as AgentContextUsage | undefined;
      if (!raw || raw.update_kind !== "model_completed") continue;
      if (typeof raw.request_id !== "string" || !raw.request_id.trim()) continue;
      const key = JSON.stringify([event.run_id, raw.request_id]);
      if (!requests.has(key)) requests.set(key, readUsage(event));
    }
  }
  const values = [...requests.values()].filter((value): value is AgentContextUsage => value !== null && (value.input_tokens ?? 0) > 0);
  if (!values.length) return null;
  const inputTokens = sumTokens(values.map(value => value.input_tokens));
  const cacheReadTokens = sumTokens(values.map(value => value.cache_read_tokens ?? 0));
  return {
    request_count: values.length,
    input_tokens: inputTokens,
    cache_read_tokens: cacheReadTokens,
    hit_rate: inputTokens !== null && inputTokens > 0 && cacheReadTokens !== null ? cacheReadTokens / inputTokens : null,
  };
}

export function contextTokenCount(value: number, locale: string, maximumFractionDigits = 1): string {
  if (!Number.isFinite(value)) return "";
  return new Intl.NumberFormat(locale, {
    notation: Math.abs(value) >= 1000 ? "compact" : "standard",
    maximumFractionDigits, minimumFractionDigits: 0,
  }).format(value);
}

export function contextCacheHitRateLabel(hitRate: number | null | undefined, showBelowThreshold = false): string | null {
  if (hitRate == null || !Number.isFinite(hitRate) || hitRate < 0 || hitRate > 1
    || (!showBelowThreshold && hitRate < 0.78)) return null;
  return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1, style: "percent" }).format(hitRate);
}

export function contextUsageRatio(tokens: number | null, capacity: number | null | undefined): number | null {
  return validTokens(tokens) && validTokens(capacity) && capacity > 0 ? tokens / capacity : null;
}
