import { Droplets, Flame, Monitor, Moon, Sun } from "lucide-react";
import { useAppSettings, type AppInterfaceFont, type AppLanguage, type AppTheme } from "../../context/AppSettingsContext";
import SettingsSwitch from "../common/SettingsSwitch";
import AppSelect from "../ui/AppSelect";
import type { ReactNode } from "react";

const themeOptions: Array<{ value: AppTheme; label: string; icon: typeof Sun }> = [
  { value: "warm-white", label: "暖白", icon: Sun },
  { value: "charcoal", label: "炭黑", icon: Moon },
  { value: "warm-orange", label: "暖橙", icon: Flame },
  { value: "ink-blue", label: "墨蓝", icon: Droplets },
  { value: "system", label: "跟随系统", icon: Monitor },
];

export default function GeneralSettingsPanel() {
  const {
    language,
    setLanguage,
    theme,
    setTheme,
    interfaceFont,
    setInterfaceFont,
    followUpBehavior,
    setFollowUpBehavior,
    showFollowUpSuggestions,
    setShowFollowUpSuggestions,
    followUpSettingsReady,
    followUpSettingsSaving,
    followUpSettingsError,
    reloadFollowUpSettings,
  } = useAppSettings();

  return (
    <section className="settings-content space-y-4 md:space-y-5">
      <header className="max-md:hidden">
        <h2 className="text-xl font-bold text-slate-900">常规设置</h2>
      </header>
      <div className="divide-y divide-[var(--app-border)]">
        <SettingRow label="语言">
          <AppSelect
            aria-label="语言"
            className="w-56 sm:w-64 md:w-72"
            triggerClassName="h-10 rounded-xl px-3 text-sm max-md:text-base"
            value={language}
            onChange={(value) => setLanguage(value as AppLanguage)}
            options={[
              { value: "zh-CN", label: "简体中文" },
              { value: "en", label: "English" },
            ]}
          />
        </SettingRow>

        <SettingRow label="主题模式">
          <AppSelect
            aria-label="主题模式"
            className="w-56 sm:w-64 md:w-72"
            triggerClassName="h-10 rounded-xl px-3 text-sm max-md:text-base"
            value={theme}
            onChange={(value) => setTheme(value as AppTheme)}
            options={themeOptions.map(({ value, label }) => ({ value, label }))}
          />
        </SettingRow>

        <SettingRow label="界面字体" alignTop>
          <div className="w-56 sm:w-64 md:w-72 space-y-2">
            <AppSelect
              aria-label="界面字体"
              className="w-full"
              triggerClassName="h-10 rounded-xl px-3 text-sm max-md:text-base"
              value={interfaceFont}
              onChange={(value) => setInterfaceFont(value as AppInterfaceFont)}
              options={[
                { value: "system", label: "系统默认" },
                { value: "yahei", label: "微软雅黑 Microsoft YaHei" },
                { value: "times", label: "Times New Roman 衬线" },
                { value: "sans", label: "通用无衬线" },
              ]}
            />
            <div
              className="rounded-xl border border-[var(--app-border)] bg-transparent px-3 py-2 text-xs text-[var(--app-text)]"
              style={{ fontFamily: "var(--app-font-family)" }}
            >
              示例 Sample 字体 Font - Aa Gg Oo 0123
            </div>
          </div>
        </SettingRow>

        <SettingRow
          label="后续消息处理方式"
          description="运行中发送的消息可排队到下一轮，或引导当前运行。按 Ctrl+Enter 可对单条消息执行相反操作。"
          alignTop
        >
          <div role="group" aria-label="后续消息处理方式" className="flex gap-1 md:pt-1">
            {([["queue", "排队"], ["steer", "引导"]] as const).map(([behavior, label]) => (
              <button
                key={behavior}
                type="button"
                aria-pressed={followUpBehavior === behavior}
                onClick={() => setFollowUpBehavior(behavior)}
                className="rounded-full px-3 py-1.5 text-sm text-[var(--app-text-muted)] hover:bg-[var(--app-surface-hover)] aria-pressed:bg-[var(--app-surface-hover)] aria-pressed:text-[var(--app-text)]"
              >
                {label}
              </button>
            ))}
          </div>
        </SettingRow>

        <SettingRow label="回答后推荐追问">
          <div className="space-y-2 max-md:w-auto">
            <div
              className="flex items-center justify-end gap-3"
              aria-busy={!followUpSettingsReady || followUpSettingsSaving}
            >
              {!followUpSettingsReady && !followUpSettingsError ? (
                <span role="status" aria-live="polite" className="text-xs text-slate-500">
                  正在读取设置…
                </span>
              ) : null}
              {followUpSettingsSaving ? (
                <span role="status" aria-live="polite" className="text-xs text-slate-500">
                  正在保存…
                </span>
              ) : null}
              <SettingsSwitch
                checked={showFollowUpSuggestions}
                onChange={setShowFollowUpSuggestions}
                disabled={!followUpSettingsReady || followUpSettingsSaving}
                label="回答后推荐追问"
              />
            </div>
            {followUpSettingsError ? (
              <div role="alert" aria-live="polite" className="text-right text-xs text-red-600">
                {followUpSettingsError}
                <button
                  type="button"
                  onClick={reloadFollowUpSettings}
                  className="ml-2 rounded underline hover:text-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                >
                  重新读取
                </button>
              </div>
            ) : null}
          </div>
        </SettingRow>
      </div>
    </section>
  );
}

function SettingRow({
  label,
  description,
  children,
  alignTop = false,
}: {
  label: string;
  description?: string;
  children: ReactNode;
  alignTop?: boolean;
}) {
  return (
    <div
      className={`flex gap-4 py-3.5 first:pt-0 last:pb-0 ${
        alignTop ? "items-start" : "items-center"
      } justify-between`}
    >
      <div className={`min-w-0 flex-1 ${alignTop ? "pt-1.5" : ""}`}>
        <div className="text-sm font-semibold text-[var(--app-text)]">{label}</div>
        {description ? (
          <p className="mt-1 text-xs leading-5 text-[var(--app-text-muted)]">{description}</p>
        ) : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
