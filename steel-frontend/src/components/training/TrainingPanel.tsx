import React, { useEffect, type Dispatch, type SetStateAction } from "react";
import {
  Brain,
  CheckCircle,
  FileText,
  Loader2,
  Play,
  RefreshCw,
  Settings,
  Square,
  Trash2,
  X,
} from "lucide-react";
import AppSelect from "../ui/AppSelect";

type TrainingRunStatus = "idle" | "running" | "completed" | "failed" | "cancelled";

type TrainingModel = {
  version: string;
  is_active?: boolean;
  sample_count?: number | null;
};

interface TrainingPanelProps {
  showTraining: boolean;
  isComputeAdmin: boolean;
  setShowTraining: Dispatch<SetStateAction<boolean>>;
  setShowOptimizer: Dispatch<SetStateAction<boolean>>;
  trainingEntrySource: "main" | "optimizer";
  setTrainingEntrySource: Dispatch<SetStateAction<"main" | "optimizer">>;
  trainingTab: "train" | "models";
  setTrainingTab: Dispatch<SetStateAction<"train" | "models">>;
  trainingModelVersion: string;
  setTrainingModelVersion: Dispatch<SetStateAction<string>>;
  trainingModelType: 'catboost' | 'pinn';
  setTrainingModelType: Dispatch<SetStateAction<'catboost' | 'pinn'>>;
  material: 'wear_resistant' | 'nb_microalloy';
  useCarbonEquivalent: boolean;
  setUseCarbonEquivalent: Dispatch<SetStateAction<boolean>>;
  maxRows: string;
  setMaxRows: Dispatch<SetStateAction<string>>;
  handleStartTraining: () => void | Promise<void>;
  trainingStarting: boolean;
  trainingRunStatus: TrainingRunStatus;
  handleCancelTraining: () => void | Promise<void>;
  cancelling: boolean;
  trainingStatus: any;
  trainingLogs: string[];
  trainingLogEndRef: React.Ref<HTMLDivElement>;
  fetchTrainingModels: () => void | Promise<void>;
  trainingModelsLoading: boolean;
  trainingModels: TrainingModel[];
  expandedModelLogs: Set<string>;
  modelLogDataMap: Record<string, any>;
  handleActivateModel: (version: string) => void | Promise<void>;
  handleViewModelLogs: (version: string) => void | Promise<void>;
  handleDeleteModel: (version: string) => void | Promise<void>;
  modelLogLoading: string | null;
  deletingModel: string | null;
}

export default function TrainingPanel({
  showTraining,
  isComputeAdmin,
  setShowTraining,
  setShowOptimizer,
  trainingEntrySource,
  setTrainingEntrySource,
  trainingTab,
  setTrainingTab,
  trainingModelVersion,
  setTrainingModelVersion,
  trainingModelType,
  setTrainingModelType,
  material,
  useCarbonEquivalent,
  setUseCarbonEquivalent,
  maxRows,
  setMaxRows,
  handleStartTraining,
  trainingStarting,
  trainingRunStatus,
  handleCancelTraining,
  cancelling,
  trainingStatus,
  trainingLogs,
  trainingLogEndRef,
  fetchTrainingModels,
  trainingModelsLoading,
  trainingModels,
  expandedModelLogs,
  modelLogDataMap,
  handleActivateModel,
  handleViewModelLogs,
  handleDeleteModel,
  modelLogLoading,
  deletingModel,
}: TrainingPanelProps) {
  const isWearResistant = material === 'wear_resistant';
  const stopping = trainingRunStatus === 'running' && (cancelling || trainingStatus?.status === 'cancelling');

  useEffect(() => {
    if (!showTraining) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowTraining(false);
        if (trainingEntrySource === "optimizer") setShowOptimizer(true);
        setTrainingEntrySource("main");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showTraining, trainingEntrySource, setShowTraining, setShowOptimizer, setTrainingEntrySource]);

  return (
    <>
      {showTraining && isComputeAdmin && (
        <div role="dialog" aria-modal="true" aria-label="模型训练管理" className="fixed inset-0 z-50 bg-white flex flex-col overscroll-contain">
          {/* 顶部栏 */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0 max-md:px-3 max-md:py-3">
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2 [text-wrap:balance] max-md:text-base">
              <Brain className="w-6 h-6 text-indigo-600 shrink-0 max-md:w-5 max-md:h-5" aria-hidden="true" />
              <span className="whitespace-nowrap">模型训练管理</span>
            </h2>
            <button type="button" aria-label="关闭模型训练" onClick={() => { setShowTraining(false); if (trainingEntrySource === 'optimizer') { setShowOptimizer(true); } setTrainingEntrySource('main'); }} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 shrink-0">
              <X className="w-6 h-6" aria-hidden="true" />
            </button>
          </div>

          {/* Tab 切换 */}
          <div role="tablist" aria-label="模型训练视图" className="flex border-b border-slate-200 px-6 shrink-0 max-md:px-3">
            {([['train', '开始训练', Play], ['models', '模型管理', Settings]] as const).map(([key, label, Icon]) => (
              <button type="button" role="tab" aria-selected={trainingTab === key} key={key} onClick={() => setTrainingTab(key as any)}
                className={`flex items-center gap-2 px-4 py-3 text-base font-medium border-b-2 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 max-md:px-3 max-md:text-sm ${
                  trainingTab === key ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}>
                <Icon className="w-6 h-6 shrink-0 max-md:w-5 max-md:h-5" aria-hidden="true" />{label}
              </button>
            ))}
          </div>

          {/* Tab 内容 */}
          <div className="flex-1 overflow-auto overscroll-contain p-6 max-md:p-3">

            {/* Tab 1: 开始训练 */}
            {trainingTab === 'train' && (
              <div className="max-w-2xl mx-auto relative">
                <h3 className="text-xl font-semibold text-slate-800 mb-4 flex items-center gap-2 [text-wrap:balance] max-md:text-lg"><Settings className="w-6 h-6 text-indigo-500 shrink-0" aria-hidden="true" />配置训练任务</h3>

                {/* 模型版本 + 模型选择 */}
                <div className="mb-6 grid grid-cols-2 gap-4 max-md:grid-cols-1 max-md:gap-3">
                  <div>
                    <label htmlFor="training-model-version" className="block text-base font-medium text-slate-700 mb-1">模型版本号</label>
                    <input id="training-model-version" name="training_model_version" autoComplete="off" spellCheck={false} type="text" value={trainingModelVersion} onChange={e => setTrainingModelVersion(e.target.value)}
                      className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus:border-indigo-500 outline-none"
                      placeholder="例如：v1…" />
                  </div>
                  <div>
                    <label htmlFor="training-model-type" className="block text-base font-medium text-slate-700 mb-1">模型选择</label>
                    <AppSelect aria-label="选择训练模型" className="w-full" triggerClassName="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-500" value={trainingModelType} onChange={v => setTrainingModelType(v as 'catboost' | 'pinn')} options={[{ value: "catboost", label: "CatBoost" }, { value: "pinn", label: "PINN（物理引导）" }]} />
                  </div>
                </div>

                {/* 训练数据条数 */}
                <div className="mb-6">
                  <label htmlFor="training-max-rows" className="block text-base font-medium text-slate-700 mb-1">训练数据条数</label>
                  <input id="training-max-rows" name="training_max_rows" autoComplete="off" type="number" value={maxRows} onChange={e => setMaxRows(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-base tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus:border-indigo-500 outline-none"
                    placeholder="留空使用全部数据…" min="1" />
                </div>

                {isWearResistant && (
                  <label className="mb-6 flex items-center gap-3 text-base font-medium text-slate-700">
                    <input
                      name="use_carbon_equivalent"
                      type="checkbox"
                      checked={useCarbonEquivalent}
                      onChange={e => setUseCarbonEquivalent(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500"
                    />
                    <span>使用碳当量 CEV</span>
                  </label>
                )}

                {/* 开始训练 / 停止训练按钮 */}
                <div className="flex gap-3">
                  <button type="button" onClick={handleStartTraining} disabled={trainingStarting || trainingRunStatus === 'running' || !trainingModelVersion.trim()}
                    className="flex-1 py-2.5 bg-indigo-600 text-white text-base font-medium rounded-lg hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-colors">
                    {(trainingStarting || trainingRunStatus === 'running') ? <Loader2 className="w-5 h-5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Play className="w-5 h-5" aria-hidden="true" />}
                    {trainingStarting ? '启动中…' : stopping ? '正在停止…' : trainingRunStatus === 'running' ? '训练中…' : '开始训练'}
                  </button>
                  {trainingRunStatus === 'running' && (
                    <button type="button" onClick={handleCancelTraining} disabled={stopping}
                      className="flex-1 py-2.5 bg-red-500 text-white text-base font-medium rounded-lg hover:bg-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-colors">
                      {stopping ? <Loader2 className="w-5 h-5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Square className="w-5 h-5" aria-hidden="true" />}
                      {stopping ? '正在停止…' : '停止训练'}
                    </button>
                  )}
                </div>

                {/* 训练日志区域 */}
                {trainingRunStatus !== 'idle' && (
                  <div className="mt-6 relative">
                    {/* 日志标题栏 */}
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-xl font-semibold text-slate-700 flex items-center gap-2">
                        训练日志
                      </h4>
                      <span role="status" aria-live="polite" className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold ${
                        trainingRunStatus === 'running' ? 'bg-amber-100 text-amber-700' :
                        trainingRunStatus === 'completed' ? 'bg-green-100 text-green-700' :
                        trainingRunStatus === 'failed' ? 'bg-red-100 text-red-700' :
                        trainingRunStatus === 'cancelled' ? 'bg-orange-100 text-orange-700' : 'bg-slate-100 text-slate-600'
                      }`}>
                        {trainingRunStatus === 'running' && <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                        {trainingRunStatus === 'completed' && <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" />}
                        {trainingRunStatus === 'failed' && <X className="w-3.5 h-3.5" aria-hidden="true" />}
                        {trainingRunStatus === 'cancelled' && <Square className="w-3.5 h-3.5" aria-hidden="true" />}
                        {stopping ? '正在停止' : trainingRunStatus === 'running' ? '训练中' : trainingRunStatus === 'completed' ? '已完成' : trainingRunStatus === 'failed' ? `已失败${trainingStatus?.error ? `：${trainingStatus.error}` : ''}` : trainingRunStatus === 'cancelled' ? '已取消' : trainingRunStatus}
                      </span>
                    </div>

                    {/* 日志内容 */}
                    <div className="bg-gray-900 rounded-lg overflow-hidden relative">
                      <div className="h-[400px] overflow-y-auto overscroll-contain p-4 font-mono text-base text-green-400 leading-relaxed">
                        {trainingLogs.length === 0 ? (
                          <div className="text-gray-500 italic">等待日志输出…</div>
                        ) : (
                          trainingLogs.map((line, idx) => (
                            <div key={idx} className="whitespace-pre-wrap break-all [content-visibility:auto]">{line}</div>
                          ))
                        )}
                        <div ref={trainingLogEndRef} />
                      </div>

                      {/* 训练指标：与日志黑框垂直居中 */}
                      {trainingStatus?.status === 'completed' && trainingStatus?.metrics && (
                        <div className="absolute bg-slate-50 rounded-lg p-4 border border-slate-200" style={{left: 'calc(100% + 1rem)', top: '50%', transform: 'translateY(-50%)'}}>
                          <h5 className="text-base font-semibold text-slate-700 mb-3 whitespace-nowrap">训练指标</h5>
                          <table className="text-base">
                            <thead>
                              <tr className="border-b border-slate-200">
                                <th className="py-1.5 text-left text-slate-500 font-medium pr-4">目标</th>
                                <th className="py-1.5 text-right text-slate-500 font-medium px-3">R²</th>
                                <th className="py-1.5 text-right text-slate-500 font-medium px-3">RMSE</th>
                                <th className="py-1.5 text-right text-slate-500 font-medium pl-3">MAE</th>
                              </tr>
                            </thead>
                            <tbody>
                              {Object.entries(trainingStatus.metrics).map(([k, v]: [string, any]) => (
                                <tr key={k} className="border-b border-slate-100 last:border-0">
                                  <td className="py-1.5 text-slate-600 font-medium pr-4 whitespace-nowrap">{k === 'ys' ? '屈服强度' : k === 'ts' ? '抗拉强度' : k === 'el' ? '延伸率' : k}</td>
                                  <td className="py-1.5 text-slate-800 text-right font-mono tabular-nums px-3">{v?.r2?.toFixed(4) ?? '-'}</td>
                                  <td className="py-1.5 text-slate-800 text-right font-mono tabular-nums px-3">{v?.rmse?.toFixed(4) ?? '-'}</td>
                                  <td className="py-1.5 text-slate-800 text-right font-mono tabular-nums pl-3">{v?.mae?.toFixed(4) ?? '-'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>


                  </div>
                )}
              </div>
            )}

            {/* Tab 2: 模型管理 */}
            {trainingTab === 'models' && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xl font-semibold text-slate-800">模型列表</h3>
                  <button type="button" onClick={fetchTrainingModels} className="flex items-center gap-1.5 text-base text-slate-500 hover:text-indigo-600 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded">
                    <RefreshCw className={`w-5 h-5 ${trainingModelsLoading ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />刷新
                  </button>
                </div>
                {trainingModelsLoading ? (
                  <div role="status" aria-live="polite" className="flex items-center justify-center py-12 text-slate-400 text-base"><Loader2 className="w-5 h-5 animate-spin motion-reduce:animate-none mr-2" aria-hidden="true" />加载中…</div>
                ) : trainingModels.length === 0 ? (
                  <div className="text-center py-12 text-slate-400 text-base">暂无模型</div>
                ) : (
                  <div className="max-md:-mx-1 max-md:overflow-x-auto">
                  <table className="w-full text-base max-md:min-w-[560px]" style={{tableLayout: 'fixed'}}>
                    <colgroup>
                      <col style={{width: '24%'}} />
                      <col style={{width: '14%'}} />
                      <col style={{width: '12%'}} />
                      <col style={{width: '18%'}} />
                      <col style={{width: '32%'}} />
                    </colgroup>
                    <thead><tr className="text-left text-slate-500 border-b border-slate-200">
                      <th className="pb-2 pr-4">版本号</th>
                      <th className="pb-2 pr-4">模型</th>
                      <th className="pb-2 pr-4">数据条数</th>
                      <th className="pb-2 pr-4">状态</th>
                      <th className="pb-2">操作</th>
                    </tr></thead>
                    <tbody>
                      {trainingModels.map((m: any, idx: number) => (
                        <React.Fragment key={m.version || idx}>
                        <tr className={`border-b border-slate-100 transition-colors hover:bg-indigo-50 ${
                          m.is_active ? 'bg-green-50' : idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'
                        }`}>
                          <td className="py-2.5 pr-4 font-medium text-slate-800">
                            {(m.version || '').replace(/^u\d+_/, '')}
                            {m.is_active && <span className="ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 bg-green-100 text-green-700 text-sm rounded-full"><CheckCircle className="w-3.5 h-3.5" aria-hidden="true" />当前使用</span>}
                          </td>
                          <td className="py-2.5 pr-4 text-slate-600">
                            {m.model_type === 'pinn' ? 'PINN' : m.model_type === 'catboost' ? 'CatBoost' : (m.model_type || '—')}
                          </td>
                          <td className="py-2.5 pr-4 tabular-nums text-slate-600">
                            {m.sample_count != null ? m.sample_count : '-'}
                          </td>
                          <td className="py-2.5 pr-4">
                            <span className={`inline-block px-2 py-0.5 rounded-full text-sm font-medium ${
                              m.is_active ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-600'
                            }`}>{m.is_active ? '已激活' : '未激活'}</span>
                          </td>
                          <td className="py-2.5">
                            <div className="flex items-center gap-2 w-full">
                            {!m.is_active && (
                              <button type="button" onClick={() => handleActivateModel(m.version)}
                                className="px-3 py-1 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 transition-colors">
                                激活
                              </button>
                            )}
                            <button type="button" onClick={() => handleViewModelLogs(m.version)}
                              className={`flex items-center gap-1 px-3 py-1 text-sm rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                                expandedModelLogs.has(m.version) ? 'bg-slate-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                              }`}
                              disabled={modelLogLoading !== null && modelLogLoading !== m.version}>
                              {modelLogLoading === m.version ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                              ) : (
                                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              {expandedModelLogs.has(m.version) ? '收起日志' : '查看日志'}
                            </button>
                            {!m.is_active && (
                              <button type="button" onClick={() => handleDeleteModel(m.version)}
                                className="ml-auto flex items-center gap-1 px-3 py-1 text-sm rounded-lg transition-colors bg-red-50 text-red-600 hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                                disabled={deletingModel === m.version}>
                                {deletingModel === m.version ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                                ) : (
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                                删除
                              </button>
                            )}
                            </div>
                          </td>
                        </tr>
                        {expandedModelLogs.has(m.version) && modelLogDataMap[m.version] && (
                          <tr>
                            <td colSpan={5} className="p-0">
                              <div className="p-4 bg-slate-50 border-b border-slate-200">
                                <div className="flex gap-4">
                                  {/* 训练日志 - 终端风格 */}
                                  <div className="flex-1">
                                    <h5 className="text-base font-semibold text-slate-700 mb-2">训练日志</h5>
                                    <div className="bg-gray-900 rounded-lg p-4 font-mono text-base text-green-400 overflow-y-auto overscroll-contain" style={{ height: '300px' }}>
                                      {modelLogDataMap[m.version].logs && modelLogDataMap[m.version].logs.length > 0 ? (
                                        modelLogDataMap[m.version].logs.map((log: string, i: number) => (
                                          <div key={i} className="leading-relaxed [content-visibility:auto]">{log}</div>
                                        ))
                                      ) : (
                                        <div className="text-slate-500">暂无日志</div>
                                      )}
                                    </div>
                                  </div>
                                  {/* 训练指标 */}
                                  {modelLogDataMap[m.version].metrics && Object.keys(modelLogDataMap[m.version].metrics).length > 0 && (
                                    <div className="shrink-0">
                                      <h5 className="text-base font-semibold text-slate-700 mb-2">训练指标</h5>
                                      <table className="text-base">
                                        <thead>
                                          <tr className="border-b border-slate-200">
                                            <th className="py-1.5 text-left text-slate-500 font-medium pr-4">目标</th>
                                            <th className="py-1.5 text-right text-slate-500 font-medium px-3">R²</th>
                                            <th className="py-1.5 text-right text-slate-500 font-medium px-3">RMSE</th>
                                            <th className="py-1.5 text-right text-slate-500 font-medium pl-3">MAE</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {Object.entries(modelLogDataMap[m.version].metrics).map(([k, v]: [string, any]) => (
                                            <tr key={k} className="border-b border-slate-100 last:border-0">
                                              <td className="py-1.5 text-slate-600 font-medium pr-4 whitespace-nowrap">{k === 'ys' ? '屈服强度' : k === 'ts' ? '抗拉强度' : k === 'el' ? '延伸率' : k}</td>
                                              <td className="py-1.5 text-slate-800 text-right font-mono tabular-nums px-3">{v?.r2?.toFixed(4) ?? '-'}</td>
                                              <td className="py-1.5 text-slate-800 text-right font-mono tabular-nums px-3">{v?.rmse?.toFixed(4) ?? '-'}</td>
                                              <td className="py-1.5 text-slate-800 text-right font-mono tabular-nums pl-3">{v?.mae?.toFixed(4) ?? '-'}</td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                      {modelLogDataMap[m.version].sample_count && (
                                        <div className="mt-2 text-sm text-slate-500 leading-relaxed">样本数: {modelLogDataMap[m.version].sample_count}</div>
                                      )}
                                      {modelLogDataMap[m.version].created_at && (
                                        <div className="text-sm text-slate-500 leading-relaxed">训练时间: {modelLogDataMap[m.version].created_at}</div>
                                      )}
                                      {modelLogDataMap[m.version].duration && (
                                        <div className="text-sm text-slate-500 leading-relaxed">训练总耗时: {modelLogDataMap[m.version].duration}</div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                  </div>
                )}
              </div>
            )}

          </div>
        </div>
      )}
    </>
  );
}
