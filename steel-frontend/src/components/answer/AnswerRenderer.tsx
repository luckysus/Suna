import React, { useState, type ReactNode } from "react";
import { FileText, Globe, ImageIcon } from "lucide-react";
import { safeHttpUrl } from "../../utils/safeUrl";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { PluggableList } from "unified";
import { grainAnalysisDownloadUrl } from "../../services/agentAttachments";
import { proxyImg } from "../../utils/searchRender";
import CitationDrawer from "./CitationDrawer";
import CitationHoverCard from "./CitationHoverCard";
import type { SourceReference } from "../../types/sourceLocations";
import type { AgentWebSource } from "../../agent/types";
export interface AnswerReferenceResult extends SourceReference {
  evidence_id?: string;
  source_id?: string;
  paper_name: string;
  header_path: string;
  content: string;
  similarity_score: number;
}

export interface ImageReference {
  imagePath: string;
  caption: string;
  paperName?: string;
  headerPath?: string;
}

type MarkdownNode = { type: string; value?: string; url?: string; children?: MarkdownNode[] };

// Older answers put the protected download path in inline code.
const remarkGrainReportLinks = () => (tree: MarkdownNode) => {
  const visit = (node: MarkdownNode) => {
    if (node.type === "link" || node.type === "linkReference") return;
    node.children?.forEach((child, index, children) => {
      if (child.type === "inlineCode" && grainAnalysisDownloadUrl(child.value)) {
        children[index] = { type: "link", url: child.value, children: [{ type: "text", value: "下载金相分析 ZIP" }] };
      } else {
        visit(child);
      }
    });
  };
  visit(tree);
};
const answerRemarkPlugins: PluggableList = [[remarkGfm, { singleTilde: false }], remarkGrainReportLinks];

type HastNode = {
  type: string;
  value?: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
};

const INTERNAL_TOKEN_RE = /AIREFTOKEN\d+AIREFEND|AIIMGTOKEN\d+AIIMGEND|AIMETALTOKEN\d+AIMETALEND|AIWEBTOKEN\d+AIWEBEND/g;

/**
 * Apply the same tail treatment as WeKnora after Markdown has become HAST.
 * Doing this after parsing keeps the fade inside the final real text node,
 * even when the answer ends in a list item, emphasis span, or citation.
 */
const rehypeStreamFadeTail = () => (tree: HastNode) => {
  let target: { parent: HastNode; index: number; start: number; end: number } | null = null;

  const visit = (node: HastNode) => {
    if (node.type === "text" && typeof node.value === "string") {
      let cursor = 0;
      INTERNAL_TOKEN_RE.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = INTERNAL_TOKEN_RE.exec(node.value)) !== null) {
        if (match.index > cursor && node.value.slice(match.index === undefined ? cursor : cursor, match.index).trim()) {
          target = { parent: currentParent!, index: currentIndex!, start: cursor, end: match.index };
        }
        cursor = match.index + match[0].length;
      }
      if (cursor < node.value.length && node.value.slice(cursor).trim()) {
        target = { parent: currentParent!, index: currentIndex!, start: cursor, end: node.value.length };
      }
    }
    node.children?.forEach((child, index) => {
      const parent = currentParent;
      const parentIndex = currentIndex;
      currentParent = node;
      currentIndex = index;
      visit(child);
      currentParent = parent;
      currentIndex = parentIndex;
    });
  };

  let currentParent: HastNode | null = null;
  let currentIndex: number | null = null;
  visit(tree);
  const selected = target as { parent: HastNode; index: number; start: number; end: number } | null;
  if (!selected || !selected.parent.children) return;

  const value = selected.parent.children[selected.index]?.value;
  if (typeof value !== "string") return;
  const segment = value.slice(selected.start, selected.end);
  const chars = Array.from(segment);
  const tail = chars.slice(Math.max(0, chars.length - 24)).join("");
  const tailText = tail.replace(/^\s+/u, "");
  if (!tailText.trim()) return;
  const tailStart = selected.start + segment.length - tailText.length;
  const replacement: HastNode[] = [];
  const before = value.slice(0, tailStart);
  const after = value.slice(selected.end);
  if (before) replacement.push({ type: "text", value: before });
  replacement.push({
    type: "element",
    tagName: "span",
    properties: { className: ["stream-fade-tail"] },
    children: [{ type: "text", value: tailText }],
  });
  if (after) replacement.push({ type: "text", value: after });
  selected.parent.children.splice(selected.index, 1, ...replacement);
};

function ReferenceTag({
  index,
  content,
  paperName,
  headerPath,
  onOpen,
}: {
  index: number;
  content: string;
  paperName: string;
  headerPath: string;
  onOpen?: () => void;
}) {
  return (
    <CitationHoverCard tagLabel={<span title={paperName} aria-label={`引用 ${index}：${paperName}`}>{index}</span>} onTagClick={onOpen}>
      <div className="flex items-start gap-2.5 px-4 pt-4 pb-2.5 border-b border-slate-100">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-indigo-50 mt-0.5">
          <FileText size={14} className="text-indigo-500" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <h4 className="text-sm font-semibold text-slate-900 leading-snug break-words">{paperName}</h4>
          <p className="mt-0.5 text-sm text-indigo-500 font-medium break-words">{headerPath}</p>
        </div>
      </div>
      <div className="px-4 py-3">
        <p className="text-[15px] text-slate-600 leading-relaxed line-clamp-6">
          {content}
        </p>
      </div>
    </CitationHoverCard>
  );
}

function ImageReferenceTag({
  label,
  index,
  image,
}: {
  label: string;
  index: number;
  image: ImageReference;
}) {
  return (
    <CitationHoverCard tagLabel={`${label}${index}`}>
      <div className="flex items-start gap-2.5 px-4 pt-4 pb-2.5 border-b border-slate-100">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-indigo-50 mt-0.5">
          <ImageIcon size={14} className="text-indigo-500" />
        </div>
        <div className="min-w-0 flex-1">
          <h4 className="text-sm font-semibold text-slate-900 leading-snug break-words">{image.paperName || label}</h4>
          {image.headerPath ? (
            <p className="mt-0.5 text-sm text-indigo-500 font-medium break-words">{image.headerPath}</p>
          ) : null}
        </div>
      </div>
      <div className="px-4 py-3">
        <div className="overflow-hidden rounded-lg border border-slate-100 bg-slate-50">
          <img
            src={proxyImg(image.imagePath)}
            alt={image.caption || label}
            width={340}
            height={224}
            className="max-h-56 w-full h-auto object-contain"
            loading="lazy"
          />
        </div>
        {image.caption ? (
          <p className="mt-2 text-[15px] text-slate-600 leading-relaxed line-clamp-3">
            {image.caption}
          </p>
        ) : null}
      </div>
    </CitationHoverCard>
  );
}

function InlineReferenceText({ index, prefix = "文献" }: { index: number; prefix?: string }) {
  return (
    <span className="ref-tag cursor-default text-indigo-600 font-medium">
      {prefix}{index}
    </span>
  );
}

function SiteIcon({ site }: { site?: string }) {
  const [failed, setFailed] = useState(false);
  if (!site || failed) return <Globe size={14} className="text-indigo-500" aria-hidden="true" />;
  return (
    <img
      src={`https://${site}/favicon.ico`}
      alt=""
      width={16}
      height={16}
      className="h-4 w-4 rounded-sm object-contain"
      onError={() => setFailed(true)}
    />
  );
}

function WebReferenceTag({ index, source }: { index: number; source: AgentWebSource }) {
  return (
    <CitationHoverCard
      tagLabel={
        <sup className="mx-0.5 inline-flex min-w-[16px] items-center justify-center rounded-[5px] bg-indigo-50 px-1 text-[11px] font-semibold text-indigo-600">
          {index}
        </sup>
      }
    >
      <div className="flex items-start gap-2.5 px-4 pt-4 pb-2.5 border-b border-slate-100">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-indigo-50 mt-0.5 overflow-hidden">
          <SiteIcon site={source.site} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="truncate">{[source.author, source.site].filter(Boolean).join(" · ")}</span>
            {source.date ? <span className="shrink-0">{source.date}</span> : null}
          </div>
          <a
            href={safeHttpUrl(source.url)}
            target="_blank"
            rel="noreferrer"
            className="mt-0.5 block rounded text-sm font-semibold text-slate-900 leading-snug break-words hover:text-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            {source.title}
          </a>
        </div>
      </div>
      {source.snippet ? (
        <div className="px-4 py-3">
          <p className="text-[15px] text-slate-600 leading-relaxed line-clamp-5">{source.snippet}</p>
        </div>
      ) : null}
    </CitationHoverCard>
  );
}

export default function AIAnswerRenderer({
  answer,
  literatureResults,
  imageResults = [],
  experimentalImageResults = [],
  fallbackPrefix = "文献",
  webSources = [],
  streaming = false,
  onOpenReference,
}: {
  answer: string;
  literatureResults: AnswerReferenceResult[];
  imageResults?: ImageReference[];
  experimentalImageResults?: ImageReference[];
  fallbackPrefix?: string;
  webSources?: AgentWebSource[];
  streaming?: boolean;
  onOpenReference?: (index: number) => void;
}) {
  const [selectedCitation, setSelectedCitation] = useState<(AnswerReferenceResult & { index: number }) | null>(null);

  const preprocessAnswer = (text: string): string => {
    if (webSources.length) {
      text = text.replace(/\[(\d+)\]/g, (m, n) => {
        const i = parseInt(n, 10);
        return i >= 1 && i <= webSources.length ? `AIWEBTOKEN${i}AIWEBEND` : m;
      });
    }
    text = text.replace(/(?:文献|参考资料|成分标准|耐磨钢知识库|知识库)(\d+)([、,，]\d+)+/g, (match) => {
      const nums = match.match(/\d+/g) || [];
      return nums.map(n => `AIREFTOKEN${n}AIREFEND`).join("、");
    });
    text = text.replace(/(?:文献|参考资料|成分标准|耐磨钢知识库|知识库)(\d+)/g, "AIREFTOKEN$1AIREFEND");
    text = text.replace(/金相照片(\d+)([、,，]\d+)+/g, (match) => {
      const nums = match.match(/\d+/g) || [];
      return nums.map(n => `AIMETALTOKEN${n}AIMETALEND`).join("、");
    });
    text = text.replace(/金相照片(\d+)/g, "AIMETALTOKEN$1AIMETALEND");
    text = text.replace(/图片(\d+)([、,，]\d+)+/g, (match) => {
      const nums = match.match(/\d+/g) || [];
      return nums.map(n => `AIIMGTOKEN${n}AIIMGEND`).join("、");
    });
    text = text.replace(/图片(\d+)/g, "AIIMGTOKEN$1AIIMGEND");
    return text;
  };

  const postprocessContent = (content: ReactNode): ReactNode => {
    if (typeof content === "string") {
      const parts = content.split(/(AIREFTOKEN\d+AIREFEND|AIIMGTOKEN\d+AIIMGEND|AIMETALTOKEN\d+AIMETALEND|AIWEBTOKEN\d+AIWEBEND)/g);
      return parts.map((part, idx) => {
        const webMatch = part.match(/^AIWEBTOKEN(\d+)AIWEBEND$/);
        if (webMatch) {
          const webIndex = parseInt(webMatch[1], 10);
          const src = webSources[webIndex - 1];
          if (src) {
            return <WebReferenceTag key={idx} index={webIndex} source={src} />;
          }
          return null;
        }
        const refMatch = part.match(/^AIREFTOKEN(\d+)AIREFEND$/);
        if (refMatch) {
          const refIndex = parseInt(refMatch[1], 10);
          const lit = literatureResults[refIndex - 1];
          if (lit) {
            return (
              <ReferenceTag
                key={idx}
                index={refIndex}
                content={lit.content}
                paperName={lit.paper_name}
                headerPath={lit.header_path}
                onOpen={() => {
                  if (onOpenReference) onOpenReference(refIndex - 1);
                  else setSelectedCitation({ ...lit, index: refIndex });
                }}
              />
            );
          }
          return <InlineReferenceText key={idx} index={refIndex} prefix={fallbackPrefix} />;
        }
        const imgMatch = part.match(/^AIIMGTOKEN(\d+)AIIMGEND$/);
        if (imgMatch) {
          const imgIndex = parseInt(imgMatch[1], 10);
          const img = imageResults[imgIndex - 1];
          if (img) {
            return <ImageReferenceTag key={idx} label="图片" index={imgIndex} image={img} />;
          }
          return <InlineReferenceText key={idx} index={imgIndex} prefix="图片" />;
        }
        const metalMatch = part.match(/^AIMETALTOKEN(\d+)AIMETALEND$/);
        if (metalMatch) {
          const metalIndex = parseInt(metalMatch[1], 10);
          const img = experimentalImageResults[metalIndex - 1];
          if (img) {
            return <ImageReferenceTag key={idx} label="金相照片" index={metalIndex} image={img} />;
          }
          return <InlineReferenceText key={idx} index={metalIndex} prefix="金相照片" />;
        }
        return part;
      });
    }
    if (Array.isArray(content)) {
      return content.map((child, idx) => (
        <span key={idx}>{postprocessContent(child)}</span>
      ));
    }
    return content;
  };

  const components: Components = {
    p: ({ children }) => {
      return <p>{postprocessContent(children)}</p>;
    },
    li: ({ children }) => {
      return <li>{postprocessContent(children)}</li>;
    },
    strong: ({ children }) => {
      return <strong>{postprocessContent(children)}</strong>;
    },
    em: ({ children }) => {
      return <em>{postprocessContent(children)}</em>;
    },
    del: ({ children }) => {
      return <span>{postprocessContent(children)}</span>;
    },
    span: ({ children, className }) => {
      return <span className={className}>{postprocessContent(children)}</span>;
    },
    a: ({ children, href }) => {
      const download = grainAnalysisDownloadUrl(href);
      if (download) {
        return (
          <a href={download} download="grain-analysis.zip" className="rounded font-medium underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
            {postprocessContent(children)}
          </a>
        );
      }
      return (
        <a href={href} target="_blank" rel="noreferrer" className="rounded underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
          {postprocessContent(children)}
        </a>
      );
    },
    td: ({ children }) => {
      return <td>{postprocessContent(children)}</td>;
    },
    th: ({ children }) => {
      return <th>{postprocessContent(children)}</th>;
    },
  };

  const processedAnswer = preprocessAnswer(answer);

  return (
    <>
      <ReactMarkdown
        remarkPlugins={answerRemarkPlugins}
        rehypePlugins={streaming ? [rehypeStreamFadeTail] : undefined}
        components={components}
      >
        {processedAnswer}
      </ReactMarkdown>
      <CitationDrawer reference={selectedCitation} onClose={() => setSelectedCitation(null)} />
    </>
  );
}
