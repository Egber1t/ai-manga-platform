"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { api, type Asset, type Character, type Scene } from "@/lib/api";

function groupAssets(assets: Asset[]): Map<string, Asset[]> {
  const groups = new Map<string, Asset[]>();
  for (const a of assets) {
    const key = a.candidate_group ?? a.id;
    const arr = groups.get(key) ?? [];
    arr.push(a);
    groups.set(key, arr);
  }
  return groups;
}

function statusBadge(status: string) {
  const cls =
    status === "succeeded" ? "bg-green-900 text-green-300" :
    status === "failed" ? "bg-red-900 text-red-300" :
    status === "generating" ? "bg-blue-900 text-blue-300 animate-pulse" :
    "bg-gray-800 text-gray-400";
  return <span className={`px-1.5 py-0.5 rounded text-xs ${cls}`}>{status}</span>;
}

function cdnExpiryWarning(cdnExpiresAt: string | null): "expired" | "soon" | null {
  if (!cdnExpiresAt) return null;
  const ms = new Date(cdnExpiresAt).getTime() - Date.now();
  if (ms < 0) return "expired";
  if (ms < 4 * 3600 * 1000) return "soon";
  return null;
}

function AssetCard({
  asset,
  onSelect,
  onRevoke,
  onRegenerate,
  selecting,
}: {
  asset: Asset;
  onSelect: (id: string) => void;
  onRevoke: (id: string) => void;
  onRegenerate: (id: string) => void;
  selecting: boolean;
}) {
  const cdnWarning = asset.status === "succeeded"
    ? cdnExpiryWarning(asset.cdn_expires_at)
    : null;

  return (
    <div
      className={`relative rounded-xl border overflow-hidden transition-all ${
        asset.status === "succeeded"
          ? "cursor-pointer " + (asset.is_selected
              ? "border-indigo-500 ring-2 ring-indigo-500/30"
              : "border-gray-700 hover:border-gray-500")
          : "border-gray-800 cursor-default"
      } ${selecting ? "opacity-60 pointer-events-none" : ""}`}
      onClick={() => !asset.is_selected && asset.status === "succeeded" && onSelect(asset.id)}
    >
      {asset.is_selected && (
        <div className="absolute top-2 right-2 z-10 w-5 h-5 bg-indigo-500 rounded-full flex items-center justify-center">
          <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
          </svg>
        </div>
      )}
      {asset.file_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={asset.file_url} alt={asset.suggested_filename ?? "asset"}
          className="w-full h-40 object-cover bg-gray-800" />
      ) : (
        <div className="w-full h-40 bg-gray-800 flex items-center justify-center">
          <span className="text-gray-600 text-sm">
            {asset.status === "generating" ? "生成中..." : "无预览"}
          </span>
        </div>
      )}
      <div className="p-2 bg-gray-900">
        <div className="flex items-center justify-between mb-1">
          {statusBadge(asset.status)}
          <span className="text-gray-600 text-xs">{asset.credit_cost}积分</span>
        </div>
        {cdnWarning === "expired" && (
          <p className="text-red-400 text-xs mb-1">CDN 链接已过期，请重新生成</p>
        )}
        {cdnWarning === "soon" && (
          <p className="text-yellow-500 text-xs mb-1">CDN 链接即将过期</p>
        )}
        {asset.status === "succeeded" && (
          <div className="flex gap-2 items-center flex-wrap">
            {asset.is_selected ? (
              <button
                onClick={(e) => { e.stopPropagation(); onRevoke(asset.id); }}
                className="text-xs text-gray-500 hover:text-red-400 transition-colors"
              >
                撤销选择
              </button>
            ) : null}
            {asset.file_url && (
              <a
                href={asset.file_url}
                download={asset.suggested_filename ?? true}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-xs text-gray-500 hover:text-green-400 transition-colors"
              >
                下载
              </a>
            )}
            <button
              onClick={(e) => { e.stopPropagation(); onRegenerate(asset.id); }}
              className="text-xs text-gray-500 hover:text-indigo-400 transition-colors ml-auto"
            >
              重新生成
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Text-to-image form ────────────────────────────────────────────────────

function Text2ImgForm({
  projectId,
  characters,
  scenes,
  onGenerated,
}: {
  projectId: string;
  characters: Character[];
  scenes: Scene[];
  onGenerated: (asset: Asset) => void;
}) {
  const [assetType, setAssetType] = useState<"character" | "scene" | "three_view">("character");
  const [refId, setRefId] = useState("");
  const [prompt, setPrompt] = useState("");
  const [ratio, setRatio] = useState("9:16");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refOptions = assetType === "scene" ? scenes : characters;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const asset = await api.generateImage({
        project_id: projectId,
        asset_type: assetType,
        ref_id: refId || undefined,
        prompt: prompt.trim(),
        ratio,
      });
      onGenerated(asset);
      setPrompt("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "提交失败");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="flex gap-3 flex-wrap">
        <div className="flex-1 min-w-[140px]">
          <label className="block text-xs text-gray-500 mb-1">素材类型</label>
          <select
            value={assetType}
            onChange={(e) => { setAssetType(e.target.value as typeof assetType); setRefId(""); }}
            className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-sm"
          >
            <option value="character">角色图</option>
            <option value="scene">场景图</option>
            <option value="three_view">三视图</option>
          </select>
        </div>
        <div className="flex-1 min-w-[140px]">
          <label className="block text-xs text-gray-500 mb-1">关联角色/场景</label>
          <select
            value={refId}
            onChange={(e) => setRefId(e.target.value)}
            className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-sm"
          >
            <option value="">— 不关联 —</option>
            {refOptions.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">比例</label>
          <select
            value={ratio}
            onChange={(e) => setRatio(e.target.value)}
            className="px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-sm"
          >
            <option value="9:16">9:16</option>
            <option value="16:9">16:9</option>
            <option value="1:1">1:1</option>
          </select>
        </div>
      </div>
      <div>
        <label className="block text-xs text-gray-500 mb-1">提示词 *</label>
        <textarea
          required
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="描述要生成的角色或场景..."
          className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-sm resize-none focus:outline-none focus:border-indigo-500"
        />
      </div>
      {error && <p className="text-red-400 text-xs">{error}</p>}
      <button
        type="submit"
        disabled={submitting || !prompt.trim()}
        className="px-4 py-2 bg-indigo-700 hover:bg-indigo-600 disabled:opacity-50 text-white text-sm rounded-lg transition-colors"
      >
        {submitting ? "提交中（后台生成约60秒）..." : "提交生成"}
      </button>
    </form>
  );
}

// ── Image-to-image form ───────────────────────────────────────────────────

function Img2ImgForm({
  projectId,
  characters,
  scenes,
  onGenerated,
}: {
  projectId: string;
  characters: Character[];
  scenes: Scene[];
  onGenerated: (asset: Asset) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [assetType, setAssetType] = useState<"character" | "scene" | "three_view">("character");
  const [refId, setRefId] = useState("");
  const [prompt, setPrompt] = useState("");
  const [ratio, setRatio] = useState("9:16");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refOptions = assetType === "scene" ? scenes : characters;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file || !prompt.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("project_id", projectId);
      formData.append("asset_type", assetType);
      if (refId) formData.append("ref_id", refId);
      formData.append("prompt", prompt.trim());
      formData.append("ratio", ratio);
      formData.append("reference_image", file);
      const asset = await api.generateImageFromRef(formData);
      onGenerated(asset);
      setPrompt("");
      if (fileRef.current) fileRef.current.value = "";
    } catch (e) {
      setError(e instanceof Error ? e.message : "提交失败");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="flex gap-3 flex-wrap">
        <div className="flex-1 min-w-[140px]">
          <label className="block text-xs text-gray-500 mb-1">素材类型</label>
          <select
            value={assetType}
            onChange={(e) => { setAssetType(e.target.value as typeof assetType); setRefId(""); }}
            className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-sm"
          >
            <option value="character">角色图</option>
            <option value="scene">场景图</option>
            <option value="three_view">三视图</option>
          </select>
        </div>
        <div className="flex-1 min-w-[140px]">
          <label className="block text-xs text-gray-500 mb-1">关联角色/场景</label>
          <select
            value={refId}
            onChange={(e) => setRefId(e.target.value)}
            className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-sm"
          >
            <option value="">— 不关联 —</option>
            {refOptions.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">比例</label>
          <select
            value={ratio}
            onChange={(e) => setRatio(e.target.value)}
            className="px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-sm"
          >
            <option value="9:16">9:16</option>
            <option value="16:9">16:9</option>
            <option value="1:1">1:1</option>
          </select>
        </div>
      </div>
      <div>
        <label className="block text-xs text-gray-500 mb-1">参考图片 *</label>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          required
          className="w-full text-sm text-gray-400 file:mr-3 file:px-3 file:py-1.5 file:bg-gray-800 file:border file:border-gray-700 file:rounded file:text-gray-300 file:text-xs hover:file:bg-gray-700"
        />
      </div>
      <div>
        <label className="block text-xs text-gray-500 mb-1">提示词 *</label>
        <textarea
          required
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="描述参考图的变化要求..."
          className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-sm resize-none focus:outline-none focus:border-indigo-500"
        />
      </div>
      {error && <p className="text-red-400 text-xs">{error}</p>}
      <button
        type="submit"
        disabled={submitting || !prompt.trim()}
        className="px-4 py-2 bg-purple-700 hover:bg-purple-600 disabled:opacity-50 text-white text-sm rounded-lg transition-colors"
      >
        {submitting ? "提交中（后台生成约60秒）..." : "提交参考图生成"}
      </button>
    </form>
  );
}

// ── Generate panel ────────────────────────────────────────────────────────

type GenTab = "text2img" | "img2img";

function GeneratePanel({
  projectId,
  characters,
  scenes,
  onGenerated,
  onClose,
}: {
  projectId: string;
  characters: Character[];
  scenes: Scene[];
  onGenerated: (asset: Asset) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<GenTab>("text2img");

  return (
    <div className="mb-6 p-5 bg-gray-900 border border-gray-700 rounded-xl">
      <div className="flex items-center justify-between mb-4">
        <div className="flex gap-1">
          <button
            onClick={() => setTab("text2img")}
            className={`px-3 py-1.5 text-sm rounded-lg transition-colors ${tab === "text2img" ? "bg-indigo-700 text-white" : "text-gray-500 hover:text-gray-300"}`}
          >
            文字生成
          </button>
          <button
            onClick={() => setTab("img2img")}
            className={`px-3 py-1.5 text-sm rounded-lg transition-colors ${tab === "img2img" ? "bg-purple-700 text-white" : "text-gray-500 hover:text-gray-300"}`}
          >
            参考图生成
          </button>
        </div>
        <button onClick={onClose} className="text-gray-500 hover:text-gray-300 text-sm">关闭</button>
      </div>
      {tab === "text2img" ? (
        <Text2ImgForm projectId={projectId} characters={characters} scenes={scenes} onGenerated={onGenerated} />
      ) : (
        <Img2ImgForm projectId={projectId} characters={characters} scenes={scenes} onGenerated={onGenerated} />
      )}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────

export default function AssetsPage() {
  const { projectId, episodeId } = useParams<{ projectId: string; episodeId: string }>();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showGenerate, setShowGenerate] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.listAssets(projectId),
      api.listCharacters(projectId),
      api.listScenes(projectId),
    ]).then(([allAssets, chars, scns]) => {
      if (cancelled) return;
      setAssets(allAssets.filter((a) => a.asset_type !== "three_view" || a.is_selected));
      setCharacters(chars);
      setScenes(scns);
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [projectId, episodeId]);

  async function handleSelect(assetId: string) {
    setActing(assetId);
    setError(null);
    try {
      const updated = await api.selectAsset(assetId);
      setAssets((prev) =>
        prev.map((a) => {
          if (a.id === updated.id) return updated;
          if (updated.candidate_group && a.candidate_group === updated.candidate_group) {
            return { ...a, is_selected: false };
          }
          return a;
        })
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "选择失败");
    } finally {
      setActing(null);
    }
  }

  async function handleRevoke(assetId: string) {
    setActing(assetId);
    setError(null);
    try {
      const updated = await api.revokeAssetSelection(assetId);
      setAssets((prev) => prev.map((a) => a.id === updated.id ? updated : a));
    } catch (e) {
      setError(e instanceof Error ? e.message : "撤销失败");
    } finally {
      setActing(null);
    }
  }

  async function handleRegenerate(assetId: string) {
    setActing(assetId);
    setError(null);
    try {
      const newAsset = await api.regenerateAsset(assetId);
      setAssets((prev) => [newAsset, ...prev]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "重新生成失败");
    } finally {
      setActing(null);
    }
  }

  if (loading) return <div className="text-gray-400">加载中...</div>;

  const grouped = groupAssets(assets);
  const selectedCount = assets.filter((a) => a.is_selected).length;
  const charAssets = assets.filter((a) => a.asset_type === "character");
  const sceneAssets = assets.filter((a) => a.asset_type === "scene");

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <Link href={`/projects/${projectId}/episodes/${episodeId}`}
            className="text-gray-500 hover:text-gray-300 text-sm transition-colors">
            ← 集数概览
          </Link>
          <h1 className="text-2xl font-bold text-white mt-2">素材工作台</h1>
          <p className="text-gray-500 text-sm mt-1">
            已选 {selectedCount} / {grouped.size} 组 · 点击图片选择该版本
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setShowGenerate((v) => !v)}
            className="px-3 py-2 bg-indigo-700 hover:bg-indigo-600 text-white text-sm rounded-lg transition-colors"
          >
            + 生成新素材
          </button>
          <Link href={`/projects/${projectId}/episodes/${episodeId}/gates`}
            className="px-3 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm rounded-lg transition-colors">
            运行 Gate1
          </Link>
        </div>
      </div>

      {error && (
        <div className="mb-4 px-4 py-3 bg-red-950 border border-red-800 rounded-lg text-red-300 text-sm">{error}</div>
      )}

      {showGenerate && (
        <GeneratePanel
          projectId={projectId}
          characters={characters}
          scenes={scenes}
          onGenerated={(asset) => setAssets((prev) => [asset, ...prev])}
          onClose={() => setShowGenerate(false)}
        />
      )}

      {assets.length === 0 && !showGenerate && (
        <div className="text-gray-600 text-sm py-10 text-center">
          暂无素材。点击&ldquo;生成新素材&rdquo;开始生成角色图或场景图。
        </div>
      )}

      {charAssets.length > 0 && (
        <section className="mb-8">
          <h2 className="text-lg font-semibold text-white mb-4">角色素材</h2>
          {renderGroups(groupAssets(charAssets), handleSelect, handleRevoke, handleRegenerate, acting)}
        </section>
      )}
      {sceneAssets.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold text-white mb-4">场景素材</h2>
          {renderGroups(groupAssets(sceneAssets), handleSelect, handleRevoke, handleRegenerate, acting)}
        </section>
      )}
    </div>
  );
}

function renderGroups(
  groups: Map<string, Asset[]>,
  onSelect: (id: string) => void,
  onRevoke: (id: string) => void,
  onRegenerate: (id: string) => void,
  acting: string | null,
) {
  return (
    <div className="space-y-6">
      {Array.from(groups.entries()).map(([groupKey, groupItems]) => {
        const selected = groupItems.find((a) => a.is_selected);
        const label = groupItems[0].suggested_filename?.replace(/[-_]\d+\.\w+$/, "") ?? groupKey.slice(0, 8);
        return (
          <div key={groupKey}>
            <div className="flex items-center gap-2 mb-2">
              <span className="text-gray-400 text-sm">{label}</span>
              {selected && <span className="text-xs text-indigo-400">已选</span>}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {groupItems.map((a) => (
                <AssetCard
                  key={a.id}
                  asset={a}
                  onSelect={onSelect}
                  onRevoke={onRevoke}
                  onRegenerate={onRegenerate}
                  selecting={acting === a.id}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
