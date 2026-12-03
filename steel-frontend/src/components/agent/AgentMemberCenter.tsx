import { Children, cloneElement, isValidElement, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Bot, Check, ChevronRight, Copy, FlaskConical, Menu, Plus, RefreshCw, Search, Sparkles, X } from "lucide-react";
import type { AgentMembersState } from "../../hooks/useAgentMembers";
import { confirmMemberTrial, emptyMemberConfig, memberConfig, memberRequest, type AgentMember, type MemberConfig, type MemberOptions } from "../../services/agentMembers";
import { API_BASE } from "../../services/api";
import { consumeSsePayloads } from "../../utils/agentSse";
import { recoverAgentRun } from "../../utils/agentRunRecovery";
import { createClientRequestId } from "../../services/requestId";
import type { AgentPendingConfirmation, AgentResponse } from "../../agent/types";
import AgentConfirmDialog from "../../agent/AgentConfirmDialog";
import AgentAnswerRenderer from "./AgentAnswerRenderer";
import AppSelect from "../ui/AppSelect";
import MemberMemorySwitch from "./MemberMemorySwitch";

const buttonBase = "inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b07855]";
const button = `${buttonBase} border-[#dfd3c5] bg-[#fffdf8] text-[#665242] hover:bg-[#f1e8dc]`;
const primary = `${buttonBase} border-transparent bg-[#725b47] text-white hover:bg-[#594533]`;
const input = "w-full rounded-xl border border-[#dfd3c5] bg-[#fffdf8] px-3 py-2.5 text-sm text-[#3d3026] outline-none focus:border-[#aa7655] focus-visible:ring-2 focus-visible:ring-[#aa7655]/25";
const statusName = { draft: "草稿", enabled: "已启用", disabled: "已停用" };
const statusFilters = [{ value: "all", label: "全部状态" }, ...Object.entries(statusName).map(([value, label]) => ({ value, label }))];

function MemberDialog({ title, children, onClose, drawer = false }: { title: string; children: ReactNode; onClose: () => void; drawer?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current!; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog ref={ref} aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }} className={`${drawer ? "fixed inset-y-0 right-0 ml-auto mr-0 h-[100dvh] max-h-none w-full max-w-xl rounded-l-3xl" : "fixed left-1/2 top-1/2 max-h-[92dvh] w-[calc(100%_-_1.5rem)] max-w-4xl -translate-x-1/2 -translate-y-1/2 rounded-3xl"} m-0 overflow-y-auto overscroll-contain border border-[#e5d9cb] bg-[#fbf7ef] p-0 text-[#3d3026] shadow-2xl backdrop:bg-[#2e231b]/35`}>
    <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[#e5d9cb] bg-[#fbf7ef] px-5 py-4"><h2 className="text-lg font-semibold truncate">{title}</h2><button className={button} type="button" aria-label="关闭" onClick={onClose}><X size={17} aria-hidden="true"/></button></header>
    {children}
  </dialog>;
}

export default function AgentMemberCenter({ state, onOpenSidebar, modelContext }: { state: AgentMembersState; onOpenSidebar: () => void; modelContext: Record<string, unknown> }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [detail, setDetail] = useState<AgentMember | null>(null);
  const [editor, setEditor] = useState<{ member?: AgentMember; trialOnly?: boolean } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [options, setOptions] = useState<MemberOptions | null>(null);
  const [optionsRefresh, setOptionsRefresh] = useState(0);
  useEffect(() => { let disposed = false; void memberRequest<MemberOptions>("/options").then(result => { if (!disposed) { setOptions(result); setError(""); } }).catch(e => { if (!disposed) setError(e.message); }); return () => { disposed = true; }; }, [optionsRefresh]);
  const action = async (task: () => Promise<unknown>) => { setBusy(true); setError(""); try { await task(); await state.refresh(); } catch (e) { setError(e instanceof Error ? e.message : "操作失败"); } finally { setBusy(false); } };
  const copy = (member: AgentMember) => action(async () => { const result = await memberRequest<AgentMember>(`/${member.id}/copy`, "POST"); setDetail(null); setEditor({ member: result }); });
  const matches = (member: AgentMember) => `${member.name} ${member.description} ${member.use_when}`.toLowerCase().includes(search.toLowerCase()) && (filter === "all" || member.status === filter);
  return <main className="min-w-0 flex-1 overflow-y-auto bg-[#fbf7ef] text-[#3d3026]">
    <div className="mx-auto max-w-7xl px-5 py-7 md:px-10 md:py-10">
      <header className="flex flex-wrap items-start justify-between gap-5">
        <div className="flex items-start gap-3"><button className={`${button} md:hidden`} aria-label="打开侧栏" onClick={onOpenSidebar}><Menu size={19}/></button><div><div className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-[0.18em] text-[#a07151]"><Sparkles size={14}/> STEEL AGENT</div><h1 className="text-3xl font-semibold tracking-tight">智能体中心</h1><p className="mt-3 text-sm leading-6 text-[#8a7867]">认识你的专业成员，创建适合自己工作的智能体。</p></div></div>
        <button className={primary} disabled={!options} onClick={() => setEditor({})}><Plus size={17}/>创建智能体</button>
      </header>
      <div className="my-7 flex flex-wrap items-center justify-between gap-3">
        <label className="flex w-full max-w-sm items-center gap-2 rounded-xl border border-[#e0d5c7] bg-[#fffdf8] px-3 focus-within:border-[#aa7655] focus-within:ring-2 focus-within:ring-[#aa7655]/20 sm:w-80">
          <Search size={17} aria-hidden="true" className="shrink-0 text-[#9a8877]"/>
          <input name="member_search" type="search" autoComplete="off" aria-label="搜索智能体" value={search} onChange={e => setSearch(e.target.value)} placeholder="搜索名称、职责或调用场景…" className="min-w-0 flex-1 bg-transparent py-2.5 text-sm outline-none"/>
        </label>
        <div className="flex shrink-0 items-center gap-3">
          <AppSelect
            aria-label="筛选智能体状态"
            className="w-36"
            value={filter}
            onChange={setFilter}
            options={statusFilters}
          />
          <button type="button" aria-label="刷新依赖状态" className={button} disabled={state.loading} onClick={() => { setOptionsRefresh(value => value + 1); void state.refresh(true); }}>
            <RefreshCw size={16} aria-hidden="true" className={state.loading ? "animate-spin motion-reduce:animate-none" : ""}/>
            <span className="hidden sm:inline">刷新状态</span>
          </button>
        </div>
      </div>
      {(error || state.error) && <p role="alert" aria-live="polite" className="mb-5 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{error || state.error}</p>}
      {(["builtin", "personal"] as const).map(origin => {
        const members = state.members.filter(member => member.origin === origin && matches(member));
        return <section key={origin} className="mb-9"><div className="mb-4 flex items-center gap-3"><h2 className="text-lg font-semibold">{origin === "builtin" ? "系统内置成员" : "我的智能体"}</h2><span className="rounded-full bg-[#eee5d9] px-2 py-0.5 text-xs tabular-nums text-[#8d7762]">{members.length}</span>{origin === "personal" && <span className="text-xs text-[#9b8978]">仅自己可见</span>}</div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">{members.map(member => <article key={member.id} className="flex min-w-0 flex-col rounded-2xl border border-[#e5d9cc] bg-[#fffcf7] p-5 shadow-[0_3px_16px_rgba(70,49,29,0.025)]">
            <div className="flex items-start justify-between gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#efe4d5] text-[#96714e]"><Bot size={23} aria-hidden="true"/></div><span className={`rounded-full px-2.5 py-1 text-xs ${member.status === "enabled" ? "bg-[#eaf0e4] text-[#677952]" : "bg-[#f1eae1] text-[#97816c]"}`}>{statusName[member.status]}</span></div>
            <h3 className="mt-4 truncate text-lg font-semibold">{member.name || "未命名智能体"}</h3><p className="mt-2 min-h-10 break-words text-sm leading-6 text-[#8b7766]">{member.description || "尚未填写简介"}</p>
            <p className="mt-3 break-words text-xs leading-5 text-[#9a8775]">调用场景：{member.use_when || "仅手动使用，待补充调用场景"}</p>
            <div className="mt-4 flex flex-wrap gap-1.5">{member.tool_names.slice(0, 3).map(name => <span key={name} className="max-w-full truncate rounded-md bg-[#f3ede4] px-2 py-1 text-[11px] text-[#90785f]">{options?.tools.find(tool => tool.name === name)?.title || (name === "todo_write" ? "任务规划" : name)}</span>)}{member.tool_names.length > 3 && <span className="px-1 py-1 text-xs tabular-nums text-[#9a8775]">+{member.tool_names.length - 3}</span>}</div>
            <div className="mt-4 border-t border-[#eee5da] pt-3 text-xs"><span className={member.availability?.status === "ready" ? "text-[#748765]" : "text-amber-700"}>{member.availability?.status === "ready" ? "● 依赖正常" : member.availability?.status === "blocked" ? "● 配置或权限受限" : "● 部分依赖异常"}</span>{member.availability?.reasons[0] && <p className="mt-1 leading-5 text-[#95816c]">{member.availability.reasons[0]}</p>}</div>
            {origin === "personal" && <label className="mt-3 flex items-center gap-2 text-xs text-[#8b7766]"><input type="checkbox" className="accent-[#8a6648]" disabled={busy} checked={member.allow_auto_delegation} onChange={e => void action(() => memberRequest(`/${member.id}`, "PATCH", { ...memberConfig(member), revision: member.revision, allow_auto_delegation: e.target.checked }))}/>允许主智能体自动委派</label>}
            <div className="mt-auto flex flex-wrap items-center gap-3 pt-4 text-xs"><button className="font-medium text-[#8e6040] hover:underline" onClick={() => setDetail(member)}>查看详情 <ChevronRight className="inline" size={12}/></button><button className="text-[#87715e] hover:underline" onClick={() => setEditor({ member, trialOnly: true })}>试运行</button>{origin === "personal" && <><button className="text-[#87715e] hover:underline" onClick={() => setEditor({ member })}>编辑</button><button className="ml-auto text-[#87715e] hover:underline disabled:opacity-40" disabled={busy || (member.status !== "enabled" && member.successful_trial_revision !== member.revision)} onClick={() => void action(() => memberRequest(`/${member.id}/${member.status === "enabled" ? "disable" : "enable"}`, "POST", { revision: member.revision }))}>{member.status === "enabled" ? "停用" : "启用"}</button></>}</div>
          </article>)}</div>
          {!members.length && <div className="rounded-2xl border border-dashed border-[#ddcdbb] p-8 text-center text-sm leading-7 text-[#97816c]">{state.loading ? "正在加载成员…" : origin === "personal" && !search && filter === "all" ? <>还没有自己的智能体。<br/><button className="font-medium text-[#8c6142] underline" disabled={!options} onClick={() => setEditor({})}>从模板创建，或复制一位内置成员</button></> : "没有符合条件的成员"}</div>}
        </section>;
      })}
    </div>
    {detail && <MemberDialog title={detail.name} drawer onClose={() => setDetail(null)}><div className="space-y-6 p-5 text-sm"><p className="leading-7 text-[#897461]">{detail.description}</p><Detail label="调用场景">{detail.use_when || "尚未填写"}</Detail><Detail label="角色说明"><p className="whitespace-pre-wrap leading-7">{detail.role_prompt || "尚未填写"}</p></Detail><Detail label="工具与数据"><div className="flex flex-wrap gap-2">{detail.tool_names.map(name => <span key={name} className="rounded-lg bg-[#eee5d9] px-2 py-1">{options?.tools.find(tool => tool.name === name)?.title || name}</span>)}</div><p className="mt-3 text-xs">{detail.knowledge_base_ids.length ? detail.knowledge_base_ids.map(id => options?.knowledge_bases.find(kb => kb.id === id)?.name || `${id}（不可访问）`).join("、") : detail.origin === "builtin" ? "沿用当前会话的数据授权范围" : "未绑定知识库"}</p></Detail><Detail label="长期记忆"><MemberMemorySwitch memberId={detail.id}/></Detail><Detail label="模型">{detail.model_policy === "session" ? "跟随当前会话" : options?.models.find(model => model.id === detail.model_profile_id)?.name || "固定模型已不可访问"}</Detail><Detail label="依赖条件">{detail.dependencies?.join("；")}<p className="mt-2 text-amber-700">{detail.availability?.reasons.join("；")}</p></Detail><div className="flex flex-wrap gap-3"><button className={primary} onClick={() => { setEditor({ member: detail, trialOnly: true }); setDetail(null); }}><FlaskConical size={16}/>试运行</button><button className={button} disabled={busy} onClick={() => void copy(detail)}><Copy size={16}/>{detail.origin === "builtin" ? "复制为我的智能体" : "复制智能体"}</button></div></div></MemberDialog>}
    {editor && options && <MemberEditor key={editor.member?.id || "new"} initial={editor.member} trialOnly={editor.trialOnly} options={options} modelContext={modelContext} onClose={() => setEditor(null)} onChanged={() => void state.refresh()}/>} 
  </main>;
}

function Detail({ label, children }: { label: string; children: ReactNode }) { return <section><h3 className="mb-2 text-xs font-semibold text-[#a08469]">{label}</h3><div className="text-sm text-[#68513f]">{children}</div></section>; }

function MemberEditor({ initial, trialOnly, options, modelContext, onClose, onChanged }: { initial?: AgentMember; trialOnly?: boolean; options: MemberOptions; modelContext: Record<string, unknown>; onClose: () => void; onChanged: () => void }) {
  const [step, setStep] = useState(trialOnly ? 3 : initial ? 1 : 0);
  const [form, setForm] = useState<MemberConfig>(initial ? memberConfig(initial) : emptyMemberConfig());
  const [saved, setSaved] = useState<AgentMember | undefined>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [result, setResult] = useState<AgentResponse | null>(null);
  const [progress, setProgress] = useState("");
  const [notice, setNotice] = useState("");
  const controllerRef = useRef<AbortController | null>(null);
  const runRef = useRef("");
  const answerReveal = useRef({ text: "" });
  const dirty = !saved || JSON.stringify(form) !== JSON.stringify(memberConfig(saved));
  const set = <K extends keyof MemberConfig>(key: K, value: MemberConfig[K]) => { setForm(previous => ({ ...previous, [key]: value })); setResult(null); setNotice(""); };
  const cancelRun = () => {
    controllerRef.current?.abort();
    if (runRef.current) void fetch(`${API_BASE}/api/agent/runs/${encodeURIComponent(runRef.current)}/cancel`, { method: "POST", credentials: "include" });
  };
  useEffect(() => () => { controllerRef.current?.abort(); if (runRef.current) void fetch(`${API_BASE}/api/agent/runs/${encodeURIComponent(runRef.current)}/cancel`, { method: "POST", credentials: "include" }); }, []);
  const save = async () => {
    const member = dirty ? await memberRequest<AgentMember>(saved ? `/${saved.id}` : "", saved ? "PATCH" : "POST", { ...form, ...(saved ? { revision: saved.revision } : {}) }) : saved!;
    setSaved(member); onChanged(); return member;
  };
  const task = async (callback: () => Promise<void>) => { setBusy(true); setError(""); setNotice(""); try { await callback(); } catch (e) { if (e instanceof DOMException && e.name === "AbortError") setNotice("试运行已停止"); else setError(e instanceof Error ? e.message : "操作失败"); } finally { setBusy(false); } };
  const finish = async (response: AgentResponse) => {
    answerReveal.current = { text: "" };
    setResult(response); setAnswer(response.answer || response.follow_up_questions.join("\n")); runRef.current = "";
    if (saved || initial) setSaved(await memberRequest<AgentMember>(`/${(saved || initial)!.id}`));
    onChanged();
  };
  const runTrial = () => task(async () => {
    if (!question.trim()) throw new Error("请输入测试问题");
    const member = trialOnly ? saved! : await save();
    answerReveal.current = { text: "" };
    setAnswer(""); setResult(null); setProgress("正在启动试运行…"); runRef.current = "";
    const controller = new AbortController(); controllerRef.current = controller;
    const response = await fetch(`${API_BASE}/api/agent/members/${member.id}/trial`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: question.trim(), client_request_id: createClientRequestId(), context: modelContext }), signal: controller.signal });
    if (!response.ok || !response.body) { const payload = await response.json().catch(() => ({})); throw new Error(typeof payload.detail === "string" ? payload.detail : "启动试运行失败"); }
    let final: AgentResponse | null = null;
    try {
      await consumeSsePayloads(response.body.getReader(), payload => {
        if (payload.type === "started") runRef.current = payload.run_id || runRef.current;
        if (payload.type === "error") throw new Error(payload.message || payload.error || "试运行失败");
        if (payload.type === "agent_event" && payload.event) {
          runRef.current = payload.event.run_id || runRef.current;
          if (payload.event.phase !== "answer_delta") setProgress(payload.event.title || "正在执行…");
        }
        if (payload.type === "answer_delta") setAnswer(value => (payload.replace ? "" : value) + String(payload.delta || ""));
        if (payload.type === "final") final = payload.response as AgentResponse;
      });
      if (!final) throw new Error("连接中断，正在恢复运行结果");
    } catch (e) {
      if (controller.signal.aborted || !runRef.current) throw e;
      setProgress("正在恢复运行结果…");
      const recovered = await recoverAgentRun({ apiBase: API_BASE, runId: runRef.current, signal: controller.signal });
      if (!recovered.response) throw e;
      final = recovered.response;
    }
    setResult(final); setAnswer(final!.answer || final!.follow_up_questions.join("\n")); runRef.current = "";
    setSaved(await memberRequest<AgentMember>(`/${member.id}`)); onChanged();
  });
  const confirm = (item: AgentPendingConfirmation, approved: boolean) => void task(async () => {
    if (!result) return;
    const response = await confirmMemberTrial(result.session_id, item.action_id, approved);
    if ("answer" in response) await finish(response);
    else setResult({ ...result, pending_confirmations: result.pending_confirmations.filter(pending => pending.action_id !== item.action_id) });
  });
  const enabled = saved && saved.origin === "personal" && saved.successful_trial_revision === saved.revision && !dirty;
  return <MemberDialog title={trialOnly ? `试运行 · ${initial?.name}` : initial ? "编辑我的智能体" : "创建智能体"} onClose={() => { cancelRun(); onClose(); }}>
    <div className="p-5 sm:p-7">
      {step > 0 && !trialOnly && <ol className="mb-7 grid grid-cols-3 gap-2">{["定义职责", "能力与数据", "调试并启用"].map((title, index) => <li key={title} className={`rounded-xl px-2 py-3 text-center text-xs sm:text-sm ${step === index + 1 ? "bg-[#e9ddcd] font-semibold text-[#745435]" : "bg-[#f3ede4] text-[#aa9681]"}`}>{index + 1}. {title}</li>)}</ol>}
      {step === 0 && <div><h3 className="text-xl font-semibold">从哪里开始？</h3><p className="mt-2 text-sm text-[#99836f]">先选一个起点，再调整职责与能力。</p><div className="mt-5 grid gap-3 sm:grid-cols-2">{options.templates.map(template => <button key={template.name} className="rounded-2xl border border-[#e0d3c2] bg-[#fffcf7] p-4 text-left hover:bg-[#f4ebde]" onClick={() => { setForm({ ...template, name: template.name.replace(" · 副本", "") }); setStep(1); }}><Sparkles size={19} className="mb-3 text-[#a07850]"/><p className="font-medium">{template.name.replace(" · 副本", "")}</p><p className="mt-2 text-xs leading-6 text-[#9c846e]">{template.description}</p></button>)}</div><button className={`${button} mt-5 w-full`} onClick={() => { setForm(emptyMemberConfig()); setStep(1); }}><Plus size={17}/>空白创建</button><p className="mt-4 text-xs leading-6 text-[#a08a75]">也可以在成员详情中选择“复制”，以已有成员为起点。</p></div>}
      {step === 1 && <div className="space-y-5"><Field label="名称"><input className={input} maxLength={80} value={form.name} onChange={e => set("name", e.target.value)} placeholder="例如：耐磨钢文献助手…"/></Field><Field label="简介"><textarea className={input} rows={2} maxLength={500} value={form.description} onChange={e => set("description", e.target.value)} placeholder="用一句话说明它能帮你完成什么…"/></Field><Field label="角色说明"><textarea className={input} rows={6} maxLength={12000} value={form.role_prompt} onChange={e => set("role_prompt", e.target.value)} placeholder="说明职责、处理方式、证据要求和能力边界…"/></Field><Field label="主智能体何时应该调用它"><textarea className={input} rows={3} maxLength={2000} value={form.use_when} onChange={e => set("use_when", e.target.value)} placeholder="例如：需要检索耐磨钢组织与性能的文献证据时…"/></Field></div>}
      {step === 2 && <div className="space-y-6"><Field label="工具"><p className="mb-3 text-xs text-[#a08973]">仅展示当前账号可授权的业务工具；实际执行仍受工具策略约束。</p><div className="grid max-h-72 gap-2 overflow-y-auto overscroll-contain sm:grid-cols-2">{options.tools.map(tool => <label key={tool.name} className="flex items-start gap-3 rounded-xl border border-[#e3d7c9] bg-[#fffcf7] p-3 text-sm"><input type="checkbox" className="mt-1 accent-[#8a6648]" checked={form.tool_names.includes(tool.name)} onChange={e => set("tool_names", e.target.checked ? [...form.tool_names, tool.name] : form.tool_names.filter(name => name !== tool.name))}/><span><span className="font-medium">{tool.title}</span><span className="ml-2 text-[10px] text-[#ac8660]">{tool.permission === "auto" ? "按策略执行" : "执行需确认"}</span><span className="mt-1 block text-xs leading-5 text-[#9d8872]">{tool.description}</span></span></label>)}</div>{form.tool_names.filter(name => !options.tools.some(tool => tool.name === name)).map(name => <label key={name} className="mt-2 block text-xs text-amber-700"><input type="checkbox" checked onChange={() => set("tool_names", form.tool_names.filter(item => item !== name))}/> {name} 已不可用，请取消或重新配置</label>)}</Field><Field label="绑定知识库"><p className="mb-2 text-xs text-[#a08973]">读取知识库的工具必须绑定授权库（最多10个），空选不会授权全部知识库。</p><div className="flex flex-wrap gap-3">{options.knowledge_bases.map(kb => <label key={kb.id} className="flex items-center gap-2 rounded-xl border border-[#dfd3c5] p-3 text-sm"><input type="checkbox" className="accent-[#8a6648]" checked={form.knowledge_base_ids.includes(kb.id)} onChange={e => set("knowledge_base_ids", e.target.checked ? [...form.knowledge_base_ids, kb.id] : form.knowledge_base_ids.filter(id => id !== kb.id))}/>{kb.name}</label>)}</div>{!options.knowledge_bases.length && <p className="text-xs text-[#9a846f]">当前没有可绑定的知识库。</p>}{form.knowledge_base_ids.filter(id => !options.knowledge_bases.some(kb => kb.id === id)).map(id => <label key={id} className="mt-2 block text-xs text-amber-700"><input type="checkbox" checked onChange={() => set("knowledge_base_ids", form.knowledge_base_ids.filter(value => value !== id))}/> {id} 已不可访问，请取消后重新配置</label>)}</Field><Field label="模型策略"><AppSelect aria-label="模型策略" className="w-full" triggerClassName="rounded-xl border-[#dfd3c5] bg-[#fffdf8] px-3 py-2.5 text-sm text-[#3d3026]" value={form.model_policy} onChange={value => set("model_policy", value as "session" | "fixed")} options={[{ value: "session", label: "跟随当前会话模型" }, { value: "fixed", label: "固定使用已有对话模型" }]}/>{form.model_policy === "fixed" && <AppSelect aria-label="固定对话模型" className="mt-3 w-full" triggerClassName="rounded-xl border-[#dfd3c5] bg-[#fffdf8] px-3 py-2.5 text-sm text-[#3d3026]" value={form.model_profile_id} onChange={value => set("model_profile_id", value)} options={[{ value: "", label: "请选择对话模型" }, ...(form.model_profile_id && !options.models.some(model => model.id === form.model_profile_id) ? [{ value: form.model_profile_id, label: "原模型已不可访问，请重新选择" }] : []), ...options.models.map(model => ({ value: model.id, label: `${model.name} · ${model.model_name}${model.api_key_configured ? "" : "（未配置凭证）"}`, disabled: !model.api_key_configured }))]}/>}</Field><label className="flex items-start gap-3 rounded-xl bg-[#f0e9de] p-4 text-sm"><input type="checkbox" className="mt-1 accent-[#8a6648]" checked={form.allow_auto_delegation} onChange={e => set("allow_auto_delegation", e.target.checked)}/><span>允许主智能体自动委派<span className="mt-1 block text-xs leading-5 text-[#99816b]">关闭时，启用后的成员仍可在输入框中手动选择。</span></span></label></div>}
      {step === 3 && <div className="space-y-4"><div className="rounded-xl bg-[#eee8da] p-4 text-xs leading-6 text-[#8a745c]">试运行会调用真实工具，需要确认的操作会提示。当前配置成功完成一次试运行后，才能启用。{!trialOnly && " 修改职责或能力后，需要重新试运行。"}</div><Field label="测试问题"><textarea className={input} rows={3} disabled={busy} value={question} onChange={e => setQuestion(e.target.value)} placeholder="输入能验证此成员职责的真实问题…"/></Field><div className="flex flex-wrap items-center gap-3"><button type="button" className={primary} disabled={busy} onClick={() => void runTrial()}><FlaskConical size={16} aria-hidden="true"/>开始试运行</button>{busy && <button type="button" className={button} onClick={cancelRun}>停止</button>}<span role="status" aria-live="polite" className="text-xs text-[#9b8167]">{busy ? progress : saved && saved.successful_trial_revision === saved.revision ? "当前配置已通过试运行" : "尚未通过试运行"}</span></div>{answer && <div className="rounded-2xl border border-[#e2d5c5] bg-[#fffdf8] p-4"><AgentAnswerRenderer message={{ role: "assistant", content: answer, answerReveal: answerReveal.current, ...(result ? { response: result } : {}) }} streaming={busy}/></div>}{result?.tool_calls?.length ? <details open className="rounded-xl border border-[#e2d5c5] p-3 text-xs"><summary className="cursor-pointer font-medium tabular-nums">工具调用检查 · {result.tool_calls.length} 次</summary><ul className="mt-3 space-y-2">{result.tool_calls.map((call, index) => <li key={index} className="break-words">{call.title || call.tool_name} · {call.status}{call.error ? ` · ${call.error}` : ""}{call.result_summary && <p className="mt-1 text-[#8d7963]">{call.result_summary}</p>}</li>)}</ul></details> : null}{result?.pending_confirmations?.length ? <AgentConfirmDialog confirmations={result.pending_confirmations} onConfirm={confirm}/> : null}{result?.evidence?.length ? <p className="text-xs tabular-nums text-[#8d7963]">来源引用：已收集 {result.evidence.length} 项证据，可在回答中核对来源。</p> : null}</div>}
      {error && <p role="alert" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{error}</p>}
      {notice && <p role="status" className="mt-4 text-sm text-[#748765]">{notice}</p>}
      {step > 0 && <footer className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-[#e3d7c7] pt-5"><div className="flex gap-2">{step > 1 && !trialOnly && <button className={button} disabled={busy} onClick={() => setStep(step - 1)}><ArrowLeft size={15}/>上一步</button>}{!trialOnly && <button className={button} disabled={busy} onClick={() => void task(async () => { await save(); setNotice("草稿已保存，仅自己可见"); })}>保存草稿</button>}</div>{step < 3 ? <button className={primary} disabled={busy} onClick={() => setStep(step + 1)}>下一步<ArrowRight size={15}/></button> : saved?.origin !== "builtin" && <button className={primary} disabled={busy || !enabled} onClick={() => void task(async () => { setSaved(await memberRequest<AgentMember>(`/${saved!.id}/enable`, "POST", { revision: saved!.revision })); onChanged(); onClose(); })}><Check size={16}/>启用智能体</button>}</footer>}
    </div>
  </MemberDialog>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <fieldset className="min-w-0"><legend className="mb-2 text-sm font-medium text-[#765d46]">{label}</legend>{Children.map(children, child =>
    isValidElement<{ "aria-label"?: string }>(child) && typeof child.type === "string" && ["input", "textarea", "select"].includes(child.type)
      ? cloneElement(child, { "aria-label": child.props["aria-label"] || label }) : child
  )}</fieldset>;
}
