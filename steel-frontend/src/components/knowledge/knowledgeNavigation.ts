import type { KnowledgeBase } from "../../services/knowledgeWorkspace";

export const auxiliaryLabels: Record<string, string> = {search: "检索测试", sharing: "共享设置", mcp: "MCP 发布", members: "成员管理", activity: "活动记录", tags: "标签管理", transfers: "复制与迁移", chunking: "分块调试", processing: "处理记录", dataSources: "数据源"};

export function auxiliaryTabs(kb: KnowledgeBase) {
  return ["search", "sharing", "tags", ...(kb.can_manage ? ["mcp", "members", "activity", "dataSources"] : []),
    ...(kb.can_write ? ["transfers"] : []), ...(kb.can_write && kb.kind !== "faq" ? ["chunking", "processing"] : [])];
}

export const knowledgeSettingsGroups = [
  {label: "内容与检索", tabs: ["search", "tags", "chunking", "processing"]},
  {label: "数据与同步", tabs: ["dataSources", "transfers"]},
  {label: "协作与集成", tabs: ["sharing", "members", "mcp"]},
  {label: "运行记录", tabs: ["activity"]},
];
