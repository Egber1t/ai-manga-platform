"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { api, type Asset, type Segment } from "@/lib/api";

const STATUS_STYLE: Record<string, string> = {
  succeeded: "bg-green-900 text-green-300",
  failed: "bg-red-900 text-red-300",
  generating: "bg-blue-900 text-blue-300 animate-pulse",
  submitting: "bg-indigo-900 text-indigo-300 animate-pulse",
  queued: "bg-yellow-900 text-yellow-300",
  pending: "bg-gray-800 text-gray-500",
};

// ── Segment row ──────────────────────────────────────────────────────────

function SegmentRow({
  seg,
  selectedAssets,
  onRefresh,
}: {
  seg: Segment;
  selectedAssets: Asset[];
  onRefresh: (updated: Segment) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [prompt, setPrompt] = useState(seg.video_prompt ?? "");
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isActive = ["queued", "submitting", "generating"].includes(seg.video_status);
  const isDone = seg.video_status === "succeeded";

  async function handleRefreshStatus() {
    try {
      const updated = await api.getSegment(seg.id);
      onRefresh(updated);
    } catch { /* ignore */ }
  }

  async function handleSavePrompt() {
    setSavingPrompt(true);
    setError(null);
    try {
      const updated = await api.updatePrompt(seg.id, prompt);
      onRefresh(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSavingPrompt(false);
    }
  }

  async function handleGenerate(regen = false) {
    if (!seg.video_prompt && !prompt) {
      setError("请先填写视频提示词");
      return;
    }
    setGenerating(true);
    setError(null);
    if (prompt !== seg.video_prompt) {
      try {
        await api.updatePrompt(seg.id, prompt);
      } catch (e) {
        setError(e instanceof Error ? e.message : "保存提示词失败");
        setGenerating(false);
        return;
      }
    }
    try {
      const assetIds = selectedAssets.map((a) => a.id);
      if (regen) {
        await api.regenerateVideo(seg.id, assetIds);
      } else {
        await api.generateVideo(seg.id, assetIds);
      }
      const updated = await api.getSegment(seg.id);
      onRefresh(updated);
      setExpanded(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "提交失败");
    } finally {
      setGenerating(false);
    }
  }

  return (
    <>
      <tr
        className="border-b border-gray-900 text-gray-300 text-sm cursor-pointer hover:bg-gray-900/50"
        onClick={() => setExpanded((v) => !v)}
      >
        <td className="px-4 py-3 font-mono text-gray-500 text-xs w-10">{seg.seg_number}</td>
        <td className="px-4 py-3">{seg.seg_name}</td>
        <td className="px-4 py-3 text-gray-500">{seg.duration}s</td>
        <td className="px-4 py-3">
          <span className={`px-2 py-0.5 rounded text-xs ${STATUS_STYLE[seg.video_status] ?? STATUS_STYLE.pending}`}>
            {seg.video_status}
          </span>
        </td>
        <td className="px-4 py-3">
          {seg.video_url ? (
            <div className="flex gap-2" onClick={(e) => e.stopPropagation()}>
              <a href={seg.video_url} target="_blank" rel="noopener noreferrer"
                className="text-indigo-400 hover:text-indigo-300 text-xs">
                预览↗
              </a>
              <a href={seg.video_url} download
                className="text-green-400 hover:text-green-300 text-xs">
                下载
              </a>
            </div>
          ) : (
            <span className="text-gray-700 text-xs">—</span>
          )}
        </td>
        <td className="px-4 py-3 text-gray-600 text-xs">{expanded ? "▲" : "▼"}</td>
      </tr>

      {expanded && (
        <tr className="border-b border-gray-800 bg-gray-950">
          <td colSpan={6} className="px-4 py-4">
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-gray-500 mb-1">视频提示词</label>
                <textarea
                  rows={4}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="填写 Seedance 视频提示词，三段式结构：场景环境 + 动作 + 镜头语言"
                  className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white text-sm resize-none focus:outline-none focus:border-indigo-500"
                />
              </div>

              {selectedAssets.length > 0 ? (
                <div>
                  <p className="text-xs text-gray-500 mb-1">
                    将使用以下已选素材作为参考图（{selectedAssets.length} 张）：
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {selectedAssets.map((a, idx) => (
                      <span key={a.id} className="px-2 py-0.5 bg-gray-800 text-gray-400 text-xs rounded">
                        @参考图{idx + 1} {a.suggested_filename ?? a.id.slice(0, 8)}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-yellow-600">
                  本分段没有匹配的已选素材，请先在素材工作台选择角色/场景图。
                </p>
              )}

              {error && <p className="text-red-400 text-xs">{error}</p>}

              <div className="flex gap-2 flex-wrap">
                <button
                  onClick={handleSavePrompt}
                  disabled={savingPrompt || prompt === seg.video_prompt}
                  className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 disabled:opacity-40 text-gray-200 text-xs rounded-lg transition-colors"
                >
                  {savingPrompt ? "保存中..." : "保存提示词"}
                </button>
                {!isDone && (
                  <button
                    onClick={() => handleGenerate(false)}
                    disabled={generating || isActive || selectedAssets.length === 0}
                    className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-600 disabled:opacity-40 text-white text-xs rounded-lg transition-colors"
                  >
                    {generating ? "提交中..." : isActive ? "生成中..." : "提交生成视频"}
                  </button>
                )}
                {(isDone || seg.video_status === "failed") && (
                  <button
                    onClick={() => handleGenerate(true)}
                    disabled={generating || isActive || selectedAssets.length === 0}
                    className="px-3 py-1.5 bg-orange-700 hover:bg-orange-600 disabled:opacity-40 text-white text-xs rounded-lg transition-colors"
                  >
                    {generating ? "提交中..." : "重新生成"}
                  </button>
                )}
                {isActive && (
                  <button
                    onClick={handleRefreshStatus}
                    className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-gray-400 text-xs rounded-lg transition-colors"
                  >
                    刷新状态
                  </button>
                )}
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

// ── Transition panel ──────────────────────────────────────────────────────

function TransitionPanel({
  segments,
  allAssets,
  onRefresh,
}: {
  segments: Segment[];
  allAssets: Asset[];
  onRefresh: (updated: Segment) => void;
}) {
  const [open, setOpen] = useState(false);
  const [segId, setSegId] = useState("");
  const [firstId, setFirstId] = useState("");
  const [lastId, setLastId] = useState("");
  const [prompt, setPrompt] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const succeededAssets = allAssets.filter((a) => a.status === "succeeded");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!segId || !firstId || !lastId || !prompt.trim()) return;
    setSubmitting(true);
    setError(null);
    setDone(false);
    try {
      await api.generateTransition(segId, firstId, lastId, prompt.trim());
      const updated = await api.getSegment(segId);
      onRefresh(updated);
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "提交失败");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-6">
      <button
        onClick={() => setOpen((v) => !v)}
        className="text-gray-500 hover:text-gray-300 text-sm transition-colors"
      >
        {open ? "▲ 收起转场生成" : "▼ 生成集间转场视频（frames2video）"}
      </button>

      {open && (
        <div className="mt-3 p-5 bg-gray-900 border border-gray-700 rounded-xl">
          <h3 className="text-white font-medium mb-4">集间转场（4秒，frames2video）</h3>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-gray-500 mb-1">目标分段（转场结果存入该段）*</label>
                <select
                  required
                  value={segId}
                  onChange={(e) => setSegId(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-sm"
                >
                  <option value="">— 选择分段 —</option>
                  {segments.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.seg_number}. {s.seg_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">首帧素材（上集结尾画面）*</label>
                <select
                  required
                  value={firstId}
                  onChange={(e) => setFirstId(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-sm"
                >
                  <option value="">— 选择素材 —</option>
                  {succeededAssets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.suggested_filename ?? a.id.slice(0, 10)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">尾帧素材（下集开场画面）*</label>
                <select
                  required
                  value={lastId}
                  onChange={(e) => setLastId(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-sm"
                >
                  <option value="">— 选择素材 —</option>
                  {succeededAssets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.suggested_filename ?? a.id.slice(0, 10)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">转场提示词 *</label>
              <textarea
                required
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="描述转场画面变化，例：镜头从针叶林缓慢推进变化为竹林，4秒，光线由冷转暖"
                className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-sm resize-none focus:outline-none focus:border-purple-500"
              />
            </div>
            {error && <p className="text-red-400 text-xs">{error}</p>}
            {done && <p className="text-green-400 text-xs">已进入生成队列，请在上方分段列表查看状态</p>}
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-purple-700 hover:bg-purple-600 disabled:opacity-50 text-white text-sm rounded-lg transition-colors"
            >
              {submitting ? "提交中..." : "提交转场生成"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────

export default function VideosPage() {
  const { projectId, episodeId } = useParams<{ projectId: string; episodeId: string }>();
  const [segments, setSegments] = useState<Segment[]>([]);
  const [allAssets, setAllAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const selectedAssets = allAssets.filter((a) => a.is_selected && a.status === "succeeded");

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.getEpisode(episodeId),
      api.listAssets(projectId),
    ]).then(([ep, assets]) => {
      if (cancelled) return;
      setSegments(ep.segments);
      setAllAssets(assets);
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [episodeId, projectId]);

  // Auto-poll active segments every 15s
  useEffect(() => {
    const active = segments.filter((s) =>
      ["queued", "submitting", "generating"].includes(s.video_status)
    );
    if (intervalRef.current) clearInterval(intervalRef.current);
    if (active.length === 0) return;
    intervalRef.current = setInterval(() => {
      active.forEach(async (seg) => {
        try {
          const updated = await api.getSegment(seg.id);
          setSegments((prev) => prev.map((s) => s.id === updated.id ? updated : s));
        } catch { /* ignore */ }
      });
    }, 15000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [segments]);

  function handleRefresh(updated: Segment) {
    setSegments((prev) => prev.map((s) => s.id === updated.id ? updated : s));
  }

  function segmentAssets(seg: Segment): Asset[] {
    const refs = new Set([...(seg.character_refs ?? []), ...(seg.scene_refs ?? [])]);
    if (refs.size === 0) return selectedAssets;
    return selectedAssets.filter((a) => a.ref_id && refs.has(a.ref_id));
  }

  if (loading) return <div className="text-gray-400">加载中...</div>;

  const succeeded = segments.filter((s) => s.video_status === "succeeded").length;
  const active = segments.filter((s) => ["queued", "submitting", "generating"].includes(s.video_status)).length;
  const failed = segments.filter((s) => s.video_status === "failed").length;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <Link href={`/projects/${projectId}/episodes/${episodeId}`}
            className="text-gray-500 hover:text-gray-300 text-sm transition-colors">
            ← 集数概览
          </Link>
          <h1 className="text-2xl font-bold text-white mt-2">视频生成工作台</h1>
          <div className="flex gap-4 text-sm mt-1">
            <span className="text-green-400">{succeeded} 完成</span>
            {active > 0 && <span className="text-blue-400">{active} 生成中</span>}
            {failed > 0 && <span className="text-red-400">{failed} 失败</span>}
            <span className="text-gray-600">{segments.length} 总计</span>
          </div>
        </div>
        <div className="flex gap-2 items-center">
          {active > 0 && <span className="text-xs text-gray-500">每15秒自动刷新</span>}
          <Link href={`/projects/${projectId}/episodes/${episodeId}/gates`}
            className="px-3 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm rounded-lg transition-colors">
            运行 Gate2/3
          </Link>
        </div>
      </div>

      <p className="text-gray-600 text-xs mb-4">点击行展开可编辑提示词并提交生成；生成完成后可直接下载视频文件</p>

      {segments.length === 0 ? (
        <p className="text-gray-600 text-sm">本集暂无分段</p>
      ) : (
        <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="text-left text-gray-500 text-xs border-b border-gray-800">
                <th className="px-4 py-3 w-10">#</th>
                <th className="px-4 py-3">名称</th>
                <th className="px-4 py-3 w-16">时长</th>
                <th className="px-4 py-3 w-32">状态</th>
                <th className="px-4 py-3 w-24">视频</th>
                <th className="px-4 py-3 w-8"></th>
              </tr>
            </thead>
            <tbody>
              {segments.map((seg) => (
                <SegmentRow
                  key={seg.id}
                  seg={seg}
                  selectedAssets={segmentAssets(seg)}
                  onRefresh={handleRefresh}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Transition panel */}
      <TransitionPanel
        segments={segments}
        allAssets={allAssets}
        onRefresh={handleRefresh}
      />

      {succeeded === segments.length && segments.length > 0 && (
        <div className="mt-6 p-4 bg-green-950 border border-green-800 rounded-xl">
          <p className="text-green-300 text-sm font-medium">所有分段视频已生成完成</p>
          <Link href={`/projects/${projectId}/episodes/${episodeId}/delivery`}
            className="mt-2 inline-block text-green-400 hover:text-green-300 text-sm">
            → 前往交付页下载
          </Link>
        </div>
      )}
    </div>
  );
}
