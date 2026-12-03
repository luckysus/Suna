import { SlidersHorizontal } from "lucide-react";
import DatabaseOverview from "../common/DatabaseOverview";

type RetrievalSidebarControlsProps = Record<string, any>;

const rangeInputClass =
  "w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1.5 text-center text-base tabular-nums text-[var(--app-text)] max-md:py-1 max-md:text-sm placeholder:text-[var(--app-text-muted)] focus:border-[var(--app-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent-soft)]";

export default function RetrievalSidebarControls(props: RetrievalSidebarControlsProps) {
  const {
    overviewData,
    adviceModeEnabled,
    isCoilMatchMode,
    yieldRp02Value,
    setYieldRp02Value,
    tensileStrengthValue,
    setTensileStrengthValue,
    elongationValue,
    setElongationValue,
    slabWidthMin,
    setSlabWidthMin,
    slabWidthMax,
    setSlabWidthMax,
    slabThicknessMin,
    setSlabThicknessMin,
    slabThicknessMax,
    setSlabThicknessMax,
    yieldRp02Min,
    setYieldRp02Min,
    yieldRp02Max,
    setYieldRp02Max,
    tensileStrengthMin,
    setTensileStrengthMin,
    tensileStrengthMax,
    setTensileStrengthMax,
    elongationMin,
    setElongationMin,
    elongationMax,
    setElongationMax,
    austenitizingTempMin,
    setAustenitizingTempMin,
    austenitizingTempMax,
    setAustenitizingTempMax,
    austenitizingTimeMin,
    setAustenitizingTimeMin,
    austenitizingTimeMax,
    setAustenitizingTimeMax,
    temperingTempMin,
    setTemperingTempMin,
    temperingTempMax,
    setTemperingTempMax,
    temperingTimeMin,
    setTemperingTimeMin,
    temperingTimeMax,
    setTemperingTimeMax,
    material,
    topK,
    setTopK,
    includeProduction,
    setIncludeProduction,
  } = props;
  const isWearResistant = material === "wear_resistant";

  return (
    <>
              {/* 数据库概览 */}
              <DatabaseOverview data={overviewData} />

              <div className="flex items-center gap-2 text-base max-md:text-sm font-semibold text-slate-500 mb-1">
                <SlidersHorizontal size={18} aria-hidden="true" />
                查询参数
              </div>

              {/* 性能参数：建议模式或钢卷匹配模式时只显示三个性能纵向排列，否则显示完整参数 */}
              {(adviceModeEnabled || isCoilMatchMode) ? (
                <div className="space-y-3 max-md:space-y-2 fade-in motion-reduce:animate-none">
                  {/* 屈服RP0.2 单值输入 */}
                  <div className="space-y-1 max-md:space-y-0.5">
                    <label htmlFor="retrieval-target-yield" className="block text-center text-base max-md:text-sm text-slate-600">屈服 RP0.2 (MPa)</label>
                    <input
                      id="retrieval-target-yield"
                      name="target_yield_rp02"
                      type="number"
                      autoComplete="off"
                      step={1}
                      value={yieldRp02Value}
                      onChange={(e) => setYieldRp02Value(e.target.value ? +e.target.value : "")}
                      placeholder="例如 700…"
                      className={rangeInputClass}
                    />
                  </div>
                  {/* 抗拉强度 单值输入 */}
                  <div className="space-y-1 max-md:space-y-0.5">
                    <label htmlFor="retrieval-target-tensile" className="block text-center text-base max-md:text-sm text-slate-600">抗拉强度 (MPa)</label>
                    <input
                      id="retrieval-target-tensile"
                      name="target_tensile_strength"
                      type="number"
                      autoComplete="off"
                      step={1}
                      value={tensileStrengthValue}
                      onChange={(e) => setTensileStrengthValue(e.target.value ? +e.target.value : "")}
                      placeholder="例如 850…"
                      className={rangeInputClass}
                    />
                  </div>
                  {/* 断后伸长率 单值输入 */}
                  <div className="space-y-1 max-md:space-y-0.5">
                    <label htmlFor="retrieval-target-elongation" className="block text-center text-base max-md:text-sm text-slate-600">断后伸长率 A (%)</label>
                    <input
                      id="retrieval-target-elongation"
                      name="target_elongation"
                      type="number"
                      autoComplete="off"
                      step={0.1}
                      value={elongationValue}
                      onChange={(e) => setElongationValue(e.target.value ? +e.target.value : "")}
                      placeholder="例如 18…"
                      className={rangeInputClass}
                    />
                  </div>
                </div>
              ) : (
                <>
                  {/* 板坯宽度 Range */}
                  <div className="space-y-1 max-md:space-y-0.5">
                    <span className="block text-center text-base max-md:text-sm text-slate-600">板坯宽度 (mm)</span>
                    <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2">
                      <input
                        name="slab_width_min"
                        aria-label="板坯宽度最小值 (mm)"
                        autoComplete="off"
                        type="number"
                        step={1}
                        value={slabWidthMin}
                        onChange={(e) => setSlabWidthMin(+e.target.value)}
                        className={rangeInputClass}
                      />
                      <span className="text-slate-400" aria-hidden="true">-</span>
                      <input
                        name="slab_width_max"
                        aria-label="板坯宽度最大值 (mm)"
                        autoComplete="off"
                        type="number"
                        step={1}
                        value={slabWidthMax}
                        onChange={(e) => setSlabWidthMax(+e.target.value)}
                        className={rangeInputClass}
                      />
                    </div>
                  </div>

                  {/* 耐磨钢没有板坯厚度字段，继续显示 Nb 微合金钢的原始参数。 */}
                  {!isWearResistant && (
                    <div className="space-y-1 max-md:space-y-0.5">
                      <span className="block text-center text-base max-md:text-sm text-slate-600">板坯厚度 (mm)</span>
                      <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2">
                        <input
                          name="slab_thickness_min"
                          aria-label="板坯厚度最小值 (mm)"
                          autoComplete="off"
                          type="number"
                          step={1}
                          value={slabThicknessMin}
                          onChange={(e) => setSlabThicknessMin(+e.target.value)}
                          className={rangeInputClass}
                        />
                        <span className="text-slate-400" aria-hidden="true">-</span>
                        <input
                          name="slab_thickness_max"
                          aria-label="板坯厚度最大值 (mm)"
                          autoComplete="off"
                          type="number"
                          step={1}
                          value={slabThicknessMax}
                          onChange={(e) => setSlabThicknessMax(+e.target.value)}
                          className={rangeInputClass}
                        />
                      </div>
                    </div>
                  )}

                  {isWearResistant && (
                    <>
                      <div className="space-y-1 max-md:space-y-0.5">
                        <span data-source-column="AUSTENITIZING_TEMP_Q" className="block text-center text-base max-md:text-sm text-slate-600">奥氏体化温度 (℃)</span>
                        <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2">
                          <input
                            name="austenitizing_temp_min"
                            aria-label="奥氏体化温度最小值 (℃)"
                            autoComplete="off"
                            type="number"
                            step={1}
                            value={austenitizingTempMin}
                            onChange={(e) => setAustenitizingTempMin(+e.target.value)}
                            className={rangeInputClass}
                          />
                          <span className="text-slate-400" aria-hidden="true">-</span>
                          <input
                            name="austenitizing_temp_max"
                            aria-label="奥氏体化温度最大值 (℃)"
                            autoComplete="off"
                            type="number"
                            step={1}
                            value={austenitizingTempMax}
                            onChange={(e) => setAustenitizingTempMax(+e.target.value)}
                            className={rangeInputClass}
                          />
                        </div>
                      </div>

                      <div className="space-y-1 max-md:space-y-0.5">
                        <span data-source-column="AUSTENITIZING_TIME_Q" className="block text-center text-base max-md:text-sm text-slate-600">奥氏体化时间 (min)</span>
                        <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2">
                          <input
                            name="austenitizing_time_min"
                            aria-label="奥氏体化时间最小值 (min)"
                            autoComplete="off"
                            type="number"
                            step={0.1}
                            value={austenitizingTimeMin}
                            onChange={(e) => setAustenitizingTimeMin(+e.target.value)}
                            className={rangeInputClass}
                          />
                          <span className="text-slate-400" aria-hidden="true">-</span>
                          <input
                            name="austenitizing_time_max"
                            aria-label="奥氏体化时间最大值 (min)"
                            autoComplete="off"
                            type="number"
                            step={0.1}
                            value={austenitizingTimeMax}
                            onChange={(e) => setAustenitizingTimeMax(+e.target.value)}
                            className={rangeInputClass}
                          />
                        </div>
                      </div>

                      <div className="space-y-1 max-md:space-y-0.5">
                        <span data-source-column="TEMPERING_TEMP_T" className="block text-center text-base max-md:text-sm text-slate-600">回火温度 (℃)</span>
                        <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2">
                          <input
                            name="tempering_temp_min"
                            aria-label="回火温度最小值 (℃)"
                            autoComplete="off"
                            type="number"
                            step={1}
                            value={temperingTempMin}
                            onChange={(e) => setTemperingTempMin(+e.target.value)}
                            className={rangeInputClass}
                          />
                          <span className="text-slate-400" aria-hidden="true">-</span>
                          <input
                            name="tempering_temp_max"
                            aria-label="回火温度最大值 (℃)"
                            autoComplete="off"
                            type="number"
                            step={1}
                            value={temperingTempMax}
                            onChange={(e) => setTemperingTempMax(+e.target.value)}
                            className={rangeInputClass}
                          />
                        </div>
                      </div>

                      <div className="space-y-1 max-md:space-y-0.5">
                        <span data-source-column="TEMPERING_TIME_T" className="block text-center text-base max-md:text-sm text-slate-600">回火时间 (min)</span>
                        <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2">
                          <input
                            name="tempering_time_min"
                            aria-label="回火时间最小值 (min)"
                            autoComplete="off"
                            type="number"
                            step={0.1}
                            value={temperingTimeMin}
                            onChange={(e) => setTemperingTimeMin(+e.target.value)}
                            className={rangeInputClass}
                          />
                          <span className="text-slate-400" aria-hidden="true">-</span>
                          <input
                            name="tempering_time_max"
                            aria-label="回火时间最大值 (min)"
                            autoComplete="off"
                            type="number"
                            step={0.1}
                            value={temperingTimeMax}
                            onChange={(e) => setTemperingTimeMax(+e.target.value)}
                            className={rangeInputClass}
                          />
                        </div>
                      </div>
                    </>
                  )}

                  {/* 屈服RP0.2 Range */}
                  <div className="space-y-1 max-md:space-y-0.5">
                    <span className="block text-center text-base max-md:text-sm text-slate-600">屈服 RP0.2 (MPa)</span>
                    <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2">
                      <input
                        name="yield_rp02_min"
                        aria-label="屈服 RP0.2 最小值 (MPa)"
                        autoComplete="off"
                        type="number"
                        step={1}
                        value={yieldRp02Min}
                        onChange={(e) => setYieldRp02Min(+e.target.value)}
                        className={rangeInputClass}
                      />
                      <span className="text-slate-400" aria-hidden="true">-</span>
                      <input
                        name="yield_rp02_max"
                        aria-label="屈服 RP0.2 最大值 (MPa)"
                        autoComplete="off"
                        type="number"
                        step={1}
                        value={yieldRp02Max}
                        onChange={(e) => setYieldRp02Max(+e.target.value)}
                        className={rangeInputClass}
                      />
                    </div>
                  </div>

                  {/* 抗拉强度 Range */}
                  <div className="space-y-1 max-md:space-y-0.5">
                    <span className="block text-center text-base max-md:text-sm text-slate-600">抗拉强度 (MPa)</span>
                    <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2">
                      <input
                        name="tensile_strength_min"
                        aria-label="抗拉强度最小值 (MPa)"
                        autoComplete="off"
                        type="number"
                        step={1}
                        value={tensileStrengthMin}
                        onChange={(e) => setTensileStrengthMin(+e.target.value)}
                        className={rangeInputClass}
                      />
                      <span className="text-slate-400" aria-hidden="true">-</span>
                      <input
                        name="tensile_strength_max"
                        aria-label="抗拉强度最大值 (MPa)"
                        autoComplete="off"
                        type="number"
                        step={1}
                        value={tensileStrengthMax}
                        onChange={(e) => setTensileStrengthMax(+e.target.value)}
                        className={rangeInputClass}
                      />
                    </div>
                  </div>

                  {/* 断后伸长率A Range */}
                  <div className="space-y-1 max-md:space-y-0.5">
                    <span className="block text-center text-base max-md:text-sm text-slate-600">断后伸长率 A (%)</span>
                    <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2">
                      <input
                        name="elongation_min"
                        aria-label="断后伸长率最小值 (%)"
                        autoComplete="off"
                        type="number"
                        step={0.1}
                        value={elongationMin}
                        onChange={(e) => setElongationMin(+e.target.value)}
                        className={rangeInputClass}
                      />
                      <span className="text-slate-400" aria-hidden="true">-</span>
                      <input
                        name="elongation_max"
                        aria-label="断后伸长率最大值 (%)"
                        autoComplete="off"
                        type="number"
                        step={0.1}
                        value={elongationMax}
                        onChange={(e) => setElongationMax(+e.target.value)}
                        className={rangeInputClass}
                      />
                    </div>
                  </div>
                </>
              )}

              {/* Top K */}
              <div className="space-y-1 max-md:space-y-0.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="retrieval-top-k" className="text-base max-md:text-sm text-slate-600">返回数量</label>
                  <span className="rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2 py-0.5 text-base max-md:text-sm font-mono tabular-nums text-[var(--app-text)]">
                    {topK}
                  </span>
                </div>
                <input
                  id="retrieval-top-k"
                  name="top_k"
                  type="range"
                  min={1}
                  max={20}
                  step={1}
                  value={topK}
                  onChange={(e) => setTopK(+e.target.value)}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[var(--app-text-muted)] accent-[var(--app-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 mb-6">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-base max-md:text-sm text-slate-700">检索生产数据</span>
                  <input
                    name="include_production"
                    type="checkbox"
                    checked={includeProduction}
                    disabled={adviceModeEnabled}
                    onChange={(e) => setIncludeProduction(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
                  />
                </label>
              </div>
    </>
  );
}
