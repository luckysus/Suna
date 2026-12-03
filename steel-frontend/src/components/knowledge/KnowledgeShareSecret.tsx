import { useState } from "react";
import KnowledgeDialog from "./KnowledgeDialog";
import { buttonClass, inputClass } from "./KnowledgeSettingsForm";

export type ShareSecret = { username: string; token: string };

export default function KnowledgeShareSecret({ value, onClose }: { value: ShareSecret; onClose: () => void }) {
  const address = new URL("/shared-knowledge", window.location.origin).href;
  const [notice, setNotice] = useState("");
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setNotice("已复制"); }
    catch { setNotice("请选中字段内容后复制。"); }
  };
  return <KnowledgeDialog title={`共享访问密钥 · ${value.username}`} onClose={onClose}>
    <div className="space-y-3">
      <p className="text-sm">在运行 Suna 的电脑上打开共享访问页，再输入此密钥。密钥仅在签发时显示。</p>
      <label className="block text-sm">共享访问页<input readOnly className={`${inputClass} mt-1 w-full`} value={address} /></label>
      <button className={buttonClass} type="button" onClick={() => void copy(address)}>复制访问页地址</button>
      <label className="block text-sm">访问密钥<input readOnly className={`${inputClass} mt-1 w-full`} value={value.token} /></label>
      <button className={buttonClass} type="button" onClick={() => void copy(value.token)}>复制密钥</button>
      {notice && <p role="status" className="text-sm">{notice}</p>}
    </div>
  </KnowledgeDialog>;
}
