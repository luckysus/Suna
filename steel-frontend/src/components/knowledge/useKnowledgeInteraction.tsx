import {useEffect, useRef, useState} from 'react';
import KnowledgeDialog from './KnowledgeDialog';
import {buttonClass, inputClass, primaryClass} from './KnowledgeSettingsForm';

type Question = {message: string; input: boolean; resolve: (value: string | null) => void};
export default function useKnowledgeInteraction() {
  const [question, setQuestion] = useState<Question | null>(null), [value, setValue] = useState('');
  const pending = useRef<Question | null>(null);
  useEffect(()=>()=>pending.current?.resolve(null),[]);
  const close = (value: string | null) => {pending.current?.resolve(value);pending.current=null;setQuestion(null);};
  const ask = (message: string, input: boolean) => new Promise<string | null>(resolve=>{
    pending.current?.resolve(null);const next={message,input,resolve};pending.current=next;setValue('');setQuestion(next);
  });
  return {confirm: async (message: string) => (await ask(message,false)) !== null,
    prompt: (message: string) => ask(message,true),
    dialog: question && <KnowledgeDialog title={question.input?'填写内容':'确认操作'} onClose={()=>close(null)}><form className="space-y-4" onSubmit={event=>{event.preventDefault();event.stopPropagation();close(question.input?value:'confirmed');}}><p className="text-sm whitespace-pre-wrap">{question.message}</p>{question.input && <textarea autoFocus required maxLength={4000} aria-label="填写内容" className={inputClass} value={value} onChange={event=>setValue(event.target.value)}/>}<div className="flex gap-2"><button type="button" className={buttonClass} onClick={()=>close(null)}>取消</button><button autoFocus={!question.input} className={primaryClass} disabled={question.input&&!value.trim()}>确认</button></div></form></KnowledgeDialog>};
}
