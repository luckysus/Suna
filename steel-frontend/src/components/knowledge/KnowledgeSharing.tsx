import { useState } from "react";
import {
  setKnowledgeSharing,
  type KnowledgeBase,
} from "../../services/knowledgeWorkspace";
import KnowledgeDialog from "./KnowledgeDialog";
import KnowledgeSpaceSharing from "./KnowledgeSpaceSharing";
import { buttonClass, primaryClass } from "./KnowledgeSettingsForm";
import { isSteelDesktop } from "../../desktop/api";

export default function KnowledgeSharing({
  kb,
  onUpdated,
  onOpenKnowledgeBase,
}: {
  kb: KnowledgeBase;
  onUpdated: () => Promise<void>;
  onOpenKnowledgeBase?: (id: string) => void;
}) {
  const [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const next = kb.access_mode === "public" ? "private" : "public";
  return (
    <>
    <section className="space-y-4 rounded-lg border p-5">
      <h2 className="font-semibold">知识库可见范围</h2>
      <p className="text-sm text-slate-600">
        {kb.access_mode === "public"
          ? "公开：其他已登录用户可以读取知识库中继承共享范围的内容。"
          : "私有：所有者、授权成员和管理员可按权限访问。"}
      </p>
      <p className="text-sm text-slate-500">
        公开读取不会授予编辑权限。文档只能收窄为仅所有者可见，公开与否由知识库决定。
      </p>
      {isSteelDesktop() && <p className="text-sm text-slate-500">共享访问页在运行 Suna 的电脑上可用。成员使用签发的访问密钥登录，公开库对已有共享身份开放。</p>}
      {kb.can_manage && (
        <button
          className={buttonClass}
          onClick={() => {
            setError("");
            setConfirm(true);
          }}
        >
          {next === "public" ? "设为公开" : "设为私有"}
        </button>
      )}
      {confirm && (
        <KnowledgeDialog
          title="确认更改共享范围"
          onClose={() => {
            if (!busy) setConfirm(false);
          }}
        >
          <p>
            {next === "public"
              ? "公开后，其他用户可读取并检索此知识库中继承共享范围的内容，包括问答。确定公开？"
              : "确定设为私有？库内文档将一并停止对外公开。"}
          </p>
          {error && (
            <p role="alert" className="mt-3 text-red-600">
              {error}
            </p>
          )}
          <button
            className={`${primaryClass} mt-5`}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await setKnowledgeSharing(kb.id, next);
                await onUpdated();
                setConfirm(false);
              } catch (e) {
                setError(e instanceof Error ? e.message : String(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "保存中…" : "确认更改"}
          </button>
        </KnowledgeDialog>
      )}
    </section>
    <KnowledgeSpaceSharing key={kb.id} kb={kb} onUpdated={onUpdated} onOpenKnowledgeBase={onOpenKnowledgeBase} />
    </>
  );
}
