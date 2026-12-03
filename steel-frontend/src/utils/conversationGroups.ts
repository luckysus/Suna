import type { AgentConversationSummary } from "../agent/types";

export function groupConversations(conversations: AgentConversationSummary[], now = new Date()) {
  const labels = ["置顶", "今天", "昨天", "近7天", "近30天", "更早"];
  const groups = labels.map((label) => ({ label, conversations: [] as AgentConversationSummary[] }));
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const boundary = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - days).getTime();
  const timestamp = (item: AgentConversationSummary) => Date.parse(item.updatedAt) || 0;
  for (const conversation of [...conversations].sort((a, b) => timestamp(b) - timestamp(a))) {
    const time = timestamp(conversation);
    const index = conversation.pinned ? 0 : time >= midnight.getTime() ? 1
      : time >= boundary(1) ? 2 : time >= boundary(6) ? 3 : time >= boundary(29) ? 4 : 5;
    groups[index].conversations.push(conversation);
  }
  return groups.filter((group) => group.conversations.length > 0);
}
