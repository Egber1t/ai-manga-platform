"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api, type Project, type Episode, type EpisodeCreate } from "@/lib/api";

export default function ProjectOverview() {
  const { projectId } = useParams<{ projectId: string }>();
  const [project, setProject] = useState<Project | null>(null);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ ep_id: "", ep_name: "", chapter: "", ep_order: "" });
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.getProject(projectId), api.listEpisodes(projectId)])
      .then(([p, eps]) => {
        if (cancelled) return;
        setProject(p);
        setEpisodes(eps);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [projectId]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    try {
      const maxOrder = episodes.reduce((m, ep) => Math.max(m, ep.ep_order), 0);
      const data: EpisodeCreate = {
        project_id: projectId,
        ep_id: form.ep_id.trim(),
        ep_name: form.ep_name.trim() || undefined,
        chapter: form.chapter.trim() || undefined,
        ep_order: form.ep_order ? parseInt(form.ep_order, 10) : maxOrder + 1,
      };
      const created = await api.createEpisode(data);
      setEpisodes((prev) => [...prev, created].sort((a, b) => a.ep_order - b.ep_order));
      setShowCreate(false);
      setForm({ ep_id: "", ep_name: "", chapter: "", ep_order: "" });
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : "创建失败");
    } finally {
      setCreating(false);
    }
  }

  if (loading) return <div className="text-gray-400">加载中...</div>;
  if (!project) return <div className="text-red-400">项目不存在</div>;

  const statusColors: Record<string, string> = {
    draft: "bg-gray-700",
    screenplay_review: "bg-yellow-600",
    dialogue_review: "bg-blue-600",
    assets_review: "bg-orange-600",
    videos_generating: "bg-purple-600",
    videos_done: "bg-green-600",
    assembled: "bg-emerald-600",
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">{project.name}</h1>
          <p className="text-gray-500 text-sm mt-1">{project.style} · {project.total_episodes} 集</p>
        </div>
        <div className="flex gap-2">
          <a
            href={`/projects/${projectId}/bible`}
            className="px-3 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg text-sm transition-colors"
          >
            系列圣经
          </a>
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="px-3 py-2 bg-indigo-700 hover:bg-indigo-600 text-white rounded-lg text-sm transition-colors"
          >
            + 新建集数
          </button>
        </div>
      </div>

      {showCreate && (
        <div className="mb-6 p-5 bg-gray-900 border border-gray-700 rounded-xl">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-white font-medium">新建集数</h3>
            <button onClick={() => { setShowCreate(false); setCreateError(null); }} className="text-gray-500 hover:text-gray-300 text-sm">关闭</button>
          </div>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-gray-500 mb-1">集号 *（如 EP01）</label>
                <input
                  required
                  value={form.ep_id}
                  onChange={(e) => setForm((p) => ({ ...p, ep_id: e.target.value }))}
                  placeholder="EP01"
                  className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">集名</label>
                <input
                  value={form.ep_name}
                  onChange={(e) => setForm((p) => ({ ...p, ep_name: e.target.value }))}
                  placeholder="可选"
                  className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">章节</label>
                <input
                  value={form.chapter}
                  onChange={(e) => setForm((p) => ({ ...p, chapter: e.target.value }))}
                  placeholder="可选"
                  className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">排序（留空自动）</label>
                <input
                  type="number"
                  min="1"
                  value={form.ep_order}
                  onChange={(e) => setForm((p) => ({ ...p, ep_order: e.target.value }))}
                  placeholder="自动"
                  className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
            {createError && <p className="text-red-400 text-xs">{createError}</p>}
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={creating}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm rounded-lg transition-colors"
              >
                {creating ? "创建中..." : "创建"}
              </button>
              <button
                type="button"
                onClick={() => { setShowCreate(false); setCreateError(null); }}
                className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm rounded-lg transition-colors"
              >
                取消
              </button>
            </div>
          </form>
        </div>
      )}

      <h2 className="text-lg font-semibold text-white mb-4">集数列表</h2>
      {episodes.length === 0 ? (
        <p className="text-gray-500">暂无集数，点击上方&ldquo;新建集数&rdquo;开始添加</p>
      ) : (
        <div className="space-y-2">
          {episodes.map((ep) => (
            <a
              key={ep.id}
              href={`/projects/${projectId}/episodes/${ep.id}`}
              className="flex items-center justify-between p-4 bg-gray-900 border border-gray-800 rounded-lg hover:border-gray-700 transition-colors"
            >
              <div className="flex items-center gap-3">
                <span className="text-gray-400 font-mono text-sm w-12">{ep.ep_id}</span>
                <span className="text-white">{ep.ep_name || "未命名"}</span>
                <span className="text-gray-600 text-sm">{ep.chapter}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-gray-500 text-sm">{ep.segments.length} 段</span>
                <span className={`px-2 py-0.5 rounded text-xs text-white ${statusColors[ep.status] || "bg-gray-700"}`}>
                  {ep.status}
                </span>
              </div>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
