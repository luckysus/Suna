/** XHR exposes upload byte progress, which fetch does not provide in browsers. */
export function uploadBinary(url: string, content: Blob | ArrayBuffer, {signal, onBytes, headers = {}}: {
  signal?: AbortSignal; onBytes?: (loaded: number) => void; headers?: Record<string, string>;
}): Promise<Response> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {reject(new DOMException("上传已取消", "AbortError"));return;}
    const request = new XMLHttpRequest();
    const abort = () => request.abort();
    const cleanup = () => signal?.removeEventListener("abort", abort);
    request.open("PUT", url);request.withCredentials = true;
    Object.entries(headers).forEach(([key, value]) => request.setRequestHeader(key, value));
    request.upload.onprogress = event => onBytes?.(event.loaded);
    request.onload = () => {cleanup();resolve(new Response(request.responseText, {status: request.status, statusText: request.statusText}));};
    request.onerror = () => {cleanup();reject(new Error("上传网络中断，请检查网络后重试"));};
    request.onabort = () => {cleanup();reject(new DOMException("上传已取消", "AbortError"));};
    signal?.addEventListener("abort", abort, {once: true});
    request.send(content);
  });
}
