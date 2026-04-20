"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { api, type DeliveryManifest } from "@/lib/api";

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      onClick={handleCopy}
      className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 text-gray-300 text-xs rounded transition-colors"
    >
      {copied ? "已复制" : label}
    </button>
  );
}

export default function DeliveryPage() {
  const { projectId, episodeId } = useParams<{ projectId: string; episodeId: string }>();
  const [manifest, setManifest] = useState<DeliveryManifest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.getEpisodeManifest(episodeId)
      .then((m) => { if (!cancelled) setManifest(m); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : "加载失败"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [episodeId]);

  if (loading) return <div className="text-gray-400">加载中...</div>;
  if (error) return (
    <div className="text-red-400">
      {error}
      <Link href={`/projects/${projectId}/episodes/${episodeId}`} className="ml-4 text-gray-500 text-sm">← 返回</Link>
    </div>
  );
  if (!manifest) return null;

  return (
    <div>
      <div className="mb-6">
        <Link
          href={`/projects/${projectId}/episodes/${episodeId}`}
          className="text-gray-500 hover:text-gray-300 text-sm transition-colors"
        >
          ← 集数概览
        </Link>
        <h1 className="text-2xl font-bold text-white mt-2">交付 · {manifest.label}</h1>
        <p className="text-gray-500 text-sm mt-1">
          {manifest.ready_segments} / {manifest.total_segments} 个分段已就绪
          {manifest.missing_segments.length > 0 && (
            <span className="text-yellow-500 ml-2">
              ({manifest.missing_segments.length} 个未完成)
            </span>
          )}
        </p>
      </div>

      {manifest.missing_segments.length > 0 && (
        <div className="mb-6 p-4 bg-yellow-950 border border-yellow-800 rounded-xl">
          <p className="text-yellow-300 text-sm font-medium mb-2">以下分段视频尚未就绪：</p>
          <div className="flex flex-wrap gap-2">
            {manifest.missing_segments.map((s) => (
              <span key={s} className="px-2 py-0.5 bg-yellow-900 text-yellow-400 text-xs rounded font-mono">{s}</span>
            ))}
          </div>
        </div>
      )}

      {/* Download list */}
      <section className="mb-6">
        <h2 className="text-lg font-semibold text-white mb-3">下载清单</h2>
        <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-gray-500 text-xs border-b border-gray-800">
                <th className="px-4 py-3">集-段</th>
                <th className="px-4 py-3">建议文件名</th>
                <th className="px-4 py-3 w-16">时长</th>
                <th className="px-4 py-3 w-16">下载</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-900">
              {manifest.items.map((item, i) => (
                <tr key={i} className="text-gray-300">
                  <td className="px-4 py-2.5 font-mono text-xs text-gray-500">
                    {item.ep_id}-{String(item.seg_number).padStart(2, "0")}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs">{item.suggested_filename}</td>
                  <td className="px-4 py-2.5 text-gray-500">{item.duration}s</td>
                  <td className="px-4 py-2.5">
                    <a
                      href={item.video_url}
                      download={item.suggested_filename}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-indigo-400 hover:text-indigo-300 text-xs"
                    >
                      下载
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {manifest.items.length === 0 && (
            <p className="px-4 py-6 text-gray-600 text-sm text-center">暂无已完成的视频</p>
          )}
        </div>
      </section>

      {/* ffmpeg filelist */}
      <section className="mb-6">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-semibold text-white">concat 列表</h2>
          <div className="flex gap-2">
            <CopyButton text={manifest.filelist_text} label="复制内容" />
          </div>
        </div>
        <p className="text-gray-500 text-xs mb-2">
          将以下内容保存为 <code className="text-gray-300 bg-gray-800 px-1 py-0.5 rounded">_合集列表.txt</code>，
          与视频文件放在同一目录
        </p>
        <pre className="bg-gray-900 border border-gray-800 rounded-xl p-4 text-gray-300 text-xs font-mono overflow-x-auto whitespace-pre">
          {manifest.filelist_text || "(暂无已完成视频)"}
        </pre>
      </section>

      {/* ffmpeg command */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-semibold text-white">ffmpeg 拼接命令</h2>
          <CopyButton text={manifest.ffmpeg_command} label="复制命令" />
        </div>
        <p className="text-gray-500 text-xs mb-2">在本地视频目录中运行此命令完成合集拼接：</p>
        <pre className="bg-gray-900 border border-gray-800 rounded-xl p-4 text-green-300 text-sm font-mono overflow-x-auto">
          {manifest.ffmpeg_command}
        </pre>
      </section>
    </div>
  );
}
