import {useEffect, useState} from "react";
import {knowledgeRequest, type ImagePipeline, type KnowledgeSettings} from "../../services/knowledgeWorkspace";
import AppSelect from "../ui/AppSelect";
import {inputClass} from "./KnowledgeSettingsForm";

type Spec = {id: ImagePipeline['mode']; label: string; description: string; defaults: ImagePipeline; fields: {name: string; label: string}[]};
export default function KnowledgeImagePipelineSettings({value, onChange}: {value: KnowledgeSettings; onChange: (value: KnowledgeSettings) => void}) {
  const [specs, setSpecs] = useState<Spec[]>([]), [error, setError] = useState("");
  const [schemaError, setSchemaError] = useState('');
  const [revision, setRevision] = useState(0);
  const pipeline = value.image_pipeline!;
  useEffect(() => {
    const controller = new AbortController();
    knowledgeRequest<{pipelines: Spec[]}>("/image-pipelines/schema", "GET", undefined, {signal: controller.signal})
      .then(result => {if (!controller.signal.aborted) {setSpecs(result.pipelines);setSchemaError('');}})
      .catch(reason => {if (!controller.signal.aborted) setSchemaError(reason instanceof Error ? reason.message : String(reason));});
    return () => controller.abort();
  }, [revision]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      if (pipeline.mode === "manual" && !pipeline.caption && !pipeline.ocr) {setError("至少启用图片描述或 OCR。 ");return;}
      knowledgeRequest("/image-pipelines/validate", "POST", {image_pipeline: pipeline}, {signal: controller.signal})
        .then(() => setError(""))
        .catch(reason => {if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason));});
    }, 250);
    return () => {window.clearTimeout(timer);controller.abort();};
  }, [pipeline]);
  const spec = specs.find(item => item.id === pipeline.mode);
  const update = (name: string, checked: boolean) => onChange({...value, image_pipeline: {...pipeline, [name]: checked}});
  const actions = value.image_actions!.ocr;
  return <div className="space-y-3 border-b border-slate-200 py-4">
    <label className="block text-sm">图片处理方案<AppSelect aria-label="图片处理方案" className="w-full" triggerClassName={inputClass} value={pipeline.mode}
      onChange={v => {const selected = specs.find(item => item.id === v);if (selected) onChange({...value, image_pipeline: {...selected.defaults}});}}
      options={specs.length ? specs.map(item => ({ value: item.id, label: item.label })) : [{ value: pipeline.mode, label: "加载处理方案…" }]} /></label>
    {spec && <p className="text-xs text-slate-500">{spec.description}</p>}
    {spec?.fields.map(field => <label className="flex items-center justify-between gap-4 text-sm" key={field.name}>{field.label}<input type="checkbox" aria-label={field.label}
      checked={Boolean((pipeline as unknown as Record<string, unknown>)[field.name])} onChange={event => update(field.name, event.target.checked)}/></label>)}
    {pipeline.mode === "smartocr" && <fieldset className="space-y-2 rounded border p-3"><legend className="px-1 text-sm">满足任一条件时执行 OCR</legend>
      {[['contain.text', 'block', '包含大段文字'], ['contain.text', 'sparse', '包含少量文字'], ['contain.text', 'none', '不包含文字'], ['contain.data_visual', 'true', '包含数据图形'], ['contain.data_visual', 'false', '不包含数据图形']].map(([prop, is, label]) =>
        <label key={prop + is} className="flex gap-2 text-sm"><input type="checkbox" checked={actions.on.some(rule => rule.prop === prop && rule.is === is)} onChange={event => onChange({...value, image_actions: {ocr: {...actions, on: event.target.checked ? [...actions.on, {prop, is}] : actions.on.filter(rule => rule.prop !== prop || rule.is !== is)}}})}/>{label}</label>)}
      <label className="flex gap-2 text-sm"><input aria-label="未观察到属性时执行OCR" type="checkbox" checked={actions.on_unobserved} onChange={event => onChange({...value, image_actions: {ocr: {...actions, on_unobserved: event.target.checked}}})}/>未观察到完整属性时执行 OCR</label>
    </fieldset>}
    {schemaError && <p role="alert" className="text-sm text-red-600">{schemaError}<button type="button" className="ml-2 underline" onClick={() => setRevision(value => value + 1)}>重新加载方案</button></p>}
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
  </div>;
}
