"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { api, type GateResult, type GateIssue } from "@/lib/api";

type GateType = "gate0" | "gate1" | "gate2" | "gate3";

const GATE_META: Record<GateType, { label: string; desc: string }> = {
  gate0: { label: "Gate 0", desc: "剧本 & 台词检查" },
  gate1: { label: "Gate 1", desc: "素材完整性" },
  gate2: { label: "Gate 2", desc: "视频提示词合规" },
  gate3: { label: "Gate 3", desc: "时间线 & 交付就绪" },
};

const GATE_ORDER: GateType[] = ["gate0", "gate1", "gate2", "gate3"];

function IssueRow({ issue }: { issue: GateIssue }) {
  return (
    <div className={`flex items-start gap-3 px-3 py-2 rounded text-sm ${
      issue.level === "blocker"
        ? "bg-red-950 border border-red-900"
        : "bg-yellow-950 border border-yellow-900"
    }`}>
      <span className={`shrink-0 font-mono text-xs px-1.5 py-0.5 rounded mt-0.5 ${
        issue.level === "blocker"
          ? "bg-red-800 text-red-200"
          : "bg-yellow-800 text-yellow-200"
      }`}>
        {issue.rule}
      </span>
      <span className={issue.level === "blocker" ? "text-red-200" : "text-yellow-200"}>
        {issue.message}
      </span>
    </div>
  );
}

function GateCard({
  gateType,
  result,
  running,
  onRun,
}: {
  gateType: GateType;
  result: GateResult | undefined;
  running: boolean;
  onRun: (g: GateType) => void;
}) {
  const meta = GATE_META[gateType];
  const blockers = result?.issues.filter((i) => i.level === "blocker") ?? [];
  const warnings = result?.issues.filter((i) => i.level === "warning") ?? [];

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-3">
          <div className={`w-2.5 h-2.5 rounded-full ${
            !result ? "bg-gray-700" :
            result.passed ? "bg-green-500" : "bg-red-500"
          }`} />
          <div>
            <span className="text-white font-semibold">{meta.label}</span>
            <span className="text-gray-500 text-sm ml-2">{meta.desc}</span>
          </div>
        </div>
        <button
          onClick={() => onRun(gateType)}
          disabled={running}
          className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm rounded-lg transition-colors"
        >
          {running ? "运行中..." : "运行"}
        </button>
      </div>

      {result && (
        <>
          <div className="flex gap-4 text-xs text-gray-500 mb-3">
            <span className={result.passed ? "text-green-400" : "text-red-400"}>
              {result.passed ? "通过" : "未通过"}
            </span>
            {blockers.length > 0 && (
              <span className="text-red-400">{blockers.length} 个阻断</span>
            )}
            {warnings.length > 0 && (
              <span className="text-yellow-400">{warnings.length} 个警告</span>
            )}
            {result.issues.length === 0 && (
              <span className="text-gray-600">无问题</span>
            )}
          </div>

          {result.issues.length > 0 && (
            <div className="space-y-1.5">
              {blockers.map((issue, i) => (
                <IssueRow key={`b-${i}`} issue={issue} />
              ))}
              {warnings.map((issue, i) => (
                <IssueRow key={`w-${i}`} issue={issue} />
              ))}
            </div>
          )}
        </>
      )}

      {!result && (
        <p className="text-gray-600 text-sm">尚未运行</p>
      )}
    </div>
  );
}

export default function GatesPage() {
  const { projectId, episodeId } = useParams<{ projectId: string; episodeId: string }>();
  const [results, setResults] = useState<Record<GateType, GateResult | undefined>>({
    gate0: undefined, gate1: undefined, gate2: undefined, gate3: undefined,
  });
  const [running, setRunning] = useState<Record<GateType, boolean>>({
    gate0: false, gate1: false, gate2: false, gate3: false,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.getGateResults(episodeId)
      .then((all) => {
        if (cancelled) return;
        // Keep only the latest result per gate type (API returns newest-first per type)
        const latest: Record<GateType, GateResult | undefined> = {
          gate0: undefined, gate1: undefined, gate2: undefined, gate3: undefined,
        };
        for (const r of all) {
          const g = r.gate_type as GateType;
          if (!latest[g]) latest[g] = r;
        }
        setResults(latest);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "加载失败");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [episodeId]);

  // Returns the GateResult on success, null on error.
  async function handleRun(gate: GateType): Promise<GateResult | null> {
    setRunning((prev) => ({ ...prev, [gate]: true }));
    setError(null);
    try {
      const result = await api.runGate(episodeId, gate);
      setResults((prev) => ({ ...prev, [gate]: result }));
      return result;
    } catch (e) {
      setError(e instanceof Error ? e.message : "运行失败");
      return null;
    } finally {
      setRunning((prev) => ({ ...prev, [gate]: false }));
    }
  }

  // Run all gates sequentially. Each gate always runs regardless of previous results
  // because Gate results are informational (backend spec). The button is labelled
  // "刷新全部检查" to make this clear — it is not a sequential approval flow.
  async function handleRefreshAll() {
    for (const gate of GATE_ORDER) {
      await handleRun(gate);
    }
  }

  const allPassed = GATE_ORDER.every((g) => results[g]?.passed);
  const anyResult = GATE_ORDER.some((g) => results[g] !== undefined);
  const anyRunning = Object.values(running).some(Boolean);

  if (loading) return <div className="text-gray-400">加载中...</div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <Link
            href={`/projects/${projectId}/episodes/${episodeId}`}
            className="text-gray-500 hover:text-gray-300 text-sm transition-colors"
          >
            ← 集数概览
          </Link>
          <h1 className="text-2xl font-bold text-white mt-2">Gate 检查</h1>
          <p className="text-gray-500 text-sm mt-1">
            Gate 结果仅供参考，不自动阻断操作。Gate3 通过后方可交付。
          </p>
        </div>
        <div className="flex items-center gap-3">
          {anyResult && (
            <div className={`px-3 py-1.5 rounded-lg text-sm font-medium ${
              allPassed ? "bg-green-900 text-green-300" : "bg-red-900 text-red-300"
            }`}>
              {allPassed ? "全部通过" : "存在未通过"}
            </div>
          )}
          <button
            onClick={handleRefreshAll}
            disabled={anyRunning}
            className="px-4 py-2 bg-indigo-700 hover:bg-indigo-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm rounded-lg transition-colors"
          >
            {anyRunning ? "运行中..." : "刷新全部检查"}
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 px-4 py-3 bg-red-950 border border-red-800 rounded-lg text-red-300 text-sm">
          {error}
        </div>
      )}

      <div className="space-y-4">
        {GATE_ORDER.map((gate) => (
          <GateCard
            key={gate}
            gateType={gate}
            result={results[gate]}
            running={running[gate]}
            onRun={handleRun}
          />
        ))}
      </div>
    </div>
  );
}
