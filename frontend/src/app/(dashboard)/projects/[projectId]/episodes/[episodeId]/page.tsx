"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { api, type Episode } from "@/lib/api";

const NAV_ITEMS = [
  { href: "gates", label: "Gate 检查", desc: "质量卡点 0–3" },
  { href: "assets", label: "素材", desc: "角色 / 场景素材" },
  { href: "videos", label: "视频", desc: "分段视频生成状态" },
  { href: "delivery", label: "交付", desc: "下载清单 & ffmpeg" },
];

export default function EpisodePage() {
  const { projectId, episodeId } = useParams<{ projectId: string; episodeId: string }>();
  const [episode, setEpisode] = useState<Episode | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.getEpisode(episodeId)
      .then(setEpisode)
      .finally(() => setLoading(false));
  }, [episodeId]);

  if (loading) return <div className="text-gray-400">加载中...</div>;
  if (!episode) return <div className="text-red-400">集数不存在</div>;

  return (
    <div>
      <div className="mb-6">
        <Link
          href={`/projects/${projectId}`}
          className="text-gray-500 hover:text-gray-300 text-sm transition-colors"
        >
          ← 项目
        </Link>
        <div className="flex items-center gap-3 mt-2">
          <span className="font-mono text-gray-400">{episode.ep_id}</span>
          <h1 className="text-2xl font-bold text-white">{episode.ep_name || "未命名"}</h1>
          {episode.chapter && (
            <span className="text-gray-500 text-sm">{episode.chapter}</span>
          )}
        </div>
        <div className="flex items-center gap-4 mt-1 text-sm text-gray-500">
          <span>状态: {episode.status}</span>
          <span>{episode.segments.length} 段</span>
          {episode.start_time && <span>开场: {episode.start_time}</span>}
          {episode.end_time && <span>结尾: {episode.end_time}</span>}
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {NAV_ITEMS.map(({ href, label, desc }) => (
          <Link
            key={href}
            href={`/projects/${projectId}/episodes/${episodeId}/${href}`}
            className="p-4 bg-gray-900 border border-gray-800 rounded-lg hover:border-gray-600 hover:bg-gray-850 transition-colors"
          >
            <div className="text-white font-medium">{label}</div>
            <div className="text-gray-500 text-sm mt-0.5">{desc}</div>
          </Link>
        ))}
      </div>

      {episode.segments.length > 0 && (
        <div className="mt-8">
          <h2 className="text-lg font-semibold text-white mb-3">分段列表</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b border-gray-800">
                  <th className="pb-2 pr-4">#</th>
                  <th className="pb-2 pr-4">名称</th>
                  <th className="pb-2 pr-4">时长</th>
                  <th className="pb-2">视频状态</th>
                </tr>
              </thead>
              <tbody>
                {episode.segments.map((seg) => (
                  <tr key={seg.id} className="border-b border-gray-900 text-gray-300">
                    <td className="py-2 pr-4 font-mono text-gray-500">{seg.seg_number}</td>
                    <td className="py-2 pr-4">{seg.seg_name}</td>
                    <td className="py-2 pr-4">{seg.duration}s</td>
                    <td className="py-2">
                      <span className={`px-2 py-0.5 rounded text-xs ${
                        seg.video_status === "succeeded" ? "bg-green-900 text-green-300" :
                        seg.video_status === "failed" ? "bg-red-900 text-red-300" :
                        seg.video_status === "generating" ? "bg-blue-900 text-blue-300" :
                        "bg-gray-800 text-gray-400"
                      }`}>
                        {seg.video_status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
