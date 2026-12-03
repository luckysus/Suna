import { Mail, Save, ShieldCheck } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import type { EmailSmtpConfigInfo } from "../../types/rag";

interface EmailSmtpPanelProps {
  config: EmailSmtpConfigInfo;
  password: string;
  setPassword: Dispatch<SetStateAction<string>>;
  onChange: (next: Partial<EmailSmtpConfigInfo>) => void;
  onSave: () => void | Promise<void>;
  saving: boolean;
}

export default function EmailSmtpPanel({ config, password, setPassword, onChange, onSave, saving }: EmailSmtpPanelProps) {
  return (
    <section className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Mail size={20} className="text-[var(--app-accent)]" />
              邮箱验证
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              配置 SMTP 后，系统会使用此邮箱发送注册验证码和密码重置邮件。QQ 邮箱请填写邮箱设置中生成的授权码，不是登录密码。
            </p>
          </div>
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${config.password_configured ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
            {config.password_configured ? "已配置" : "待配置授权码"}
          </span>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className="text-sm font-semibold text-slate-600">SMTP 服务器</span>
            <input value={config.host} onChange={(event) => onChange({ host: event.target.value })} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none focus:border-indigo-300 focus:ring-4 focus:ring-indigo-50" />
          </label>
          <label className="space-y-1.5">
            <span className="text-sm font-semibold text-slate-600">端口</span>
            <input type="number" min={1} max={65535} value={config.port} onChange={(event) => onChange({ port: Number(event.target.value) || 465 })} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none focus:border-indigo-300 focus:ring-4 focus:ring-indigo-50" />
          </label>
          <label className="space-y-1.5">
            <span className="text-sm font-semibold text-slate-600">发件邮箱</span>
            <input type="email" value={config.username} onChange={(event) => onChange({ username: event.target.value })} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none focus:border-indigo-300 focus:ring-4 focus:ring-indigo-50" />
          </label>
          <label className="space-y-1.5">
            <span className="text-sm font-semibold text-slate-600">显示发件地址</span>
            <input type="email" value={config.from_email} onChange={(event) => onChange({ from_email: event.target.value })} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none focus:border-indigo-300 focus:ring-4 focus:ring-indigo-50" />
          </label>
          <label className="space-y-1.5">
            <span className="text-sm font-semibold text-slate-600">发件人名称</span>
            <input value={config.from_name} onChange={(event) => onChange({ from_name: event.target.value })} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none focus:border-indigo-300 focus:ring-4 focus:ring-indigo-50" />
          </label>
          <label className="space-y-1.5">
            <span className="flex items-center gap-2 text-sm font-semibold text-slate-600"><ShieldCheck size={15} />邮箱授权码</span>
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder={config.password_configured ? `已保存：${config.password_preview}，留空则保持不变` : "请输入 QQ 邮箱授权码"} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-indigo-300 focus:ring-4 focus:ring-indigo-50" />
          </label>
        </div>

        <label className="mt-4 flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={config.use_tls} onChange={(event) => onChange({ use_tls: event.target.checked })} className="h-4 w-4 accent-[var(--app-accent)]" />
          使用 SSL/TLS
        </label>
        <div className="mt-5 flex justify-end">
          <button type="button" onClick={() => void onSave()} disabled={saving} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--app-accent)] px-4 text-sm font-semibold text-[var(--app-bg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60">
            <Save size={16} />
            {saving ? "保存中..." : "保存邮箱配置"}
          </button>
        </div>
      </div>
    </section>
  );
}
