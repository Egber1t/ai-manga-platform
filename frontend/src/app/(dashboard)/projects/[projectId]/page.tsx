"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api, type Project, type Episode } from "@/lib/api";

export default function ProjectOverview() {
  const { projectId } = useParams<{ projectId: string }>();
  const [project, setProject] = useState<Project | null>(null);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.getProject(projectId), api.listEpisodes(projectId)])
      .then(([p, eps]) => {
        setProject(p);
        setEpisodes(eps);
      })
      .finally(() => setLoading(false));
  }, [projectId]);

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
        </div>
      </div>

      <h2 className="text-lg font-semibold text-white mb-4">集数列表</h2>
      {episodes.length === 0 ? (
        <p className="text-gray-500">暂无集数，等待规划</p>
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
