import { useEffect, useRef, useState } from "react";
import { KeyRound, Loader2, Save, UserX } from "lucide-react";
import type { UserProfileInfo } from "../../types/rag";
import { formatBeijingTime } from "../../utils/date";
import { changeUserPassword, deleteUserAccount, deleteUserAvatar, uploadUserAvatar, userAvatarUrl } from "../../services/user";

const field = "h-10 w-full rounded-lg border border-[var(--app-border)] bg-transparent px-3 text-sm text-[var(--app-text)] outline-none focus:border-[var(--app-accent)] focus-visible:ring-2 focus-visible:ring-[var(--app-border)]";

export default function UserInfoPanel({
  profileInfo,
  profileUsername,
  onAvatarVersionChange,
}: {
  profileInfo: UserProfileInfo | null;
  profileUsername: string;
  onAvatarVersionChange?: (version: number | null) => void;
}) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [avatarError, setAvatarError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const createdAt = profileInfo?.created_at ? formatBeijingTime(profileInfo.created_at) : "-";
  const avatarSrc = userAvatarUrl(profileInfo?.avatar_version);
  const initial = (profileUsername || "用").slice(0, 1).toUpperCase();

  const submit = async () => {
    setError(""); setMessage("");
    if (!currentPassword || !newPassword || !confirmPassword) return setError("请完整填写密码字段");
    if (newPassword.length < 6) return setError("新密码至少需要 6 位");
    if (newPassword !== confirmPassword) return setError("两次输入的新密码不一致");
    setSaving(true);
    try {
      const response = await changeUserPassword({ current_password: currentPassword, new_password: newPassword });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).detail || "修改密码失败");
      setMessage("密码已修改，请重新登录");
      setCurrentPassword(""); setNewPassword(""); setConfirmPassword("");
      window.setTimeout(() => window.location.reload(), 900);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally { setSaving(false); }
  };

  useEffect(() => {
    if (!deleteConfirmOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !deleting) setDeleteConfirmOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deleteConfirmOpen, deleting]);

  const requestRemoveAccount = () => {
    setDeleteError("");
    if (!deletePassword) return setDeleteError("请输入当前密码");
    setDeleteConfirmOpen(true);
  };

  const confirmRemoveAccount = async () => {
    setDeleting(true);
    try {
      const response = await deleteUserAccount({ current_password: deletePassword });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).detail || "注销失败");
      window.location.reload();
    } catch (reason) {
      setDeleteError(reason instanceof Error ? reason.message : String(reason));
      setDeleting(false);
      setDeleteConfirmOpen(false);
    }
  };

  const onPickAvatar = async (file: File | undefined) => {
    if (!file) return;
    setAvatarError("");
    setAvatarBusy(true);
    try {
      const result = await uploadUserAvatar(file);
      onAvatarVersionChange?.(result.avatar_version);
    } catch (reason) {
      setAvatarError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setAvatarBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const onRemoveAvatar = async () => {
    setAvatarError("");
    setAvatarBusy(true);
    try {
      await deleteUserAvatar();
      onAvatarVersionChange?.(null);
    } catch (reason) {
      setAvatarError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setAvatarBusy(false);
    }
  };

  return <section className="settings-content space-y-5">
    <header><h2 className="text-xl font-bold text-slate-900">用户信息</h2><p className="mt-1 text-sm text-slate-500">查看账户基本信息，并修改登录密码。</p></header>
    <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
      <div className="grid gap-3 px-4 py-4 md:grid-cols-[minmax(0,1fr)_minmax(180px,42%)] md:items-center md:gap-8">
        <div>
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-sm font-semibold text-slate-900">头像</span>
            <span className="text-xs text-slate-400">支持 JPEG / PNG / WebP，最大 2MB</span>
          </div>
          {avatarError ? <p role="alert" aria-live="polite" className="mt-2 text-xs text-red-600">{avatarError}</p> : null}
        </div>
        <div className="flex items-center gap-3 md:justify-end">
          <span className="flex h-14 w-14 shrink-0 overflow-hidden rounded-full bg-[#e7ddd2] text-lg font-bold text-[#2b2118]">
            {avatarSrc
              ? <img src={avatarSrc} alt="" width={56} height={56} className="h-full w-full object-cover" />
              : <span className="flex h-full w-full items-center justify-center">{initial}</span>}
          </span>
          <input
            ref={fileInput}
            type="file"
            aria-label="选择头像图片"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={event => void onPickAvatar(event.target.files?.[0])}
          />
          <button
            type="button"
            disabled={avatarBusy}
            onClick={() => fileInput.current?.click()}
            className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-sm font-medium text-[var(--app-text)] hover:bg-[var(--app-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] disabled:opacity-50"
          >
            {avatarBusy ? "处理中…" : "更换"}
          </button>
          {avatarSrc ? (
            <button
              type="button"
              disabled={avatarBusy}
              onClick={() => void onRemoveAvatar()}
              className="rounded-lg px-2 py-1.5 text-sm text-slate-500 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] disabled:opacity-50"
            >
              移除
            </button>
          ) : null}
        </div>
      </div>
      <InfoRow label="用户 ID" value={profileInfo?.user_id ? String(profileInfo.user_id) : "-"} tabular />
      <InfoRow label="用户名" value={profileUsername} />
      <InfoRow label="邮箱" value={profileInfo?.email || "未绑定"} />
      <InfoRow label="注册时间" value={createdAt} tabular />
    </div>
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="flex items-center gap-2 text-base font-bold text-[var(--app-text)]"><KeyRound size={18} aria-hidden="true" className="text-[var(--app-accent)]" />修改密码</h3>
      <p className="mt-1 text-xs leading-relaxed text-[var(--app-text-muted)]">修改成功后当前登录状态会失效，需要重新登录。</p>
      <div className="mt-4 grid gap-3 md:grid-cols-3">
        <label className="space-y-1.5 text-sm font-semibold text-[var(--app-text)]">当前密码<input name="current_password" autoComplete="current-password" className={field} type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label>
        <label className="space-y-1.5 text-sm font-semibold text-[var(--app-text)]">新密码<input name="new_password" autoComplete="new-password" className={field} type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label>
        <label className="space-y-1.5 text-sm font-semibold text-[var(--app-text)]">确认新密码<input name="confirm_password" autoComplete="new-password" className={field} type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label>
      </div>
      {(error || message) && <p role={error ? "alert" : "status"} aria-live="polite" className={`mt-3 rounded-lg px-3 py-2 text-sm ${error ? "bg-red-50 text-red-700" : "bg-[var(--app-surface-muted)] text-[var(--app-text)]"}`}>{error || message}</p>}
      <button type="button" onClick={() => void submit()} disabled={saving} className="mt-4 flex h-10 items-center gap-2 rounded-lg bg-[var(--app-accent)] px-4 text-sm font-semibold text-[var(--app-bg)] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] disabled:cursor-not-allowed disabled:opacity-50">
        {saving ? <Loader2 size={16} aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <Save size={16} aria-hidden="true" />}保存新密码
      </button>
    </section>
    <section className="rounded-xl border border-red-200 bg-white p-4">
      <h3 className="flex items-center gap-2 text-base font-bold text-red-700"><UserX size={18} aria-hidden="true" />注销账户</h3>
      <p className="mt-1 text-xs leading-relaxed text-slate-500">注销后该账户的对话、知识库、文件和个人设置会全部删除，且无法恢复。最后一位管理员不能注销。</p>
      <label className="mt-4 block max-w-sm space-y-1.5 text-sm font-semibold text-slate-900">当前密码
        <input name="delete_account_password" className={field} type="password" autoComplete="current-password" value={deletePassword} onChange={(event) => setDeletePassword(event.target.value)} />
      </label>
      {deleteError ? <p role="alert" aria-live="polite" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{deleteError}</p> : null}
      <button type="button" onClick={requestRemoveAccount} disabled={deleting} className="mt-4 flex h-10 items-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50">
        {deleting ? <Loader2 size={16} aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <UserX size={16} aria-hidden="true" />}注销并删除全部数据
      </button>
    </section>
    {deleteConfirmOpen && (
      <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/40 p-4 overscroll-contain" onPointerDown={() => !deleting && setDeleteConfirmOpen(false)}>
        <div role="dialog" aria-modal="true" aria-label="确认注销账户" className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-2xl" onPointerDown={(event) => event.stopPropagation()}>
          <h4 className="text-base font-semibold text-slate-900">确认注销账户？</h4>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">注销后账户、对话、知识库和文件都会删除，且无法恢复。确定继续？</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" disabled={deleting} onClick={() => setDeleteConfirmOpen(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400">取消</button>
            <button type="button" disabled={deleting} onClick={() => void confirmRemoveAccount()} className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:opacity-50">
              {deleting ? <Loader2 size={14} aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : null}确认注销
            </button>
          </div>
        </div>
      </div>
    )}
  </section>;
}

function InfoRow({ label, description, value, tabular = false }: { label: string; description?: string; value: string; tabular?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3.5">
      <div className="min-w-0">
        <div className="text-sm font-semibold text-slate-900">{label}</div>
        {description ? <p className="mt-1 text-xs text-slate-500">{description}</p> : null}
      </div>
      <div className={`break-all text-sm text-slate-700 md:text-right ${tabular ? "tabular-nums" : ""}`}>{value}</div>
    </div>
  );
}
