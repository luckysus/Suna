import KnowledgeContent from './KnowledgeContent';
import { API_BASE } from "../../services/api";
import KnowledgeImageCorrections from "./KnowledgeImageCorrections";

export default function KnowledgeParsedDocument({
  content,
  path,
  canWrite = false,
}: {
  content: string;
  path?: string;
  canWrite?: boolean;
}) {
  return (
    <div className="space-y-3 break-words text-sm leading-7">
      <KnowledgeContent
        content={content}
        components={{
          img: ({ src, alt }) => (
            <img
              loading="lazy"
              alt={alt || ""}
              className="my-3 max-w-full rounded border"
              src={
                src && path && !/^(https?:|data:)/i.test(src)
                  ? `${API_BASE}/api/knowledge-workspace${path}/image?path=${encodeURIComponent(src)}`
                  : src
              }
            />
          ),
          p: ({ children }) => <p className="my-3">{children}</p>,
          h1: ({ children }) => (
            <h1 className="mb-3 mt-5 text-xl font-semibold">{children}</h1>
          ),
          h2: ({ children }) => (
            <h2 className="mb-3 mt-5 text-lg font-semibold">{children}</h2>
          ),
          h3: ({ children }) => (
            <h3 className="mb-2 mt-4 font-semibold">{children}</h3>
          ),
          ul: ({ children }) => <ul className="list-disc pl-5">{children}</ul>,
          ol: ({ children }) => (
            <ol className="list-decimal pl-5">{children}</ol>
          ),
          pre: ({ children }) => (
            <pre className="overflow-x-auto rounded bg-slate-50 p-3">
              {children}
            </pre>
          ),
        }}
      />
      {path && <KnowledgeImageCorrections key={path} path={path} canWrite={canWrite} />}
    </div>
  );
}
