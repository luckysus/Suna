import ReactMarkdown, {type Components} from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, {defaultSchema} from 'rehype-sanitize';
import rehypeKatex from 'rehype-katex';
import rehypeHighlight from 'rehype-highlight';
import type {ComponentProps} from 'react';
import '../../styles/knowledge-content.css';

const schema = {...defaultSchema, attributes: {...defaultSchema.attributes,
  th: [...(defaultSchema.attributes?.th || []), 'colSpan', 'rowSpan'],
  td: [...(defaultSchema.attributes?.td || []), 'colSpan', 'rowSpan'],
  code: [...(defaultSchema.attributes?.code || []), ['className', /^language-[\w-]+$/]],
}};

// Keep literal delimiters inside fenced and inline code unchanged.
export function normalizeKnowledgeMath(value: string): string {
  const code = /(^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\2[ \t]*(?:\n|$)|(`+)[^\n]*?\3)/gm;
  const math = (text: string) => text.replace(/\\\[([\s\S]*?)\\\]/g, (_, body) => `$$${body}$$`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_, body) => `$${body}$`);
  let result = '', offset = 0;
  for (const match of value.matchAll(code)) {
    result += math(value.slice(offset, match.index)) + match[0];
    offset = match.index! + match[0].length;
  }
  return result + math(value.slice(offset));
}

export default function KnowledgeContent({content, components, remarkPlugins = []}: {
  content: string; components?: Components; remarkPlugins?: ComponentProps<typeof ReactMarkdown>['remarkPlugins'];
}) {
  return <div className="knowledge-content"><ReactMarkdown remarkPlugins={[remarkGfm, remarkMath, ...(remarkPlugins || [])]}
    rehypePlugins={[rehypeRaw, [rehypeSanitize, schema], rehypeKatex, [rehypeHighlight, {detect: false}]]}
    components={{
      a: ({href, children}) => <a href={href} rel="noopener noreferrer" className="underline">{children}</a>,
      img: ({src, alt}) => <img src={src} alt={alt || ''} loading="lazy" referrerPolicy="no-referrer" className="my-3 max-w-full rounded border"/>,
      table: ({children}) => <div className="overflow-x-auto"><table className="my-3 w-full border-collapse text-sm">{children}</table></div>,
      th: ({children, colSpan, rowSpan}) => <th colSpan={colSpan} rowSpan={rowSpan} className="border bg-slate-50 p-2 text-left">{children}</th>,
      td: ({children, colSpan, rowSpan}) => <td colSpan={colSpan} rowSpan={rowSpan} className="border p-2">{children}</td>,
      pre: ({children}) => <pre className="my-3 overflow-auto rounded bg-slate-50 p-3">{children}</pre>,
      ...components,
    }}>{normalizeKnowledgeMath(content)}</ReactMarkdown></div>;
}
