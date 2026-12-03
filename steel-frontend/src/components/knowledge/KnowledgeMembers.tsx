import { useCallback, useEffect, useState } from "react";
import { kbPath, knowledgeRequest, type KnowledgeBase } from "../../services/knowledgeWorkspace";
import KnowledgeDialog from "./KnowledgeDialog";
import AppSelect from "../ui/AppSelect";
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";
import { isSteelDesktop } from "../../desktop/api";
import KnowledgeShareSecret, { type ShareSecret } from "./KnowledgeShareSecret";

type Role = "viewer" | "editor" | "manager";
type Member = {user_id: number; username: string; role: Role};
const roles: Record<Role, string> = {viewer: "查看者", editor: "编辑者", manager: "管理员"};
export default function KnowledgeMembers({kb}: {kb: KnowledgeBase}) {
  const [members, setMembers] = useState<Member[]>([]);
  const [username, setUsername] = useState(""), [role, setRole] = useState<Role>("viewer");
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [secret, setSecret] = useState<ShareSecret | null>(null);
  const path = kbPath(kb.id);
  const load = useCallback(async () => {
    const result = await knowledgeRequest<{members: Member[]}>(path + "/members");
    setMembers(result.members);
  }, [path]);
  useEffect(() => {if (kb.can_manage) void load().catch(e => setError(e.message));}, [load, kb.can_manage]);
  const run = async (operation: () => Promise<void>) => {
    setBusy(true); setError("");
    try {await operation();} catch (e) {setError(e instanceof Error ? e.message : String(e));}
    finally {setBusy(false);}
  };
  const change = async (name: string, nextRole: Role, remove = false) => {
    const result = await knowledgeRequest<{ token?: string }>(path + "/members", "POST", {username: name, role: nextRole, remove});
    if (result?.token) setSecret({ token: result.token, username: name });
    await load(); setRemoving(null); setUsername("");
  };
  if (!kb.can_manage) return <p>只有知识库所有者和管理员可以管理成员。</p>;
  return <section className="space-y-6">
    <header><h2 className="font-semibold">成员管理</h2><p className="mt-2 text-sm text-slate-500">查看者可读取共享内容；编辑者可维护内容；管理员可管理成员及知识库设置。所有者身份不可修改。</p></header>
    <form className="flex flex-wrap gap-2" onSubmit={e => {e.preventDefault(); void run(() => change(username.trim(), role));}}>
      <input required maxLength={100} aria-label="成员用户名" className={inputClass + " !w-48"} placeholder="用户名" value={username} disabled={busy} onChange={e => setUsername(e.target.value)}/>
      <AppSelect aria-label="成员角色" className="!w-32" triggerClassName={inputClass + " !w-32"} value={role} disabled={busy} onChange={v => setRole(v as Role)} options={Object.entries(roles).map(([key, label]) => ({ value: key, label }))} />
      <button className={primaryClass} disabled={busy || !username.trim()}>添加 / 更新</button>
    </form>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    <div className="divide-y rounded-lg border">{members.map(member => <div key={member.user_id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
      <span>{member.username} · {roles[member.role]}</span><div className="flex gap-2">
        <button className={buttonClass} disabled={busy} onClick={() => {setUsername(member.username); setRole(member.role);}}>修改角色</button>
        {isSteelDesktop() && <button className={buttonClass} disabled={busy} onClick={() => void run(async () => {
          if (!window.confirm(`为 ${member.username} 重新签发共享密钥？该用户的原密钥将失效。`)) return;
          setSecret(await knowledgeRequest<ShareSecret>("/share-users/rotate", "POST", { username: member.username }));
        })}>轮换访问密钥</button>}
        <button className={buttonClass} disabled={busy} onClick={() => setRemoving(member)}>移除</button>
      </div>
    </div>)}{!members.length && <p className="p-4 text-sm text-slate-500">暂无额外成员</p>}</div>
    {removing && <KnowledgeDialog title="移除成员" onClose={() => {if (!busy) setRemoving(null);}}><p className="text-sm">确定移除 {removing.username}？该成员将失去此知识库授予的访问权限，公开内容的访问不受影响。</p><button className={primaryClass + " mt-4"} disabled={busy} onClick={() => void run(() => change(removing.username, removing.role, true))}>确认移除</button>{error && <p role="alert" className="mt-3 text-red-600">{error}</p>}</KnowledgeDialog>}
    {secret && <KnowledgeShareSecret value={secret} onClose={() => setSecret(null)} />}
  </section>;
}
