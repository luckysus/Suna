const labels: Record<string, string> = {
  execution: "执行一致性", tool_execution: "工具执行", tool_contract: "工具结果", structure: "字段结构", count: "条数",
  coverage: "编号覆盖", values: "字段值", evidence: "证据引用", files: "文件产物", runtime_facts: "运行事实", result_semantics: "交付语义", answer_semantics: "全文语义",
};

export function verificationScope(dimensions?: Record<string, string>) {
  const result = { passed: [] as string[], failed: [] as string[], notEvaluated: [] as string[] };
  for (const [key, status] of Object.entries(dimensions || {})) {
    const label = labels[key] || key;
    if (status === "passed") result.passed.push(label);
    else if (status === "failed") result.failed.push(label);
    else result.notEvaluated.push(label);
  }
  return result;
}
