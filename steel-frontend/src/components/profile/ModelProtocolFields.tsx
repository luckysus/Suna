import type {ModelDraft} from '../../types/knowledgeModels';
import AppSelect from '../ui/AppSelect';
import {defaultAsrOptions, defaultRerankLimits} from '../../types/knowledgeModels';

export default function ModelProtocolFields({draft, update}: {draft: ModelDraft; update: (value: Partial<ModelDraft>) => void}) {
  const protocols: Record<string, [ModelDraft['input_format'], string][]> = {
    embedding: [['text','纯文本'],['jina','Jina 图文'],['vllm','vLLM 图文'],['dashscope','百炼图文'],['ark','方舟图文'],['gemini','Gemini 图文']],
    reranker: [['text','通用文本'],['jina','Jina 图文'],['nvidia','NVIDIA 图文'],['dashscope','百炼'],['tencent_lke','腾讯 LKE'],['volcengine','火山知识库']],
    vision: [['text','OpenAI 视觉'],['anthropic','Anthropic 原生视觉'],['gemini','Gemini 原生视觉']],
    asr: [['text','音频转写'],['chat_audio','Chat Audio']],
  };
  const limits = draft.rerank_limits || defaultRerankLimits(), asr = draft.asr_options || defaultAsrOptions();
  const control = 'mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-normal';
  const signed = ['tencent_lke','volcengine'].includes(draft.input_format);
  return <div className="space-y-4">
    {draft.kind !== 'chat' && <label className="block text-sm font-semibold">输入协议<AppSelect aria-label="输入协议" className="w-full" triggerClassName={control} value={draft.input_format} onChange={v => {
      const input_format = v as ModelDraft['input_format'];
      update({input_format, region: '', secret_key: '', ...(draft.kind === 'asr' ? {asr_options: {...asr, language_param: input_format === 'chat_audio' ? 'asr_options' : 'form'}} : {})});
    }} options={protocols[draft.kind].map(([value, label]) => ({ value, label }))} /></label>}
    {signed && <><label className="block text-sm">签名区域<input aria-label="签名区域" className={control} value={draft.region} onChange={event => update({region: event.target.value})}/></label><label className="block text-sm">Secret Key<input aria-label="Secret Key" type="password" autoComplete="new-password" className={control} value={draft.secret_key} placeholder="留空保留已有密钥" onChange={event => update({secret_key: event.target.value})}/></label></>}
    {draft.kind === 'vision' && <label className="block text-sm">思考协议<AppSelect aria-label="思考协议" className="w-full" triggerClassName={control} value={draft.thinking_format} onChange={v => update({thinking_format: v as ModelDraft['thinking_format']})} options={[['none','无'],['enable_thinking','enable_thinking'],['thinking','thinking'],['reasoning_effort','reasoning_effort']].map(([value,label]) => ({ value, label }))} /></label>}
    {draft.kind === 'reranker' && <fieldset className="space-y-2"><legend className="text-sm font-semibold">重排输入限制</legend>{([
      ['max_query_chars','查询字符上限',1,100000],['max_document_chars','单篇字符上限',1,1000000],['max_total_chars','每批字符上限',2,10000000],['max_documents','每批文档数',1,1000],['concurrency','并发批次',1,4],
    ] as const).map(([key,label,min,max]) => <label key={key} className="block text-sm">{label}<input aria-label={label} type="number" min={min} max={max} required className={control} value={limits[key]} onChange={event => update({rerank_limits: {...limits,[key]: Number(event.target.value)}})}/></label>)}</fieldset>}
    {draft.kind === 'asr' && <fieldset className="space-y-2"><legend className="text-sm font-semibold">语音输入限制</legend>{([
      ['max_file_bytes','文件字节上限',1024,536870912],['max_encoded_bytes','编码字节上限',1024,734003200],['timeout_seconds','超时秒数',1,1800],
    ] as const).map(([key,label,min,max]) => <label key={key} className="block text-sm">{label}<input aria-label={label} type="number" min={min} max={max} required className={control} value={asr[key]} onChange={event => update({asr_options: {...asr,[key]: Number(event.target.value)}})}/></label>)}
      <label className="block text-sm">允许格式<input aria-label="允许格式" className={control} value={asr.formats.join(',')} onChange={event => update({asr_options: {...asr,formats: event.target.value.split(',').map(value => value.trim().toLowerCase())}})}/></label>
      <label className="block text-sm">响应格式<AppSelect aria-label="响应格式" className="w-full" triggerClassName={control} value={asr.response_format} onChange={v => update({asr_options: {...asr,response_format: v as typeof asr.response_format}})} options={['json','verbose_json','text'].map(value => ({ value, label: value }))} /></label>
      <label className="block text-sm">语言参数<AppSelect aria-label="语言参数" className="w-full" triggerClassName={control} value={asr.language_param} onChange={v => update({asr_options: {...asr,language_param: v as typeof asr.language_param}})} options={(draft.input_format === 'chat_audio' ? ['asr_options','none'] : ['form','header','none']).map(value => ({ value, label: value }))} /></label>
    </fieldset>}
  </div>;
}
