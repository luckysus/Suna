const FIELD_LABELS: Record<string, string> = {
  username: "用户名", email: "邮箱", password: "密码", token: "重置链接",
  code: "邮箱验证码", captcha_token: "滑块验证", turnstile_token: "人机验证", geetest_token: "极验验证",
};

function formatValidationIssue(issue: any): string {
  const loc = Array.isArray(issue?.loc) ? issue.loc : [];
  const field = String(loc[loc.length - 1] || "");
  const label = FIELD_LABELS[field] || field || "输入内容";
  const type = String(issue?.type || "");
  const ctx = issue?.ctx || {};
  if (type.includes("string_too_short")) return `${label}至少 ${ctx.min_length || 1} 个字符`;
  if (type.includes("string_too_long")) return `${label}最多 ${ctx.max_length || ""} 个字符`;
  if (type.includes("missing")) return `请填写${label}`;
  if (typeof issue?.msg === "string" && issue.msg) return `${label}：${issue.msg}`;
  return `${label}格式不正确`;
}

export function getApiErrorMessage(payload: any, fallback: string): string {
  const detail = payload?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) return detail.map(formatValidationIssue).filter(Boolean).join("；") || fallback;
  if (detail && typeof detail === "object") return detail.message || detail.msg || fallback;
  if (typeof payload?.message === "string") return payload.message;
  return fallback;
}
