import type { AgentEvidence, AgentMessage, AgentResponse } from "../agent/types";
import type { AnswerReferenceResult, ImageReference } from "../components/answer/AnswerRenderer";
import type { SourceLocator } from "../types/sourceLocations";

export function buildEditedAgentBranch(messages: AgentMessage[], index: number, content: string) {
  const original = messages[index];
  if (!original || original.role !== "user") return null;
  return {
    baseMessages: messages.slice(0, index),
    context: original.context,
    content: content.trim(),
  };
}

export function agentEvidenceToLiteratureResults(response?: AgentResponse | null): AnswerReferenceResult[] {
  const evidence = response?.evidence ?? [];
  return evidence.map((item, index) => {
    const metadata = item.metadata ?? {};
    return {
      evidence_id: item.evidence_id,
      source_id: item.source_id,
      knowledge_base_id: typeof metadata.knowledge_base_id === "string" ? metadata.knowledge_base_id : undefined,
      document_id: typeof metadata.document_id === "string" ? metadata.document_id : undefined,
      source_locators: Array.isArray(metadata.source_locators) ? metadata.source_locators as SourceLocator[] : [],
      content: item.content || item.title || item.source_label || `文献${index + 1}`,
      paper_name: String(metadata.paper_name ?? metadata.paperName ?? item.source_label ?? item.title ?? `文献${index + 1}`),
      header_path: String(metadata.header_path ?? metadata.headerPath ?? item.evidence_level ?? item.type ?? ""),
      similarity_score: typeof item.score === "number" ? item.score : 0,
    };
  });
}

function evidenceToImageReference(item: AgentEvidence): ImageReference {
  const metadata = item.metadata ?? {};
  const imagePath = String(metadata.image_path ?? metadata.imagePath ?? item.source_id ?? "");
  const caption = String(metadata.caption ?? item.content ?? item.title ?? "");
  const paperName = metadata.paper_name ?? metadata.paperName;
  const headerPath = metadata.header_path ?? metadata.headerPath;
  return {
    imagePath,
    caption,
    paperName: paperName != null ? String(paperName) : undefined,
    headerPath: headerPath != null ? String(headerPath) : undefined,
  };
}

/**
 * 把证据中的图片（type==="image"）按 source_label 前缀拆成“图片N”与“金相照片N”两组，
 * 按标签里的编号回填到对应下标，供 AnswerRenderer 的 imageResults / experimentalImageResults 使用。
 */
export function agentEvidenceToImageReferences(
  response?: AgentResponse | null,
  streamEvidence?: AgentEvidence[],
): { imageResults: ImageReference[]; experimentalImageResults: ImageReference[] } {
  const evidence = response?.evidence ?? streamEvidence ?? [];
  const imageResults: ImageReference[] = [];
  const experimentalImageResults: ImageReference[] = [];
  for (const item of evidence) {
    const label = item.source_label ?? "";
    const metalMatch = label.match(/^金相照片(\d+)/);
    const imgMatch = label.match(/^图片(\d+)/);
    if (!metalMatch && !imgMatch) continue;
    if (metalMatch) {
      experimentalImageResults[parseInt(metalMatch[1], 10) - 1] = evidenceToImageReference(item);
    } else if (imgMatch) {
      imageResults[parseInt(imgMatch[1], 10) - 1] = evidenceToImageReference(item);
    }
  }
  return { imageResults, experimentalImageResults };
}
