import {useEffect, useState} from 'react';
import RawDocumentViewer from '../RawDocumentViewer';
import {knowledgeRequest} from '../../services/knowledgeWorkspace';
import type {OriginalDocument} from '../../types/sourceLocations';
import useKnowledgeRawUrl from './useKnowledgeRawUrl';

export default function KnowledgeOriginalPreview({url, title, path}: {url: string; title: string; path: string}) {
  const [source, setSource] = useState<OriginalDocument>(), [error, setError] = useState('');
  const raw = useKnowledgeRawUrl(url);
  const native = /\.(pdf|docx|xlsx|xls|csv|png|jpe?g|gif|webp|bmp|svg|tiff?|pptx)$/i.test(title);
  useEffect(() => {
    if (native) return;
    const controller = new AbortController();setSource(undefined);setError('');
    knowledgeRequest<OriginalDocument>(`${path}/source-preview`, 'GET', undefined, {signal: controller.signal}).then(value => {if (!controller.signal.aborted) setSource(value);})
      .catch(reason => {if (!controller.signal.aborted) setError(reason.message);});
    return () => controller.abort();
  }, [path, native]);
  if (raw.error) return <p role="alert" className="p-4 text-sm text-red-600">{raw.error}</p>;
  if (!raw.url) return <p role="status" className="p-4 text-sm">正在读取原文…</p>;
  if (!native && error) return <p role="alert" className="p-4 text-sm text-red-600">{error}<a className="ml-3 underline" href={raw.url} download={title}>下载原文</a></p>;
  if (!native && !source) return <p role="status" className="p-4 text-sm">正在读取原文结构…</p>;
  return <RawDocumentViewer url={raw.url} title={title} sourceDocument={source}/>;
}
