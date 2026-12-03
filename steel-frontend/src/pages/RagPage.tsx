import RagWorkspace from "../components/rag/RagWorkspace";

type RagPageProps = Record<string, any>;

export default function RagPage(props: RagPageProps) {
  return <RagWorkspace {...(props as any)} />;
}
