import { AppSettingsProvider } from "./context/AppSettingsContext";
import { AuthProvider } from "./context/AuthContext";
import RagAppPage from "./pages/RagAppPage";
import KnowledgeUploadTaskCenter from "./components/knowledge/KnowledgeUploadTaskCenter";
import { AgentCanvasProvider } from "./components/agent/canvas/CanvasModule";

export default function App() {
  return (
    <AuthProvider>
      <AppSettingsProvider>
        <AgentCanvasProvider>
          <RagAppPage />
          <KnowledgeUploadTaskCenter />
        </AgentCanvasProvider>
      </AppSettingsProvider>
    </AuthProvider>
  );
}
