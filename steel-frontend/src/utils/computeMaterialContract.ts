import type { ComputeMaterialKey } from "../types/rag";

export const WEAR_RESISTANT_FEATURES = [
  "SLAB_WIDTH",
  "C",
  "SI",
  "MN",
  "N",
  "NB",
  "V",
  "TI",
  "CU",
  "CR",
  "NI",
  "MO",
  "SOAK_T",
  "SOAK_TIME",
  "R7_DT_AVG",
  "F1_DH_AVG",
  "F7_DH_AVG",
  "F1_ET_AVG",
  "F7_RT_AVG",
  "F7_RS_AVG",
  "CT_AVG",
  "TEMPERING_TEMP_T",
  "TEMPERING_TIME_T",
  "AUSTENITIZING_TEMP_Q",
  "AUSTENITIZING_TIME_Q",
] as const;

const COMPOSITION_FEATURES: Record<ComputeMaterialKey, readonly string[]> = {
  wear_resistant: ["C", "SI", "MN", "N", "NB", "V", "TI", "CU", "CR", "NI", "MO"],
  nb_microalloy: ["硅", "碳", "锰", "磷", "硫", "氮", "铌", "钛"],
};

const NB_SYMBOL_TO_CHINESE: Record<string, string> = {
  C: "碳",
  Si: "硅",
  SI: "硅",
  Mn: "锰",
  MN: "锰",
  P: "磷",
  S: "硫",
  Nb: "铌",
  NB: "铌",
  Ti: "钛",
  TI: "钛",
  N: "氮",
};

function finiteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function recordToComposition(
  material: ComputeMaterialKey,
  record: Record<string, unknown> | undefined,
): Record<string, number> {
  if (!record) return {};
  const composition: Record<string, number> = {};

  for (const feature of COMPOSITION_FEATURES[material]) {
    const sourceKeys = material === "wear_resistant"
      ? [feature]
      : [feature, Object.entries(NB_SYMBOL_TO_CHINESE).find(([, chinese]) => chinese === feature)?.[0] ?? ""];
    for (const sourceKey of sourceKeys) {
      const value = finiteNumber(record[sourceKey]);
      if (value !== null) {
        composition[feature] = value;
        break;
      }
    }
  }
  return composition;
}

export function getSteelMark(
  material: ComputeMaterialKey,
  record: Record<string, unknown> | undefined,
  fallback: string,
): string {
  if (!record) return fallback;
  const keys = material === "wear_resistant"
    ? ["STEEL_MARK", "STEEL_GRADE", "steel_mark", "steel_grade"]
    : ["出钢记号", "板坯钢种"];
  for (const key of keys) {
    const value = record[key];
    if (value !== null && value !== undefined && String(value).trim()) return String(value);
  }
  return fallback;
}
