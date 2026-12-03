import { verificationScope } from "../../utils/verificationScope";

export default function VerificationScope({ dimensions }: { dimensions?: Record<string, string> }) {
  if (!dimensions || !Object.keys(dimensions).length) return null;
  const scope = verificationScope(dimensions);
  return <div data-agent-verification-scope className="mb-3 rounded-lg border border-gray-200 bg-gray-50/60 px-3 py-2 text-xs leading-5 text-gray-600">
    <p className="font-medium text-gray-700">本任务的检查范围</p>
    {scope.passed.length > 0 && <p>已通过：{scope.passed.join("、")}</p>}
    {scope.failed.length > 0 && <p className="text-amber-800">未通过：{scope.failed.join("、")}</p>}
    {scope.notEvaluated.length > 0 && <p>未评估：{scope.notEvaluated.join("、")}</p>}
  </div>;
}
