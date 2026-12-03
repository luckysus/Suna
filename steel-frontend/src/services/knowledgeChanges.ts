export type KnowledgeChange = {knowledge_base_id: string; resource: 'knowledge_base' | 'document' | 'tag' | 'folder' | 'wiki'; resource_id: string; action: 'updated' | 'deleted'};
export const knowledgeChangeEvent = 'steel:knowledge-change';
const delivered = new Set<string>();
export function emitKnowledgeChanges(id: string, changes: unknown) {
  if (!id || delivered.has(id) || !Array.isArray(changes)) return;
  const valid = changes.filter((change): change is KnowledgeChange => !!change && typeof change.knowledge_base_id === 'string' && typeof change.resource_id === 'string'
    && ['knowledge_base', 'document', 'tag', 'folder', 'wiki'].includes(change.resource) && ['updated', 'deleted'].includes(change.action));
  if (!valid.length) return;
  delivered.add(id);
  if (delivered.size > 500) delivered.delete(delivered.values().next().value!);
  for (const change of valid) window.dispatchEvent(new CustomEvent<KnowledgeChange>(knowledgeChangeEvent, {detail: change}));
}
