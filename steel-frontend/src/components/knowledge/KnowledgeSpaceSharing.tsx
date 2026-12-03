import { useEffect, useState } from "react";
import type { KnowledgeBase } from "../../services/knowledgeWorkspace";
import {
  createKnowledgeSpace, listKnowledgeSpaces, listSpaceKnowledge, listSpaceMembers, listSpaceShares,
  removeSpaceMember, revokeSpaceShare, setSpaceMember, setSpaceShare,
  type KnowledgeSpace, type SpaceShare, type SpaceMember, type SpaceKnowledgeBase, type SpacePermission,
} from "../../services/knowledgeSpaces";
import AppSelect from "../ui/AppSelect";
import { buttonClass, primaryClass } from "./KnowledgeSettingsForm";
import KnowledgeDialog from "./KnowledgeDialog";
import KnowledgeShareSecret, { type ShareSecret } from "./KnowledgeShareSecret";

// Standalone: the parent decides where the sharing panel is mounted.
export default function KnowledgeSpaceSharing({ kb, onUpdated, onOpenKnowledgeBase }: {
  kb: KnowledgeBase;
  onUpdated: () => Promise<void>;
  onOpenKnowledgeBase?: (id: string) => void;
}) {
  const [spaces, setSpaces] = useState<KnowledgeSpace[]>([]);
  const [shares, setShares] = useState<SpaceShare[]>([]);
  const [selected, setSelected] = useState("");
  const [members, setMembers] = useState<SpaceMember[]>([]);
  const [catalog, setCatalog] = useState<SpaceKnowledgeBase[]>([]);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<SpaceMember["role"]>("viewer");
  const [permission, setPermission] = useState<SpacePermission>("viewer");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [secret, setSecret] = useState<ShareSecret | null>(null);
  const [confirmation, setConfirmation] = useState<{ title: string; description: string; action: () => Promise<unknown> } | null>(null);
  const space = spaces.find(item => item.id === selected);
  const canShare = kb.is_mine; // Server also authorizes global admins; do not infer that from can_manage.

  useEffect(() => {
    let live = true;
    setShares([]); setSpaces([]); setError("");
    Promise.all([listKnowledgeSpaces(), canShare ? listSpaceShares(kb.id) : Promise.resolve({ shares: [] })])
      .then(([available, granted]) => { if (live) { setSpaces(available.spaces); setShares(granted.shares); } })
      .catch(e => { if (live) setError(String(e.message || e)); });
    return () => { live = false; };
  }, [kb.id, canShare, revision]);

  useEffect(() => {
    let live = true;
    setMembers([]); setCatalog([]);
    if (space) Promise.all([listSpaceKnowledge(space.id), space.role === "admin" ? listSpaceMembers(space.id) : Promise.resolve({ members: [] })])
      .then(([directory, membership]) => { if (live) { setCatalog(directory.knowledge_bases); setMembers(membership.members); } })
      .catch(e => { if (live) setError(String(e.message || e)); });
    return () => { live = false; };
  }, [space, revision]);

  async function change(action: () => Promise<unknown>) {
    setBusy(true); setError("");
    try { await action(); setRevision(value => value + 1); await onUpdated(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  return <section className="space-y-4 rounded-lg border p-5" aria-label="知识库空间共享">
    <h2 className="font-semibold">空间共享</h2>
    <p className="text-sm text-slate-600">共享整个知识库到空间。viewer 可读取，editor 可编辑内容；实际权限受空间成员角色限制。单独私有的文档不随空间共享。</p>
    <p className="text-sm text-slate-500">撤销后空间授权立即失效；公开访问或独立成员授权仍有效。</p>
    {error && !confirmation && <p role="alert" className="text-red-600">{error}</p>}
    <fieldset disabled={busy} className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <input aria-label="新空间名称" className="rounded border p-2" maxLength={100} value={name} onChange={e => setName(e.target.value)} />
        <button className={buttonClass} disabled={!name.trim()} onClick={() => void change(async () => {
          const result = await createKnowledgeSpace(name.trim()); setSelected(result.space.id); setName("");
        })}>创建空间</button>
      </div>
      <label className="block">空间 <AppSelect aria-label="共享目标空间" className="w-full" triggerClassName="rounded border p-2" value={selected} onChange={setSelected} options={[{ value: "", label: "选择已加入的空间" }, ...spaces.map(item => ({ value: item.id, label: `${item.name}（${item.role}）` }))]} /></label>
      {canShare && space && space.role !== "viewer" && <div className="flex gap-2">
        <AppSelect aria-label="知识库共享权限" className="min-w-40" triggerClassName="rounded border p-2" value={permission} onChange={v => setPermission(v as SpacePermission)} options={[{ value: "viewer", label: "viewer · 只读" }, { value: "editor", label: "editor · 可编辑" }]} />
        <button className={primaryClass} onClick={() => void change(() => setSpaceShare(kb.id, space.id, permission))}>共享到空间 / 更新权限</button>
      </div>}
      {canShare && <ul className="space-y-2">{shares.map(share => <li key={share.space_id} className="flex flex-wrap items-center gap-3">
        <span>{share.space_name} · {share.permission}</span>
        <button className={buttonClass} onClick={() => { setError(""); setConfirmation({ title: "确认撤销共享", description: `确定撤销“${kb.name}”向“${share.space_name}”的共享？空间成员将失去此共享授予的权限，其他独立授权仍有效。`, action: () => revokeSpaceShare(kb.id, share.space_id) }); }}>撤销共享</button>
      </li>)}</ul>}
      {space && <div className="space-y-2"><h3 className="font-medium">空间知识库目录</h3>
        {catalog.length === 0 && <p className="text-sm">暂无共享知识库</p>}
        {catalog.map(item => <div key={item.id} className="flex flex-wrap items-center gap-2">
          <span>{item.name} · {item.permission}</span>
          {onOpenKnowledgeBase && <button className={buttonClass} onClick={() => onOpenKnowledgeBase(item.id)}>打开</button>}
          {space.role === "admin" && <>
            <AppSelect aria-label={`${item.name}共享权限`} className="min-w-28" triggerClassName="rounded border p-2" value={item.permission}
              onChange={v => void change(() => setSpaceShare(item.id, space.id, v as SpacePermission))} options={[{ value: "viewer", label: "viewer" }, { value: "editor", label: "editor" }]} />
            <button className={buttonClass} onClick={() => { setError(""); setConfirmation({ title: "确认移出空间", description: `确定将“${item.name}”移出“${space.name}”？这将撤销空间共享，不会删除知识库。`, action: () => revokeSpaceShare(item.id, space.id) }); }}>移出空间</button>
          </>}
        </div>)}
      </div>}
      {space?.role === "admin" && <div className="space-y-2"><h3 className="font-medium">空间成员</h3>
        <div className="flex flex-wrap gap-2">
          <input aria-label="成员用户名" className="rounded border p-2" maxLength={100} value={username} onChange={e => setUsername(e.target.value)} />
          <AppSelect aria-label="空间成员角色" className="min-w-28" triggerClassName="rounded border p-2" value={role} onChange={v => setRole(v as SpaceMember["role"])} options={[{ value: "viewer", label: "viewer" }, { value: "editor", label: "editor" }, { value: "admin", label: "admin" }]} />
          <button className={buttonClass} disabled={!username.trim()} onClick={() => void change(async () => {
            const name = username.trim(); const result = await setSpaceMember(space.id, name, role);
            if (result?.token) setSecret({ token: result.token, username: result.username || name });
          })}>添加 / 更新成员</button>
        </div>
        {members.map(member => <div key={member.user_id} className="flex items-center gap-2">
          <span>{member.username} · {member.role}</span>
          {member.user_id !== space.owner_user_id && <button className={buttonClass} onClick={() => { setError(""); setConfirmation({ title: "确认移除成员", description: `确定将“${member.username}”从“${space.name}”移除？该成员将失去通过此空间获得的访问权限。`, action: () => removeSpaceMember(space.id, member.user_id) }); }}>移除成员</button>}
        </div>)}
      </div>}
    </fieldset>
    {secret && <KnowledgeShareSecret value={secret} onClose={() => setSecret(null)} />}
    {confirmation && <KnowledgeDialog title={confirmation.title} onClose={() => { if (!busy) setConfirmation(null); }}>
      <p>{confirmation.description}</p>
      {error && <p role="alert" className="mt-3 text-red-600">{error}</p>}
      <div className="mt-5 flex gap-2">
        <button className={buttonClass} disabled={busy} onClick={() => setConfirmation(null)}>取消</button>
        <button className={primaryClass} disabled={busy} onClick={() => void change(async () => {
          await confirmation.action(); setConfirmation(null);
        })}>{busy ? "处理中…" : "确认"}</button>
      </div>
    </KnowledgeDialog>}
  </section>;
}
