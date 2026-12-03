import {useEffect, useRef} from 'react';
import {knowledgeChangeEvent, type KnowledgeChange} from '../../services/knowledgeChanges';

export default function useKnowledgeChanges(kbId: string | undefined, onChange: (change: KnowledgeChange) => void | Promise<void>) {
  const callback = useRef(onChange);
  callback.current = onChange;
  useEffect(() => {
    const changed = (event: Event) => {
      const change = (event as CustomEvent<KnowledgeChange>).detail;
      if (!kbId || kbId === change.knowledge_base_id) void callback.current(change);
    };
    window.addEventListener(knowledgeChangeEvent, changed);
    return () => window.removeEventListener(knowledgeChangeEvent, changed);
  }, [kbId]);
}
