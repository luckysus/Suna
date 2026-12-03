import { useState, type FormEvent } from "react";
import KnowledgeContent from "../components/knowledge/KnowledgeContent";
import KnowledgeDialog from "../components/knowledge/KnowledgeDialog";
import { buttonClass, inputClass, primaryClass } from "../components/knowledge/KnowledgeSettingsForm";

type Library = { id: string; name: string; description: string; role: "viewer" | "editor" | "manager"; kind: "document" | "wiki" | "faq" };
type Wiki = { id: string; slug: string; title: string; content?: string; summary: string; folder: string; page_type: string; revision: number; aliases: string[]; sources: { document_id: string }[] };
type Faq = { id: string; question: string; answers: string[] };
type Catalog = Library & { documents: { id: string; name: string; status: string }[]; wiki: Wiki[]; faq: Faq[] };
type Editor = { kind: "wiki"; page?: Wiki } | { kind: "faq"; entry?: Faq };
const root = "/api/shared-knowledge/libraries";

async function fetchShared(path: string, token: string, method = "GET", data?: unknown) {
  const headers = new Headers({ Authorization: `Bearer ${token}` });
  if (data !== undefined) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { method, headers, cache: "no-store", body: data === undefined ? undefined : JSON.stringify(data) });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.detail || "无法访问共享知识库。");
  }
  return response;
}

async function json<T>(path: string, key: string, method?: string, data?: unknown) {
  return (await fetchShared(path, key, method, data)).json() as Promise<T>;
}

export default function KnowledgeShareReader() {
  const [input, setInput] = useState("");
  const [key, setKey] = useState("");
  const [libraries, setLibraries] = useState<Library[]>([]);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [preview, setPreview] = useState<{ title: string; markdown?: string; excerpt?: string } | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const path = catalog ? `${root}/${catalog.id}` : "";

  const act = async (action: () => Promise<void>) => {
    setBusy(true); setError("");
    try { await action(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  };

  const signIn = (event: FormEvent) => {
    event.preventDefault();
    void act(async () => {
      const token = input.trim();
      setLibraries((await json<{ libraries: Library[] }>(root, token)).libraries); setKey(token); setInput("");
    });
  };
  const edit = (target: Editor, name: string, text: string) => { setTitle(name); setContent(text); setEditor(target); setError(""); };
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!editor) return;
    void act(async () => {
      if (editor.kind === "wiki") {
        const page = editor.page;
        await json(`${path}/wiki${page ? `/${page.id}` : ""}`, key, page ? "PUT" : "POST", {
          title, content, slug: page?.slug ?? title.trim().replace(/[\/\\]/g, "-"), status: "published",
          summary: page?.summary ?? "", folder: page?.folder ?? "", page_type: page?.page_type ?? "concept",
          aliases: page?.aliases ?? [], document_ids: page?.sources.map(source => source.document_id) ?? [], expected_revision: page?.revision ?? 0,
        });
      } else {
        const id = editor.entry?.id;
        await json(`${path}/faq${id ? `/${id}` : ""}`, key, id ? "PUT" : "POST", { question: title, answers: content.split(/\n\s*\n/).filter(Boolean) });
      }
      setCatalog(await json<Catalog>(path, key)); setEditor(null); setPreview(null);
    });
  };
  return <main className="mx-auto max-w-5xl space-y-6 px-6 py-8 text-[var(--app-text)]">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
      <h1 className="text-2xl font-semibold">共享知识库</h1>
      {key && <button className={buttonClass} onClick={() => {setKey(""); setLibraries([]); setCatalog(null); setPreview(null); setError("");}}>退出共享访问</button>}
    </header>
    {!key && <form className="max-w-md space-y-4" onSubmit={signIn}>
      <label className="block text-sm">共享访问密钥<input autoComplete="off" type="password" required className={`${inputClass} mt-1 w-full`} value={input} onChange={event => setInput(event.target.value)} /></label>
      <button disabled={busy} className={primaryClass}>访问知识库</button>
    </form>}
    {error && !editor && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {key && !catalog && <ul className="divide-y rounded-lg border">{libraries.map(item => <li key={item.id}>
      <button className="block w-full space-y-1 p-4 text-left hover:bg-[var(--app-surface-hover)]" disabled={busy} onClick={() => void act(async () => {
        setCatalog(await json<Catalog>(`${root}/${item.id}`, key));
      })}><strong>{item.name}</strong><p className="text-sm">{item.description}</p></button>
    </li>)}{!libraries.length && <li className="p-4 text-sm">当前共享身份没有可访问的知识库。</li>}</ul>}
    {catalog && <>
      <div className="flex flex-wrap items-center gap-3">
        <button className={buttonClass} onClick={() => setCatalog(null)}>返回共享目录</button><h2 className="text-xl font-semibold">{catalog.name}</h2>
        <span className="text-sm text-slate-500">{{ viewer: "查看者", editor: "编辑者", manager: "管理员" }[catalog.role]}</span>
      </div>
      {catalog.kind === "faq" ? <section className="space-y-3" aria-label="共享问答">
        {catalog.role !== "viewer" && <button className={buttonClass} onClick={() => edit({ kind: "faq" }, "", "")}>新增问答</button>}
        {catalog.faq.map(entry => <article className="space-y-2 rounded-lg border p-4" key={entry.id}>
          <h3 className="font-medium">{entry.question}</h3><p className="whitespace-pre-wrap text-sm">{entry.answers.join("\n\n")}</p>
          {catalog.role !== "viewer" && <button className={buttonClass} onClick={() => edit({ kind: "faq", entry }, entry.question, entry.answers.join("\n\n"))}>编辑问答</button>}
        </article>)}
      </section> : <>
        <section className="space-y-3" aria-label="共享 Wiki">
          <h3 className="font-medium">Wiki</h3>
          {catalog.role !== "viewer" && <button className={buttonClass} onClick={() => edit({kind:"wiki"}, "", "")}>新建 Wiki 页面</button>}
          {catalog.wiki.map(entry => <div key={entry.id} className="flex gap-2">
            <button className={buttonClass} disabled={busy} onClick={() => void act(async () => {
              const page = await json<Wiki>(`${path}/wiki/${entry.id}`, key); setPreview({ title: page.title, markdown: page.content || "" });
            })}>{entry.title}</button>
            {catalog.role !== "viewer" && <button className={buttonClass} disabled={busy} onClick={() => void act(async () => {
              const page = await json<Wiki>(`${path}/wiki/${entry.id}`, key); edit({ kind: "wiki", page }, page.title, page.content || "");
            })}>编辑</button>}
          </div>)}
        </section>
        <section className="space-y-3" aria-label="共享文档">
          <h3 className="font-medium">文档</h3>
          {catalog.documents.map(doc => <div key={doc.id} className="flex items-center gap-2">
            <button className={buttonClass} disabled={busy} onClick={() => void act(async () => {
              const result = await json<{ excerpts: { text: string }[] }>(`${path}/documents/${doc.id}`, key);
              setPreview({ title: doc.name, excerpt: result.excerpts.map(source => source.text).join("\n\n") });
            })}>{doc.name}</button>
            <button className={buttonClass} disabled={busy} onClick={() => void act(async () => {
              const file = await (await fetchShared(`${path}/documents/${doc.id}/file`, key)).blob();
              const url = URL.createObjectURL(file); const anchor = document.createElement("a");
              anchor.href = url; anchor.download = doc.name; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 3000);
            })}>下载原文</button>
          </div>)}
        </section>
      </>}
    </>}
    {preview && <KnowledgeDialog title={preview.title} wide onClose={() => setPreview(null)}>{preview.markdown !== undefined ? <KnowledgeContent content={preview.markdown} components={{ img: ({alt}) => <span>{alt}</span> }} /> : <pre className="whitespace-pre-wrap break-words">{preview.excerpt}</pre>}</KnowledgeDialog>}
    {editor && <KnowledgeDialog title={editor.kind === "wiki" ? "编辑 Wiki 页面" : "编辑问答"} wide onClose={() => { if (!busy) setEditor(null); }}>
      <form className="space-y-4" onSubmit={save}>
        <label className="block text-sm">{editor.kind === "wiki" ? "页面标题" : "标准问题"}<input value={title} required className={`${inputClass} mt-1 w-full`} onChange={event => setTitle(event.target.value)} /></label>
        <label className="block text-sm">{editor.kind === "wiki" ? "Markdown 正文" : "答案（空行分隔）"}<textarea value={content} rows={10} required className={`${inputClass} mt-1 w-full`} onChange={event => setContent(event.target.value)} /></label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button className={primaryClass} disabled={busy}>保存</button>
      </form>
    </KnowledgeDialog>}
  </main>;
}
