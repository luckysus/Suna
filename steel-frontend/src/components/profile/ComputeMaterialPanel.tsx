import type { Dispatch, SetStateAction } from "react";
import { Database } from "lucide-react";
import type { ComputeMaterialConfigInfo } from "../../types/rag";
import AppSelect from "../ui/AppSelect";

type ComputeMaterialPanelProps = {
  config: ComputeMaterialConfigInfo;
  setConfig: Dispatch<SetStateAction<ComputeMaterialConfigInfo>>;
  saveConfig: (next?: ComputeMaterialConfigInfo) => void | Promise<void>;
  options: ComputeMaterialConfigInfo["supported_materials"];
};

export default function ComputeMaterialPanel({ config, setConfig, saveConfig, options }: ComputeMaterialPanelProps) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-4 flex items-start gap-3">
        <Database size={20} className="mt-0.5 shrink-0 text-[var(--app-accent)]" />
        <div>
          <h3 className="text-base font-bold text-slate-900">计算材料</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            生产数据的检索、统计、筛选、导出和钢卷匹配，以及模型训练、预测和工艺优化，都会按当前材料执行；文献与实验图片继续共用知识库。
          </p>
        </div>
      </div>
      <label className="block text-sm font-semibold text-slate-700">
        当前材料
        <AppSelect
          className="mt-2 w-full"
          triggerClassName="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-indigo-300 focus:ring-4 focus:ring-indigo-50"
          value={config.material}
          onChange={(material) => {
            const next = { ...config, material: material as ComputeMaterialConfigInfo["material"] };
            setConfig(next);
            void saveConfig(next);
          }}
          options={options.map((item) => ({ value: item.key, label: item.label }))}
        />
      </label>
      <p className="mt-2 text-xs leading-relaxed text-slate-400">
        默认材料：耐磨钢。切换只改变后续计算数据的材料上下文，不删除或迁移原有数据。
      </p>
    </section>
  );
}
