import {MessageSquare} from 'lucide-react';
import {useEffect, useRef} from 'react';
import type {AgentPageContext} from '../../agent/types';
import {buttonClass} from './KnowledgeSettingsForm';

export default function KnowledgePageAssistant({context, title, iconOnly = false, compactOnMobile = false}: {context: AgentPageContext; title: string; iconOnly?: boolean; compactOnMobile?: boolean}) {
  const anchor = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const publish = () => window.dispatchEvent(new CustomEvent('knowledge-assistant:context', {detail: {context, title, anchor: anchor.current}}));
    publish();window.addEventListener('knowledge-assistant:ready', publish);
    return () => window.removeEventListener('knowledge-assistant:ready', publish);
  }, [context.knowledge_base_id, context.document_id, context.wiki_page_id, title]);
  return <button ref={anchor} type="button" className={iconOnly ? "rounded p-2 text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500" : `${buttonClass}${compactOnMobile ? " max-lg:h-9 max-lg:w-9 max-lg:px-0" : ""}`} title="询问助手" aria-label="询问当前文档助手" onMouseDown={event => event.preventDefault()} onClick={event => window.dispatchEvent(new CustomEvent('knowledge-assistant:open', {detail: {context, title, anchor: event.currentTarget}}))}>{iconOnly ? <MessageSquare size={18}/> : <><MessageSquare size={16} className="shrink-0"/><span className={compactOnMobile ? "hidden lg:inline" : undefined}>询问助手</span></>}</button>;
}
