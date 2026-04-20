"use client";

import { useEffect, useState } from "react";
import { api, type AdminTask } from "@/lib/api";

const STATUS_STYLE: Record<string, string> = {
  succeeded: "bg-green-900 text-green-300",
  failed: "bg-red-900 text-red-300",
  content_policy_violation: "bg-red-900 text-red-400",
  credit_insufficient: "bg-orange-900 text-orange-300",
  generating: "bg-blue-900 text-blue-300",
  submitting: "bg-indigo-900 text-indigo-300",
  queued: "bg-yellow-900 text-yellow-300",
  pending: "bg-gray-800 text-gray-400",
  cancelled: "bg-gray-800 text-gray-500",
};

const STATUS_FILTERS = ["", "queued", "generating", "failed", "succeeded", "content_policy_violation"];

export default function AdminTasksPage() {
  const [tasks, setTasks] = useState<AdminTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [polling, setPolling] = useState(false);

  function load(status = statusFilter) {
    setLoading(true);
    setError(null);
    api.listAllTasks(status || undefined, 100)
      .then((data) => setTasks(data))
      .catch((e) => setError(e instanceof Error ? e.message : "加载失败"))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    let cancelled = false;
    api.listAllTasks(undefined, 100)
      .then((data) => { if (!cancelled) setTasks(data); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : "加载失败"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  async function handleTriggerPoll() {
    setPolling(true);
    try {
      await api.triggerPoll();
      setTimeout(() => load(), 3000);
    } finally {
      setPolling(false);
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-white">任务监控</h1>
        <div className="flex gap-3">
          <button
            onClick={handleTriggerPoll}
            disabled={polling}
            className="px-3 py-2 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 text-gray-300 text-sm rounded-lg transition-colors"
          >
            {polling ? "轮询中..." : "触发轮询"}
          </button>
          <button
            onClick={() => load()}
            disabled={loading}
            className="px-3 py-2 bg-indigo-700 hover:bg-indigo-600 disabled:opacity-50 text-white text-sm rounded-lg transition-colors"
          >
            刷新
          </button>
        </div>
      </div>

      <div className="flex gap-2 mb-4 flex-wrap">
        {STATUS_FILTERS.map((s) => (
          <button
            key={s || "all"}
            onClick={() => { setStatusFilter(s); load(s); }}
            className={`px-3 py-1.5 rounded-lg text-xs transition-colors ${
              statusFilter === s
                ? "bg-indigo-700 text-white"
                : "bg-gray-800 text-gray-400 hover:text-gray-200"
            }`}
          >
            {s || "全部"}
          </button>
        ))}
      </div>

      {error && <div className="mb-4 text-red-400 text-sm">{error}</div>}

      <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
        {loading ? (
          <p className="px-4 py-8 text-center text-gray-500 text-sm">加载中...</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-gray-500 text-xs border-b border-gray-800">
                <th className="px-4 py-3">类型</th>
                <th className="px-4 py-3">状态</th>
                <th className="px-4 py-3 w-24">积分</th>
                <th className="px-4 py-3">提供方</th>
                <th className="px-4 py-3">错误信息</th>
                <th className="px-4 py-3 w-32">任务ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-900">
              {tasks.map((t) => (
                <tr key={t.id} className="text-gray-300">
                  <td className="px-4 py-3 font-mono text-xs text-gray-400">{t.task_type}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-xs ${STATUS_STYLE[t.status] ?? STATUS_STYLE.pending}`}>
                      {t.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-500">{t.credit_cost}</td>
                  <td className="px-4 py-3 text-gray-500">{t.api_provider}</td>
                  <td className="px-4 py-3 text-red-400 text-xs max-w-xs truncate">
                    {t.error_message ?? "—"}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-600 truncate">
                    {t.api_task_id ?? t.id.slice(0, 8)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!loading && tasks.length === 0 && (
          <p className="px-4 py-8 text-center text-gray-600 text-sm">暂无任务记录</p>
        )}
      </div>

      {!loading && tasks.length > 0 && (
        <div className="mt-4 p-4 bg-gray-900 border border-gray-800 rounded-xl">
          <h3 className="text-gray-400 text-sm font-medium mb-3">积分消耗汇总</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm mb-3">
            {[
              { label: "总计", value: tasks.reduce((s, t) => s + t.credit_cost, 0) },
              { label: "图片生成", value: tasks.filter((t) => t.task_type.startsWith("image")).reduce((s, t) => s + t.credit_cost, 0) },
              { label: "视频生成", value: tasks.filter((t) => t.task_type.startsWith("video")).reduce((s, t) => s + t.credit_cost, 0) },
              { label: "失败任务", value: tasks.filter((t) => ["failed", "content_policy_violation", "credit_insufficient"].includes(t.status)).reduce((s, t) => s + t.credit_cost, 0) },
            ].map(({ label, value }) => (
              <div key={label} className="bg-gray-800 rounded-lg px-3 py-2">
                <div className="text-gray-500 text-xs">{label}</div>
                <div className="text-white font-mono text-lg">{value}</div>
              </div>
            ))}
          </div>
          <div className="text-gray-600 text-xs">
            成功: {tasks.filter((t) => t.status === "succeeded").length} ·
            失败: {tasks.filter((t) => ["failed", "content_policy_violation", "credit_insufficient"].includes(t.status)).length} ·
            进行中: {tasks.filter((t) => ["queued", "submitting", "generating"].includes(t.status)).length} ·
            共 {tasks.length} 条（最多100条）
          </div>
        </div>
      )}
      {!loading && tasks.length === 0 && (
        <p className="mt-3 text-gray-600 text-xs">共 0 条记录</p>
      )}
    </div>
  );
}
