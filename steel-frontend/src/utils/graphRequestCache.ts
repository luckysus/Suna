/**
 * 图谱请求治理：同参数请求去重、短期内存缓存、过期请求用 AbortController 取消。
 * 纯 TypeScript，不依赖 React，也不引入任何第三方依赖。
 */
export type GraphRequestRunner = {
  /** 以 key（通常是完整请求路径）去重；命中新鲜缓存直接返回，不发请求。 */
  run: <T>(key: string, factory: (signal: AbortSignal) => Promise<T>) => Promise<T>;
  /** 取消全部在途请求（切换查询参数、组件卸载时调用）。 */
  abortPending: () => void;
  /** 丢弃缓存并取消在途请求；传前缀时只作用于匹配的 key。 */
  invalidate: (prefix?: string) => void;
};

type CacheEntry = {
  at: number;
  value?: unknown;
  resolved: boolean;
  promise?: Promise<unknown>;
  controller?: AbortController;
};

export const isAbortError = (error: unknown) =>
  (typeof DOMException !== "undefined" && error instanceof DOMException && error.name === "AbortError") ||
  (error instanceof Error && error.name === "AbortError");

export const requestMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export function createGraphRequestRunner({ttlMs = 30_000, maxEntries = 64} = {}): GraphRequestRunner {
  const entries = new Map<string, CacheEntry>();

  const prune = () => {
    const now = Date.now();
    for (const [key, entry] of [...entries]) {
      if (entry.resolved && entry.at + ttlMs < now) entries.delete(key);
    }
    while (entries.size > maxEntries) {
      let oldestKey: string | null = null;
      let oldestAt = Number.POSITIVE_INFINITY;
      for (const [key, entry] of entries) {
        if (entry.resolved && entry.at < oldestAt) {
          oldestAt = entry.at;
          oldestKey = key;
        }
      }
      if (oldestKey === null) break;
      entries.delete(oldestKey);
    }
  };

  return {
    run<T>(key: string, factory: (signal: AbortSignal) => Promise<T>): Promise<T> {
      prune();
      const existing = entries.get(key);
      if (existing?.promise) return existing.promise as Promise<T>;
      if (existing?.resolved && existing.at + ttlMs >= Date.now()) {
        return Promise.resolve(existing.value as T);
      }
      const controller = new AbortController();
      const promise = factory(controller.signal).then(
        value => {
          entries.set(key, {at: Date.now(), value, resolved: true});
          return value;
        },
        error => {
          if (entries.get(key)?.promise === promise) entries.delete(key);
          throw error;
        },
      );
      entries.set(key, {at: Date.now(), resolved: false, promise, controller});
      return promise;
    },
    abortPending() {
      for (const [key, entry] of [...entries]) {
        if (!entry.resolved) {
          entry.controller?.abort();
          entries.delete(key);
        }
      }
    },
    invalidate(prefix?: string) {
      for (const [key, entry] of [...entries]) {
        if (prefix && !key.startsWith(prefix)) continue;
        entry.controller?.abort();
        entries.delete(key);
      }
    },
  };
}
