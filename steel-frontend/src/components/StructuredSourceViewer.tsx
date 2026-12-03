import { useEffect, useMemo, useRef, useState } from "react";
import { normalizedQuote, sameSourcePosition, sourceLocationLabel, quoteRange, type OriginalDocument, type SourceLocator } from "../types/sourceLocations";
import KnowledgeContent from './knowledge/KnowledgeContent';
import AppSelect from './ui/AppSelect';

export default function StructuredSourceViewer({ url, document, locator }: { url: string; document: OriginalDocument; locator?: SourceLocator }) {
  const target = useMemo(() => locator ? document.blocks.findIndex(block => sameSourcePosition(locator, block.locator) && normalizedQuote(block.locator.quote).includes(normalizedQuote(locator.quote))) : -1, [document, locator]);
  const [index, setIndex] = useState(0);
  const [view, setView] = useState<'read' | 'position' | 'code'>(locator ? 'position' : 'read');
  const [chapter, setChapter] = useState(0);
  const reading = document.reading;
  const readingBody = reading?.sections[chapter]?.content || reading?.content || '';
  const fence = '`'.repeat(Array.from(readingBody.matchAll(/`+/g)).reduce((size, match) => Math.max(size, match[0].length + 1), 3));
  const readingContent = view === 'code' && reading?.kind !== 'json' ? `${fence}${reading?.kind === 'html' ? 'html' : 'markdown'}\n${readingBody}\n${fence}` : readingBody;
  useEffect(() => {setChapter(locator?.type === 'section' ? Math.max(0, locator.section - 1) : 0);setView(locator ? 'position' : 'read');}, [url, locator]);
  const imageUrl = (src?: string) => {
    if (!src || /^(?:https?:|data:|blob:)/i.test(src)) return src;
    const resource = src.startsWith('/__source_resource__/');
    const target = new URL(url, window.location.href);
    target.pathname = target.pathname.replace(/\/raw$/, resource ? '/source-resource' : '/image');
    target.searchParams.set('source_hash', document.source_hash);
    target.searchParams.set('path', resource ? src.slice('/__source_resource__/'.length) : src);
    return target.toString();
  };
  const media = useRef<HTMLMediaElement>(null);
  const active = useRef<HTMLElement>(null);
  const isVideo = /\.(mp4|mov|webm|mkv|avi|mpeg|mpg)$/i.test(document.filename);
  const isAudio = /\.(mp3|wav|m4a|flac|ogg)$/i.test(document.filename);
  useEffect(() => {
    setIndex(Math.max(0, target));
    if (locator?.type === "time" && media.current) media.current.currentTime = locator.start_ms / 1000;
  }, [target, locator]);
  useEffect(() => { active.current?.scrollIntoView({ block: "center", behavior: "smooth" }); }, [index]);
  const seek = () => {
    if (locator?.type === "time" && media.current) media.current.currentTime = locator.start_ms / 1000;
  };
  const block = document.blocks[index];
  const position = block?.locator;
  const range = index === target && locator && block ? quoteRange(block.locator.quote, locator.quote) : null;
  const options = document.blocks.slice(Math.max(0, index - 50), index + 51);
  return <div className="h-full overflow-auto bg-slate-50 p-4 text-slate-800">
    {reading && <nav aria-label="原文阅读视图" className="mb-3 flex flex-wrap gap-3 text-sm">{([['read', '完整阅读'], ['position', '定位原文'], ['code', '查看源码']] as const).map(([value, label]) => <button type="button" key={value} aria-pressed={view === value} className={view === value ? 'font-semibold text-emerald-700 underline' : ''} onClick={() => setView(value)}>{label}</button>)}</nav>}
    {reading && view !== 'position' && <>
      {reading.kind === 'epub' && <nav aria-label="电子书章节" className="mb-4 flex items-center gap-3 text-sm"><button type="button" disabled={!chapter} onClick={() => setChapter(value => value - 1)}>上一章</button><AppSelect aria-label="电子书目录" className="min-w-0 flex-1" triggerClassName="rounded border p-1" value={String(chapter)} onChange={v => setChapter(Number(v))} options={reading.sections.map((section, index) => ({ value: String(index), label: section.title }))} /><button type="button" disabled={chapter + 1 >= reading.sections.length} onClick={() => setChapter(value => value + 1)}>下一章</button></nav>}
      <article aria-label="完整原文" className="space-y-3 rounded border bg-white p-5 text-sm leading-7">
        <KnowledgeContent content={readingContent} components={{img: ({src, alt}) => <img src={imageUrl(src)} alt={alt || ''} loading="lazy" referrerPolicy="no-referrer" className="my-3 max-w-full rounded border"/>, h1: ({children}) => <h1 className="my-4 text-2xl font-semibold">{children}</h1>, h2: ({children}) => <h2 className="my-3 text-xl font-semibold">{children}</h2>, h3: ({children}) => <h3 className="my-3 text-lg font-semibold">{children}</h3>, ul: ({children}) => <ul className="list-disc pl-6">{children}</ul>, ol: ({children}) => <ol className="list-decimal pl-6">{children}</ol>}}/>
      </article>
    </>}
    <div hidden={Boolean(reading && view !== 'position')}>
    {isVideo ? <video ref={media as React.RefObject<HTMLVideoElement>} src={url} controls onLoadedMetadata={seek} className="mb-4 max-h-80 w-full"/> : isAudio ? <audio ref={media as React.RefObject<HTMLAudioElement>} src={url} controls onLoadedMetadata={seek} className="mb-4 w-full"/> : null}
    {locator && target < 0 && <p role="alert" className="mb-3 text-sm text-amber-800">当前原文无法核实此引用位置，未执行高亮。</p>}
    {document.blocks.length > 1 && <nav aria-label="原文段落" className="mb-4 flex items-center gap-3 text-sm"><button type="button" disabled={index === 0} onClick={() => setIndex(value => value - 1)}>上一段</button><AppSelect aria-label="原文位置" className="min-w-0 max-w-full flex-1" triggerClassName="rounded border p-1" value={String(index)} onChange={v => setIndex(Number(v))} options={options.map((item, i) => ({ value: String(Math.max(0, index - 50) + i), label: sourceLocationLabel(item.locator) }))} /><button type="button" disabled={index + 1 >= document.blocks.length} onClick={() => setIndex(value => value + 1)}>下一段</button><span>{index + 1} / {document.blocks.length}</span></nav>}
    {block ? <section ref={active} className={`rounded border bg-white p-4 ${index === target ? "border-amber-400 ring-2 ring-amber-200" : "border-slate-200"}`} aria-label={sourceLocationLabel(block.locator)}>
      <h3 className="mb-3 text-xs text-slate-500">{sourceLocationLabel(block.locator)}</h3>
      {position?.type === "sheet" ? <div className="overflow-auto"><table className="w-full border-collapse text-sm"><tbody>{document.blocks.filter(item => item.locator.type === "sheet" && item.locator.sheet === position.sheet && (item.locator.row_start === 1 || Math.abs(item.locator.row_start - position.row_start) <= 10)).map((row, i) => <tr key={i} className={row === block ? "bg-amber-100" : ""}><th className="border px-2 text-slate-500">{row.locator.type === "sheet" ? row.locator.row_start : ""}</th>{row.cells?.map((cell, col) => <td key={col} className="whitespace-pre-wrap border p-2">{cell}</td>)}</tr>)}</tbody></table></div>
        : <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-7">{range ? <>{block.locator.quote.slice(0, range[0])}<mark className="bg-amber-200">{block.locator.quote.slice(...range)}</mark>{block.locator.quote.slice(range[1])}</> : block.locator.quote}</pre>}
      {position?.type === "time" && <button type="button" className="mt-3 text-sm text-emerald-700 underline" onClick={() => { if (media.current) { media.current.currentTime = position.start_ms / 1000; void media.current.play(); } }}>从此处播放</button>}
    </section> : !isAudio && !isVideo ? <p className="text-sm text-slate-500">此文件没有可显示的文本结构。</p> : null}
    </div>
  </div>;
}
