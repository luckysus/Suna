import { useEffect, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";
import { ChevronDown, Filter, Search, X } from "lucide-react";

type AdvancedFilterModalProps = {
  open: boolean;
  steelMarkInput: string;
  steelGradeInput: string;
  steelMarkOptions: string[];
  steelGradeOptions: string[];
  filteredSteelMarkOptions: string[];
  filteredSteelGradeOptions: string[];
  steelMarkActiveIndex: number;
  steelGradeActiveIndex: number;
  steelMarkDropdownOpen: boolean;
  steelGradeDropdownOpen: boolean;
  steelMarkRef: RefObject<HTMLDivElement>;
  steelGradeRef: RefObject<HTMLDivElement>;
  steelMarkDropdownListRef: RefObject<HTMLDivElement>;
  steelGradeDropdownListRef: RefObject<HTMLDivElement>;
  onClose: () => void;
  onClear: () => void;
  onApply: () => void;
  onSteelMarkInputChange: (value: string) => void;
  onSteelGradeInputChange: (value: string) => void;
  onSteelMarkFocus: () => void;
  onSteelGradeFocus: () => void;
  onSteelMarkKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  onSteelGradeKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  onToggleSteelMarkDropdown: () => void;
  onToggleSteelGradeDropdown: () => void;
  onSteelMarkSelect: (value: string) => void;
  onSteelGradeSelect: (value: string) => void;
  onSteelMarkPreview: (index: number) => void;
  onSteelGradePreview: (index: number) => void;
};

export default function AdvancedFilterModal({
  open,
  steelMarkInput,
  steelGradeInput,
  steelMarkOptions,
  steelGradeOptions,
  filteredSteelMarkOptions,
  filteredSteelGradeOptions,
  steelMarkActiveIndex,
  steelGradeActiveIndex,
  steelMarkDropdownOpen,
  steelGradeDropdownOpen,
  steelMarkRef,
  steelGradeRef,
  steelMarkDropdownListRef,
  steelGradeDropdownListRef,
  onClose,
  onClear,
  onApply,
  onSteelMarkInputChange,
  onSteelGradeInputChange,
  onSteelMarkFocus,
  onSteelGradeFocus,
  onSteelMarkKeyDown,
  onSteelGradeKeyDown,
  onToggleSteelMarkDropdown,
  onToggleSteelGradeDropdown,
  onSteelMarkSelect,
  onSteelGradeSelect,
  onSteelMarkPreview,
  onSteelGradePreview,
}: AdvancedFilterModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm overscroll-contain fade-in motion-reduce:animate-none" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="advanced-filter-title"
        className="w-auto max-w-[90vw] rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Filter size={20} className="text-indigo-600" aria-hidden="true" />
            <h2 id="advanced-filter-title" className="text-xl font-bold text-slate-900 [text-wrap:balance]">高级筛选</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭高级筛选" className="rounded-md p-1 text-slate-400 transition-colors hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="mb-6 flex gap-4">
          <div className="min-w-[180px] flex-1">
            <label htmlFor="filter-steel-mark" className="mb-1.5 block text-base font-medium text-slate-700">出钢记号</label>
            <div ref={steelMarkRef} className="relative">
              <div className="flex items-center">
                <input
                  id="filter-steel-mark"
                  name="steel_mark"
                  autoComplete="off"
                  spellCheck={false}
                  type="text"
                  value={steelMarkInput}
                  onChange={(event) => onSteelMarkInputChange(event.target.value)}
                  onFocus={onSteelMarkFocus}
                  role="combobox"
                  aria-expanded={steelMarkDropdownOpen}
                  aria-controls={steelMarkDropdownOpen ? "steel-mark-listbox" : undefined}
                  onKeyDown={onSteelMarkKeyDown}
                  placeholder="选择或输入…"
                  className="w-full rounded-lg border border-slate-200 pl-3 pr-8 py-2 text-base transition-[border-color,box-shadow] focus:border-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
                />
                <button
                  type="button"
                  aria-label="展开出钢记号选项"
                  onClick={onToggleSteelMarkDropdown}
                  className="absolute right-2 rounded p-0.5 text-slate-400 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                >
                  <ChevronDown
                    size={16}
                    aria-hidden="true"
                    className={`transition-transform motion-reduce:transition-none ${steelMarkDropdownOpen ? "rotate-180" : ""}`}
                  />
                </button>
              </div>
              {steelMarkDropdownOpen && steelMarkOptions.length > 0 && (
                <div
                  ref={steelMarkDropdownListRef}
                  role="listbox"
                  aria-label="出钢记号列表"
                  className="absolute z-20 mt-1 max-h-48 w-full overflow-auto overscroll-contain rounded-lg border border-slate-200 bg-white shadow-lg"
                  onMouseDown={(event) => event.stopPropagation()}
                >
                  {filteredSteelMarkOptions.map((option) => (
                    <button
                      key={option}
                      type="button"
                      role="option"
                      aria-selected={option === steelMarkInput}
                      data-active={filteredSteelMarkOptions[steelMarkActiveIndex] === option}
                      onClick={() => onSteelMarkSelect(option)}
                      onMouseEnter={() => onSteelMarkPreview(filteredSteelMarkOptions.indexOf(option))}
                      className={`w-full px-3 py-2 text-left text-base transition-colors hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:bg-indigo-50 ${
                        option === steelMarkInput || filteredSteelMarkOptions[steelMarkActiveIndex] === option
                          ? "bg-indigo-50 font-medium text-indigo-700"
                          : "text-slate-700"
                      }`}
                    >
                      {option}
                    </button>
                  ))}
                  {filteredSteelMarkOptions.length === 0 && (
                    <div className="px-3 py-2 text-base text-slate-400">无匹配结果</div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="min-w-[180px] flex-1">
            <label htmlFor="filter-steel-grade" className="mb-1.5 block text-base font-medium text-slate-700">钢级代码</label>
            <div ref={steelGradeRef} className="relative">
              <div className="flex items-center">
                <input
                  id="filter-steel-grade"
                  name="steel_grade"
                  autoComplete="off"
                  spellCheck={false}
                  type="text"
                  value={steelGradeInput}
                  onChange={(event) => onSteelGradeInputChange(event.target.value)}
                  onFocus={onSteelGradeFocus}
                  role="combobox"
                  aria-expanded={steelGradeDropdownOpen}
                  aria-controls={steelGradeDropdownOpen ? "steel-grade-listbox" : undefined}
                  onKeyDown={onSteelGradeKeyDown}
                  placeholder={steelMarkInput ? "选择或输入…" : "请先选择出钢记号…"}
                  disabled={!steelMarkInput.trim()}
                  className="w-full rounded-lg border border-slate-200 pl-3 pr-8 py-2 text-base transition-[border-color,box-shadow] focus:border-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400"
                />
                <button
                  type="button"
                  aria-label="展开钢级代码选项"
                  disabled={!steelMarkInput.trim()}
                  onClick={() => steelMarkInput.trim() && onToggleSteelGradeDropdown()}
                  className={`absolute right-2 rounded p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                    steelMarkInput.trim() ? "text-slate-400 hover:text-slate-600" : "cursor-not-allowed text-slate-300"
                  }`}
                >
                  <ChevronDown
                    size={16}
                    aria-hidden="true"
                    className={`transition-transform motion-reduce:transition-none ${steelGradeDropdownOpen ? "rotate-180" : ""}`}
                  />
                </button>
              </div>
              {steelGradeDropdownOpen && steelGradeOptions.length > 0 && steelMarkInput.trim() && (
                <div
                  ref={steelGradeDropdownListRef}
                  role="listbox"
                  aria-label="钢级代码列表"
                  className="absolute z-20 mt-1 max-h-48 w-full overflow-auto overscroll-contain rounded-lg border border-slate-200 bg-white shadow-lg"
                  onMouseDown={(event) => event.stopPropagation()}
                >
                  {filteredSteelGradeOptions.map((option) => (
                    <button
                      key={option}
                      type="button"
                      role="option"
                      aria-selected={option === steelGradeInput}
                      data-active={filteredSteelGradeOptions[steelGradeActiveIndex] === option}
                      onClick={() => onSteelGradeSelect(option)}
                      onMouseEnter={() => onSteelGradePreview(filteredSteelGradeOptions.indexOf(option))}
                      className={`w-full px-3 py-2 text-left text-base transition-colors hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:bg-indigo-50 ${
                        option === steelGradeInput || filteredSteelGradeOptions[steelGradeActiveIndex] === option
                          ? "bg-indigo-50 font-medium text-indigo-700"
                          : "text-slate-700"
                      }`}
                    >
                      {option}
                    </button>
                  ))}
                  {filteredSteelGradeOptions.length === 0 && (
                    <div className="px-3 py-2 text-base text-slate-400">无匹配结果</div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <button type="button" onClick={onClear} className="rounded-lg px-4 py-2 text-base text-slate-500 transition-colors hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
            清除筛选
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-base text-slate-600 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
            >
              取消
            </button>
            <button
              type="button"
              onClick={onApply}
              className="rounded-lg bg-indigo-600 px-5 py-2 text-base font-medium text-white shadow-sm transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2"
            >
              <Search size={20} className="-mt-0.5 mr-1.5 inline h-5 w-5" aria-hidden="true" />
              筛选
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
