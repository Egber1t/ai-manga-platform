"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  api,
  type Episode,
  type Character,
  type CharacterStateOut,
  type CharacterStateIn,
} from "@/lib/api";

// ── JSON textarea editor ──────────────────────────────────────────────────

function JsonEditor({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const [valid, setValid] = useState(true);
  function handleChange(v: string) {
    onChange(v);
    try { JSON.parse(v); setValid(true); } catch { setValid(false); }
  }
  return (
    <div>
      <label className="block text-xs text-gray-500 mb-1">{label}</label>
      <textarea
        rows={8}
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        spellCheck={false}
        className={`w-full px-3 py-2 bg-gray-800 border rounded text-white text-xs font-mono resize-y focus:outline-none ${
          valid ? "border-gray-700 focus:border-indigo-500" : "border-red-600"
        }`}
      />
      {!valid && <p className="text-red-400 text-xs mt-0.5">JSON 格式无效</p>}
    </div>
  );
}

// ── Character states section ──────────────────────────────────────────────

function CharacterStatesSection({
  projectId,
  episodeId,
}: {
  projectId: string;
  episodeId: string;
}) {
  const [characters, setCharacters] = useState<Character[]>([]);
  const [states, setStates] = useState<CharacterStateOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, CharacterStateIn>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.listCharacters(projectId),
      api.getCharacterStates(episodeId),
    ]).then(([chars, sts]) => {
      if (cancelled) return;
      setCharacters(chars);
      setStates(sts);
      const d: Record<string, CharacterStateIn> = {};
      chars.forEach((c) => {
        const s = sts.find((x) => x.character_id === c.id);
        d[c.id] = {
          character_id: c.id,
          injury: s?.injury ?? "",
          location: s?.location ?? "",
          emotion: s?.emotion ?? "",
          power_shown: s?.power_shown ?? "",
        };
      });
      setDraft(d);
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [projectId, episodeId]);

  function startEdit() {
    // Refresh draft from latest states
    const d: Record<string, CharacterStateIn> = {};
    characters.forEach((c) => {
      const s = states.find((x) => x.character_id === c.id);
      d[c.id] = {
        character_id: c.id,
        injury: s?.injury ?? "",
        location: s?.location ?? "",
        emotion: s?.emotion ?? "",
        power_shown: s?.power_shown ?? "",
      };
    });
    setDraft(d);
    setEditing(true);
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const payload: CharacterStateIn[] = Object.values(draft).map((d) => ({
        character_id: d.character_id,
        injury: (d.injury as string) || undefined,
        location: (d.location as string) || undefined,
        emotion: (d.emotion as string) || undefined,
        power_shown: (d.power_shown as string) || undefined,
      }));
      const updated = await api.upsertCharacterStates(episodeId, payload);
      setStates(updated);
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="text-gray-500 text-sm">加载角色状态中...</div>;

  if (characters.length === 0) {
    return (
      <div className="text-gray-600 text-sm">
        暂无角色。请先在<Link href={`/projects/${projectId}/bible`} className="text-indigo-400 hover:text-indigo-300 mx-1">系列圣经</Link>中添加角色。
      </div>
    );
  }

  return (
    <section>
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-lg font-semibold text-white">集末角色状态</h2>
        {!editing ? (
          <button onClick={startEdit} className="text-gray-500 hover:text-gray-300 text-sm transition-colors">编辑</button>
        ) : (
          <div className="flex gap-2">
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm rounded transition-colors"
            >
              {saving ? "保存中..." : "保存"}
            </button>
            <button
              onClick={() => setEditing(false)}
              className="px-3 py-1 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm rounded transition-colors"
            >
              取消
            </button>
          </div>
        )}
      </div>
      {error && <p className="text-red-400 text-xs mb-2">{error}</p>}
      <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500 border-b border-gray-800 text-xs">
              <th className="px-3 py-2">角色</th>
              <th className="px-3 py-2">受伤情况</th>
              <th className="px-3 py-2">位置</th>
              <th className="px-3 py-2">情绪</th>
              <th className="px-3 py-2">已展示能力</th>
            </tr>
          </thead>
          <tbody>
            {characters.map((c) => {
              const s = states.find((x) => x.character_id === c.id);
              const d = draft[c.id] ?? { character_id: c.id, injury: "", location: "", emotion: "", power_shown: "" };
              return (
                <tr key={c.id} className="border-b border-gray-900 last:border-0">
                  <td className="px-3 py-2 text-white font-medium whitespace-nowrap">{c.name}</td>
                  {editing ? (
                    <>
                      {(["injury", "location", "emotion", "power_shown"] as const).map((field) => (
                        <td key={field} className="px-2 py-1">
                          <input
                            value={(d[field] as string) ?? ""}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                [c.id]: { ...prev[c.id], [field]: e.target.value },
                              }))
                            }
                            className="w-full min-w-[100px] px-2 py-1 bg-gray-800 border border-gray-700 rounded text-white text-xs focus:outline-none focus:border-indigo-500"
                          />
                        </td>
                      ))}
                    </>
                  ) : (
                    <>
                      <td className="px-3 py-2 text-gray-400 text-xs">{s?.injury || "—"}</td>
                      <td className="px-3 py-2 text-gray-400 text-xs">{s?.location || "—"}</td>
                      <td className="px-3 py-2 text-gray-400 text-xs">{s?.emotion || "—"}</td>
                      <td className="px-3 py-2 text-gray-400 text-xs">{s?.power_shown || "—"}</td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────

export default function ReviewPage() {
  const { projectId, episodeId } = useParams<{ projectId: string; episodeId: string }>();
  const [episode, setEpisode] = useState<Episode | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Edit panel state
  const [showEdit, setShowEdit] = useState(false);
  const [editMeta, setEditMeta] = useState("");
  const [editDialogue, setEditDialogue] = useState("");
  const [editTimeline, setEditTimeline] = useState({
    start_time: "", start_scene: "", end_time: "", end_scene: "",
    same_scene_next: false, transition_desc: "",
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.getEpisode(episodeId).then((ep) => {
      if (!cancelled) setEpisode(ep);
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [episodeId]);

  function openEdit() {
    if (!episode) return;
    setEditMeta(episode.screenplay_meta ? JSON.stringify(episode.screenplay_meta, null, 2) : "{}");
    setEditDialogue(episode.dialogue_sheet ? JSON.stringify(episode.dialogue_sheet, null, 2) : "{}");
    setEditTimeline({
      start_time: episode.start_time ?? "",
      start_scene: episode.start_scene ?? "",
      end_time: episode.end_time ?? "",
      end_scene: episode.end_scene ?? "",
      same_scene_next: episode.same_scene_next,
      transition_desc: episode.transition_desc ?? "",
    });
    setSaveError(null);
    setShowEdit(true);
  }

  async function handleSaveEdit() {
    let metaObj: Record<string, unknown>, dialogueObj: Record<string, unknown>;
    try { metaObj = JSON.parse(editMeta); } catch { setSaveError("剧本元数据 JSON 格式无效"); return; }
    try { dialogueObj = JSON.parse(editDialogue); } catch { setSaveError("台词表 JSON 格式无效"); return; }
    setSaving(true);
    setSaveError(null);
    try {
      const updated = await api.updateEpisode(episodeId, {
        screenplay_meta: metaObj,
        dialogue_sheet: dialogueObj,
        start_time: editTimeline.start_time || null,
        start_scene: editTimeline.start_scene || null,
        end_time: editTimeline.end_time || null,
        end_scene: editTimeline.end_scene || null,
        same_scene_next: editTimeline.same_scene_next,
        transition_desc: editTimeline.transition_desc || null,
      });
      setEpisode(updated);
      setShowEdit(false);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function handleApprove() {
    setActing(true);
    setError(null);
    try {
      const updated = await api.approveScript(episodeId);
      setEpisode(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败");
    } finally {
      setActing(false);
    }
  }

  async function handleRevoke() {
    setActing(true);
    setError(null);
    try {
      const updated = await api.revokeScriptApproval(episodeId);
      setEpisode(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败");
    } finally {
      setActing(false);
    }
  }

  async function handleRegenerateScript() {
    if (!confirm("将状态重置为草稿（内容保留），确认？")) return;
    setActing(true);
    setError(null);
    try {
      const updated = await api.regenerateScript(episodeId);
      setEpisode(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败");
    } finally {
      setActing(false);
    }
  }

  if (loading) return <div className="text-gray-400">加载中...</div>;
  if (!episode) return <div className="text-red-400">集数不存在</div>;

  const meta = episode.screenplay_meta as Record<string, unknown> | null;
  const dialogue = episode.dialogue_sheet as Record<string, unknown> | null;
  const lines = (dialogue?.lines as unknown[]) ?? [];

  const canApprove = ["draft", "screenplay_review", "dialogue_review"].includes(episode.status);
  const canRevoke = ["assets_review", "dialogue_review"].includes(episode.status);

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <Link
            href={`/projects/${projectId}/episodes/${episodeId}`}
            className="text-gray-500 hover:text-gray-300 text-sm transition-colors"
          >
            ← 集数概览
          </Link>
          <h1 className="text-2xl font-bold text-white mt-2">剧本 / 台词审核</h1>
          <p className="text-gray-500 text-sm mt-1">
            状态: <span className="text-white">{episode.status}</span>
          </p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={openEdit}
            className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm rounded-lg transition-colors"
          >
            编辑内容
          </button>
          <button
            onClick={handleRegenerateScript}
            disabled={acting}
            className="px-4 py-2 bg-gray-800 hover:bg-gray-700 disabled:opacity-50 text-gray-400 text-sm rounded-lg transition-colors"
          >
            重置草稿
          </button>
          {canRevoke && (
            <button
              onClick={handleRevoke}
              disabled={acting}
              className="px-4 py-2 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 text-gray-200 text-sm rounded-lg transition-colors"
            >
              撤回审核
            </button>
          )}
          {canApprove && (
            <button
              onClick={handleApprove}
              disabled={acting}
              className="px-4 py-2 bg-green-700 hover:bg-green-600 disabled:opacity-50 text-white text-sm rounded-lg font-medium transition-colors"
            >
              {acting ? "处理中..." : "确认通过 →"}
            </button>
          )}
          {episode.status === "assets_review" && (
            <span className="px-4 py-2 bg-green-900 text-green-300 text-sm rounded-lg">已通过</span>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-4 px-4 py-3 bg-red-950 border border-red-800 rounded-lg text-red-300 text-sm">
          {error}
        </div>
      )}

      {/* Edit panel */}
      {showEdit && (
        <div className="mb-6 p-5 bg-gray-900 border border-gray-700 rounded-xl space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-white font-medium">编辑剧本内容</h3>
            <button onClick={() => setShowEdit(false)} className="text-gray-500 hover:text-gray-300 text-sm">关闭</button>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <JsonEditor label="剧本元数据 (screenplay_meta)" value={editMeta} onChange={setEditMeta} />
            <JsonEditor label="台词表 (dialogue_sheet)" value={editDialogue} onChange={setEditDialogue} />
          </div>
          <div>
            <p className="text-xs text-gray-500 mb-2">时间轴</p>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {(["start_time", "start_scene", "end_time", "end_scene", "transition_desc"] as const).map((f) => (
                <div key={f}>
                  <label className="block text-xs text-gray-500 mb-1">{f}</label>
                  <input
                    value={editTimeline[f]}
                    onChange={(e) => setEditTimeline((p) => ({ ...p, [f]: e.target.value }))}
                    className="w-full px-2 py-1.5 bg-gray-800 border border-gray-700 rounded text-white text-sm focus:outline-none focus:border-indigo-500"
                  />
                </div>
              ))}
              <div className="flex items-end pb-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editTimeline.same_scene_next}
                    onChange={(e) => setEditTimeline((p) => ({ ...p, same_scene_next: e.target.checked }))}
                    className="w-4 h-4"
                  />
                  <span className="text-gray-300 text-sm">same_scene_next</span>
                </label>
              </div>
            </div>
          </div>
          {saveError && <p className="text-red-400 text-xs">{saveError}</p>}
          <div className="flex gap-2">
            <button
              onClick={handleSaveEdit}
              disabled={saving}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm rounded-lg transition-colors"
            >
              {saving ? "保存中..." : "保存"}
            </button>
            <button
              onClick={() => setShowEdit(false)}
              className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm rounded-lg transition-colors"
            >
              取消
            </button>
          </div>
        </div>
      )}

      {/* Read-only display */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <section>
          <h2 className="text-lg font-semibold text-white mb-3">剧本元数据</h2>
          {meta && Object.keys(meta).length > 0 ? (
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-2 text-sm">
              {Object.entries(meta).map(([k, v]) => (
                <div key={k} className="flex gap-2">
                  <span className="text-gray-500 shrink-0 w-32 font-mono text-xs pt-0.5">{k}</span>
                  <span className="text-gray-300 break-all text-xs">
                    {typeof v === "object" ? JSON.stringify(v, null, 2) : String(v)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 text-gray-600 text-sm">
              暂无剧本元数据 · 点击&ldquo;编辑内容&rdquo;录入
            </div>
          )}
        </section>

        <section>
          <h2 className="text-lg font-semibold text-white mb-3">台词表 ({lines.length} 行)</h2>
          {lines.length > 0 ? (
            <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-gray-500 border-b border-gray-800 text-xs">
                    <th className="px-3 py-2 w-20">时段</th>
                    <th className="px-3 py-2 w-20">类型</th>
                    <th className="px-3 py-2 w-16">角色</th>
                    <th className="px-3 py-2">台词</th>
                  </tr>
                </thead>
                <tbody>
                  {(lines as Record<string, unknown>[]).map((ln, i) => (
                    <tr key={i} className="border-b border-gray-900 text-gray-300">
                      <td className="px-3 py-2 font-mono text-xs text-gray-500">{String(ln.time_range ?? "")}</td>
                      <td className="px-3 py-2 text-xs text-gray-500">{String(ln.voice_type ?? "")}</td>
                      <td className="px-3 py-2 text-xs">{String(ln.speaker ?? "")}</td>
                      <td className="px-3 py-2">{String(ln.text ?? "")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 text-gray-600 text-sm">
              暂无台词表 · 点击&ldquo;编辑内容&rdquo;录入
            </div>
          )}
        </section>
      </div>

      {/* Timeline summary */}
      {(episode.start_time || episode.end_time) && (
        <div className="mb-6 p-4 bg-gray-900 border border-gray-800 rounded-xl text-sm">
          <h3 className="text-gray-400 font-medium mb-2">时间轴</h3>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
            {episode.start_time && <div><span className="text-gray-600">开始: </span><span className="text-gray-300">{episode.start_time}</span></div>}
            {episode.start_scene && <div><span className="text-gray-600">开始场景: </span><span className="text-gray-300">{episode.start_scene}</span></div>}
            {episode.end_time && <div><span className="text-gray-600">结束: </span><span className="text-gray-300">{episode.end_time}</span></div>}
            {episode.end_scene && <div><span className="text-gray-600">结束场景: </span><span className="text-gray-300">{episode.end_scene}</span></div>}
            <div><span className="text-gray-600">连续场景: </span><span className="text-gray-300">{episode.same_scene_next ? "是" : "否"}</span></div>
            {episode.transition_desc && <div><span className="text-gray-600">转场: </span><span className="text-gray-300">{episode.transition_desc}</span></div>}
          </div>
        </div>
      )}

      {/* Character states */}
      <CharacterStatesSection projectId={projectId} episodeId={episodeId} />

      <div className="mt-6">
        <Link
          href={`/projects/${projectId}/episodes/${episodeId}/gates`}
          className="text-indigo-400 hover:text-indigo-300 text-sm transition-colors"
        >
          → 运行 Gate0 剧本检查
        </Link>
      </div>
    </div>
  );
}
