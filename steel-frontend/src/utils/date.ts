/**
 * Universal Beijing Time (Asia/Shanghai, UTC+8) Formatter
 * Handles ISO strings, Unix timestamps (seconds & milliseconds), Date objects, etc.
 */
export function formatBeijingTime(
  val: string | number | Date | null | undefined,
  includeSeconds: boolean = true
): string {
  if (!val) return "—";
  let date: Date | null = null;
  if (typeof val === "number") {
    if (val > 1e11 && val < 5e12) date = new Date(val);
    else if (val > 1e9 && val < 5e9) date = new Date(val * 1000);
  } else if (typeof val === "string") {
    const trimmed = val.trim();
    const num = Number(trimmed);
    if (!isNaN(num) && num > 1e9 && num < 5e9) date = new Date(num * 1000);
    else if (!isNaN(num) && num > 1e11 && num < 5e12) date = new Date(num);
    else {
      const parsed = Date.parse(trimmed);
      if (!isNaN(parsed)) date = new Date(parsed);
    }
  } else if (val instanceof Date) {
    date = val;
  }
  if (!date || isNaN(date.getTime())) return String(val);

  try {
    const parts = new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value || "";
    const ymd = `${get("year")}-${get("month")}-${get("day")}`;
    const hms = includeSeconds
      ? `${get("hour")}:${get("minute")}:${get("second")}`
      : `${get("hour")}:${get("minute")}`;
    return `${ymd} ${hms}`;
  } catch {
    const utc = date.getTime() + date.getTimezoneOffset() * 60000;
    const beijing = new Date(utc + 8 * 3600000);
    const y = beijing.getFullYear();
    const m = String(beijing.getMonth() + 1).padStart(2, "0");
    const d = String(beijing.getDate()).padStart(2, "0");
    const h = String(beijing.getHours()).padStart(2, "0");
    const min = String(beijing.getMinutes()).padStart(2, "0");
    const s = String(beijing.getSeconds()).padStart(2, "0");
    return includeSeconds ? `${y}-${m}-${d} ${h}:${min}:${s}` : `${y}-${m}-${d} ${h}:${min}`;
  }
}

export function formatDateTimeText(value?: string | number | Date | null): string {
  if (!value) return "刚刚";
  return formatBeijingTime(value);
}
