import {useEffect, useRef, useState} from 'react';
import renderer from 'pptx-preview/dist/pptx-preview.umd.js?raw';
import {normalizedQuote, type SourceLocator} from '../types/sourceLocations';
import {validatePptxArchive} from './pptxArchive';
import {sha256Hex} from '../utils/sha256';

// An opaque origin and CSP keep untrusted Office content away from the app.
const page = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:"><style>body{margin:0;background:#f1f5f9}#slides{width:960px;margin:auto}.citation{outline:4px solid #f59e0b;outline-offset:-4px}</style></head><body><div id="slides"></div><script>${renderer.replace(/<\/script/gi, '<\\/script')}</script><script>
let preview;
addEventListener('message', async event => {
 if(event.source !== parent) return;
 if(event.data?.type === 'pptx-init') {parent.postMessage({type:'pptx-waiting'}, '*');return;}
 if(!(event.data?.buffer instanceof ArrayBuffer) || preview) return;
 try {preview = pptxPreview.init(document.getElementById('slides'), {width:960,height:540,mode:'slide'});await preview.preview(event.data.buffer);
 const locator=event.data.locator;let verified=false;
 if(locator?.type==='slide' && locator.slide>=1 && locator.slide<=preview.slideCount) {
   preview.renderSingleSlide(locator.slide-1);
   preview.updatePagination();
   const slide=document.querySelector('.pptx-preview-slide-wrapper-'+(locator.slide-1));
   const normalize=text=>text.replace(/<[^>]+>/g,'').replace(/[\\s|*\x60#\\\\]/gu,'');
   verified=!!normalize(locator.quote) && normalize(slide?.textContent||'').includes(normalize(locator.quote));
   if(verified) slide.classList.add('citation');
 }
 parent.postMessage({type:'pptx-ready',verified}, '*');
 } catch(error) {parent.postMessage({type:'pptx-error'}, '*');}
});parent.postMessage({type:'pptx-waiting'}, '*');</script></body></html>`;

export default function PptxSourceViewer({url, title, locator}: {url: string; title: string; locator?: SourceLocator}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [error, setError] = useState(''), [loading, setLoading] = useState(true), [verified, setVerified] = useState(false);
  useEffect(() => {
    const controller = new AbortController();setError('');setLoading(true);setVerified(false);
    let delivered = false;
    const timeout = window.setTimeout(() => {controller.abort();setLoading(false);setError('预览超时，请下载原文查看');}, 60000);
    const finish = () => {clearTimeout(timeout);setLoading(false);};
    const receive = async (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === 'pptx-error') {finish();setError('幻灯片渲染失败，请下载原文查看');}
      if (event.data?.type === 'pptx-ready') {finish();setVerified(event.data.verified === true);}
      if (event.data?.type !== 'pptx-waiting' || delivered) return;
      delivered = true;
      try {
        const response = await fetch(url, {credentials: 'include', signal: controller.signal});
        if (!response.ok) throw new Error(`原文加载失败 (${response.status})`);
        const reader = response.body?.getReader();
        if (!reader) throw new Error('原文响应为空');
        const parts: Uint8Array[] = [];let size = 0;
        while (true) {
          const next = await reader.read();if (next.done) break;
          size += next.value.length;
          if (size > 50 * 1024 * 1024) {await reader.cancel();throw new Error('幻灯片超过50MB预览上限');}
          parts.push(next.value);
        }
        const bytes = new Uint8Array(size);let offset = 0;
        for (const part of parts) {bytes.set(part, offset);offset += part.length;}
        validatePptxArchive(bytes.buffer);
        if (locator) {
          const hash = await sha256Hex(bytes.buffer);
          if (hash !== locator.source_hash || !normalizedQuote(locator.quote)) throw new Error('原文件已更新或引用无效，未执行定位');
        }
        if (!controller.signal.aborted) frame.current?.contentWindow?.postMessage({buffer: bytes.buffer, locator}, '*', [bytes.buffer]);
      } catch (reason) {if (!controller.signal.aborted) {finish();setError(reason instanceof Error ? reason.message : String(reason));}}
    };
    window.addEventListener('message', receive);
    frame.current?.contentWindow?.postMessage({type: 'pptx-init'}, '*');
    return () => {controller.abort();clearTimeout(timeout);window.removeEventListener('message', receive);};
  }, [url, locator]);
  return <div className="flex h-full flex-col">
    {locator && !loading && !error && <p role="status" className="p-2 text-sm text-amber-800">{verified && locator.type === 'slide' ? `已核实并定位第 ${locator.slide} 张幻灯片` : '当前原文无法核实此引用，未执行高亮。'}</p>}
    {loading && <p role="status" className="p-2 text-sm">正在渲染幻灯片…</p>}
    {error && <p role="alert" className="p-2 text-sm text-red-600">{error} <a href={url} download={title} className="underline">下载原文</a></p>}
    <iframe ref={frame} key={`${url}:${JSON.stringify(locator)}`} title={`${title} 幻灯片预览`} sandbox="allow-scripts" srcDoc={page} onLoad={() => frame.current?.contentWindow?.postMessage({type: 'pptx-init'}, '*')} className="min-h-96 w-full flex-1 border-0"/>
  </div>;
}
