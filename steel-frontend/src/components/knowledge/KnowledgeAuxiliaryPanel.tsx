import type { KnowledgeBase } from "../../services/knowledgeWorkspace";
import KnowledgeChunkDebug from "./KnowledgeChunkDebug";
import KnowledgeMembers from "./KnowledgeMembers";
import KnowledgeProcessing from "./KnowledgeProcessing";
import KnowledgeSearchPanel from "./KnowledgeSearchPanel";
import KnowledgeSharing from "./KnowledgeSharing";
import KnowledgeTags from "./KnowledgeTags";
import KnowledgeTransfers from "./KnowledgeTransfers";
import KnowledgeClearContents from "./KnowledgeClearContents";
import KnowledgeDataSources from "./KnowledgeDataSources";
import KnowledgeActivity from "./KnowledgeActivity";
import KnowledgeMcpPublications from "./KnowledgeMcpPublications";
import { auxiliaryTabs } from "./knowledgeNavigation";

export default function KnowledgeAuxiliaryPanel({kb, tab, onUpdated, onOpenKnowledgeBase}: {kb: KnowledgeBase; tab: string; onUpdated: () => Promise<void>; onOpenKnowledgeBase: (id: string) => void}) {
  if (!auxiliaryTabs(kb).includes(tab)) return null;
  switch (tab) {
    case "search": return <KnowledgeSearchPanel kb={kb}/>;
    case "sharing": return <KnowledgeSharing kb={kb} onUpdated={onUpdated} onOpenKnowledgeBase={onOpenKnowledgeBase}/>;
    case "mcp": return <KnowledgeMcpPublications key={kb.id} kb={kb}/>;
    case "members": return <KnowledgeMembers kb={kb}/>;
    case "activity": return <KnowledgeActivity kb={kb}/>;
    case "tags": return <KnowledgeTags kb={kb}/>;
    case "transfers": return <div className="space-y-6"><KnowledgeTransfers kb={kb} panel onUpdated={onUpdated}/><KnowledgeClearContents kb={kb} onUpdated={onUpdated}/></div>;
    case "chunking": return <KnowledgeChunkDebug kb={kb} onUpdated={onUpdated}/>;
    case "processing": return <KnowledgeProcessing kb={kb}/>;
    case "dataSources": return <KnowledgeDataSources kb={kb} onUpdated={onUpdated}/>;
    default: return null;
  }
}
