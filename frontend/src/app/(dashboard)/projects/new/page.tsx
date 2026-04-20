"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "@/lib/api";

export default function NewProjectPage() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    style: "3D热血国漫",
    style_keywords: "",
    total_episodes: "20",
  });

  function set(field: string, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const project = await api.createProject({
        name: form.name.trim(),
        style: form.style,
        style_keywords: form.style_keywords || undefined,
        total_episodes: parseInt(form.total_episodes, 10) || 20,
      });
      router.push(`/projects/${project.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "创建失败");
      setSaving(false);
    }
  }

  return (
    <div className="max-w-lg">
      <div className="mb-6">
        <Link
          href="/projects"
          className="text-gray-500 hover:text-gray-300 text-sm transition-colors"
        >
          ← 项目列表
        </Link>
        <h1 className="text-2xl font-bold text-white mt-2">新建项目</h1>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label className="block text-sm text-gray-400 mb-1.5">项目名称 *</label>
          <input
            type="text"
            required
            value={form.name}
            onChange={(e) => set("name", e.target.value)}
            placeholder="例：刀锋少年S1"
            className="w-full px-3 py-2.5 bg-gray-900 border border-gray-700 rounded-lg text-white placeholder-gray-600 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div>
          <label className="block text-sm text-gray-400 mb-1.5">风格</label>
          <input
            type="text"
            value={form.style}
            onChange={(e) => set("style", e.target.value)}
            placeholder="3D热血国漫"
            className="w-full px-3 py-2.5 bg-gray-900 border border-gray-700 rounded-lg text-white placeholder-gray-600 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div>
          <label className="block text-sm text-gray-400 mb-1.5">风格关键词</label>
          <input
            type="text"
            value={form.style_keywords}
            onChange={(e) => set("style_keywords", e.target.value)}
            placeholder="例：武侠、东方玄幻、热血"
            className="w-full px-3 py-2.5 bg-gray-900 border border-gray-700 rounded-lg text-white placeholder-gray-600 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div>
          <label className="block text-sm text-gray-400 mb-1.5">计划集数</label>
          <input
            type="number"
            min="1"
            max="200"
            value={form.total_episodes}
            onChange={(e) => set("total_episodes", e.target.value)}
            className="w-full px-3 py-2.5 bg-gray-900 border border-gray-700 rounded-lg text-white focus:outline-none focus:border-indigo-500"
          />
        </div>

        {error && (
          <p className="text-red-400 text-sm">{error}</p>
        )}

        <div className="flex gap-3 pt-2">
          <button
            type="submit"
            disabled={saving || !form.name.trim()}
            className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg font-medium transition-colors"
          >
            {saving ? "创建中..." : "创建项目"}
          </button>
          <Link
            href="/projects"
            className="px-5 py-2.5 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg transition-colors"
          >
            取消
          </Link>
        </div>
      </form>
    </div>
  );
}
