import KnowledgeContent from './KnowledgeContent';

export default function KnowledgeMarkdown({content}: {content: string}) {
  return <KnowledgeContent content={content} components={{
    a: ({href, children}) => <a href={href} target="_blank" rel="noopener noreferrer" className="underline">{children}</a>,
    img: ({alt}) => <span>{alt}</span>,
    table: ({children}) => <div className="overflow-auto"><table>{children}</table></div>,
  }}/>;
}
