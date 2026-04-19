"use client";

import { useEffect, useState } from "react";
import { api, type Project } from "@/lib/api";

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.listProjects().then(setProjects).finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="text-gray-400">加载项目列表...</div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-white">我的项目</h1>
        <a
          href="/projects/new"
          className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-sm font-medium transition-colors"
        >
          创建项目
        </a>
      </div>

      {projects.length === 0 ? (
        <div className="text-center py-20 text-gray-500">
          <p className="text-lg mb-2">还没有项目</p>
          <p className="text-sm">点击「创建项目」开始你的第一部 AI 漫剧</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((p) => (
            <a
              key={p.id}
              href={`/projects/${p.id}`}
              className="block p-5 bg-gray-900 border border-gray-800 rounded-xl hover:border-purple-600/50 transition-colors"
            >
              <h2 className="text-white font-semibold text-lg mb-1">{p.name}</h2>
              <p className="text-gray-500 text-sm mb-3">{p.style} · {p.total_episodes} 集</p>
              <p className="text-gray-600 text-xs">
                创建于 {new Date(p.created_at).toLocaleDateString("zh-CN")}
              </p>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
