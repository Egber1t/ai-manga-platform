"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { api, type Project, type Character, type Scene, type StyleMemory } from "@/lib/api";

type Tab = "settings" | "characters" | "scenes" | "style_memory";

// ── Settings tab ──────────────────────────────────────────────────────────

function JsonTextarea({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const [valid, setValid] = useState(true);
  return (
    <div>
      <label className="block text-sm text-gray-400 mb-1.5">{label}</label>
      {hint && <p className="text-xs text-gray-600 mb-1">{hint}</p>}
      <textarea
        rows={6}
        value={value}
        spellCheck={false}
        onChange={(e) => {
          onChange(e.target.value);
          try { JSON.parse(e.target.value); setValid(true); } catch { setValid(false); }
        }}
        className={`w-full px-3 py-2 bg-gray-900 border rounded-lg text-white text-xs font-mono resize-y focus:outline-none ${
          valid ? "border-gray-700 focus:border-indigo-500" : "border-red-600"
        }`}
      />
      {!valid && <p className="text-red-400 text-xs mt-0.5">JSON 格式无效</p>}
    </div>
  );
}

function SettingsTab({ project, onSaved }: { project: Project; onSaved: (p: Project) => void }) {
  const [form, setForm] = useState({
    name: project.name,
    style: project.style,
    style_keywords: project.style_keywords ?? "",
    total_episodes: String(project.total_episodes),
  });
  const [seriesBible, setSeriesBible] = useState(
    project.series_bible ? JSON.stringify(project.series_bible, null, 2) : "{}"
  );
  const [bookRules, setBookRules] = useState(
    project.book_rules ? JSON.stringify(project.book_rules, null, 2) : "{}"
  );
  const [currentFocus, setCurrentFocus] = useState(
    project.current_focus ? JSON.stringify(project.current_focus, null, 2) : "{}"
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function set(field: string, value: string) {
    setForm((p) => ({ ...p, [field]: value }));
    setSaved(false);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    let bibleObj: Record<string, unknown>, rulesObj: Record<string, unknown>, focusObj: Record<string, unknown>;
    try { bibleObj = JSON.parse(seriesBible); } catch { setError("系列圣经 JSON 格式无效"); return; }
    try { rulesObj = JSON.parse(bookRules); } catch { setError("画面规范 JSON 格式无效"); return; }
    try { focusObj = JSON.parse(currentFocus); } catch { setError("当前焦点 JSON 格式无效"); return; }
    setSaving(true);
    setError(null);
    try {
      const updated = await api.updateProject(project.id, {
        name: form.name,
        style: form.style,
        style_keywords: form.style_keywords || null,
        total_episodes: parseInt(form.total_episodes, 10) || project.total_episodes,
        series_bible: bibleObj,
        book_rules: rulesObj,
        current_focus: focusObj,
      });
      onSaved(updated);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="max-w-2xl space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm text-gray-400 mb-1.5">项目名称</label>
          <input
            type="text"
            required
            value={form.name}
            onChange={(e) => set("name", e.target.value)}
            className="w-full px-3 py-2.5 bg-gray-900 border border-gray-700 rounded-lg text-white focus:outline-none focus:border-indigo-500"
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
        <div>
          <label className="block text-sm text-gray-400 mb-1.5">风格</label>
          <input
            type="text"
            value={form.style}
            onChange={(e) => set("style", e.target.value)}
            className="w-full px-3 py-2.5 bg-gray-900 border border-gray-700 rounded-lg text-white focus:outline-none focus:border-indigo-500"
          />
        </div>
        <div>
          <label className="block text-sm text-gray-400 mb-1.5">风格关键词</label>
          <input
            type="text"
            value={form.style_keywords}
            onChange={(e) => set("style_keywords", e.target.value)}
            className="w-full px-3 py-2.5 bg-gray-900 border border-gray-700 rounded-lg text-white placeholder-gray-600 focus:outline-none focus:border-indigo-500"
          />
        </div>
      </div>
      <JsonTextarea
        label="系列圣经 (series_bible)"
        hint='例：{"protagonist": "...", "world": "...", "tone": "..."}'
        value={seriesBible}
        onChange={(v) => { setSeriesBible(v); setSaved(false); }}
      />
      <JsonTextarea
        label="画面规范 (book_rules)"
        hint='例：{"forbidden": ["..."], "style_notes": "...", "chapter_rules": {}}'
        value={bookRules}
        onChange={(v) => { setBookRules(v); setSaved(false); }}
      />
      <JsonTextarea
        label="当前焦点 (current_focus)"
        hint='例：{"current_chapter": "...", "next_episode_direction": "...", "completed_episodes": []}'
        value={currentFocus}
        onChange={(v) => { setCurrentFocus(v); setSaved(false); }}
      />
      {error && <p className="text-red-400 text-sm">{error}</p>}
      <button
        type="submit"
        disabled={saving}
        className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg font-medium transition-colors"
      >
        {saving ? "保存中..." : saved ? "已保存 ✓" : "保存"}
      </button>
    </form>
  );
}


// ── Character card ────────────────────────────────────────────────────────

const CHAR_FIELDS: { key: keyof Character; label: string; placeholder: string }[] = [
  { key: "appearance", label: "外形", placeholder: "外貌描述" },
  { key: "personality", label: "性格", placeholder: "性格特点" },
  { key: "abilities", label: "能力", placeholder: "技能 / 能力" },
  { key: "forbidden", label: "禁止动作", placeholder: "画面中禁止出现的动作或元素" },
  { key: "voice_desc", label: "声音描述", placeholder: "声音特征" },
];

function CharacterCard({
  char,
  onUpdated,
  onDeleted,
}: {
  char: Character;
  onUpdated: (c: Character) => void;
  onDeleted: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ ...char });
  const [saving, setSaving] = useState(false);

  function handleField(key: string, value: string) {
    setForm((p) => ({ ...p, [key]: value }));
  }

  async function handleSave() {
    setSaving(true);
    try {
      const updated = await api.updateCharacter(char.id, {
        name: form.name,
        appearance: form.appearance ?? undefined,
        personality: form.personality ?? undefined,
        abilities: form.abilities ?? undefined,
        forbidden: form.forbidden ?? undefined,
        voice_desc: form.voice_desc ?? undefined,
      });
      onUpdated(updated);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!confirm(`删除角色"${char.name}"？`)) return;
    await api.deleteCharacter(char.id);
    onDeleted(char.id);
  }

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
      {editing ? (
        <div className="space-y-3">
          <input
            value={form.name}
            onChange={(e) => handleField("name", e.target.value)}
            className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white text-sm focus:outline-none focus:border-indigo-500"
            placeholder="角色名"
          />
          {CHAR_FIELDS.map(({ key, label, placeholder }) => (
            <div key={key}>
              <label className="block text-xs text-gray-500 mb-1">{label}</label>
              <textarea
                rows={2}
                value={(form[key] as string) ?? ""}
                onChange={(e) => handleField(key, e.target.value)}
                placeholder={placeholder}
                className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white text-sm resize-none focus:outline-none focus:border-indigo-500"
              />
            </div>
          ))}
          <div className="flex gap-2">
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm rounded-lg transition-colors"
            >
              {saving ? "保存中..." : "保存"}
            </button>
            <button
              onClick={() => { setForm({ ...char }); setEditing(false); }}
              className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm rounded-lg transition-colors"
            >
              取消
            </button>
          </div>
        </div>
      ) : (
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-white font-medium">{char.name}</span>
            <div className="flex gap-2">
              <button
                onClick={() => setEditing(true)}
                className="text-gray-500 hover:text-gray-300 text-sm transition-colors"
              >
                编辑
              </button>
              <button
                onClick={handleDelete}
                className="text-gray-600 hover:text-red-400 text-sm transition-colors"
              >
                删除
              </button>
            </div>
          </div>
          {char.appearance && (
            <p className="text-gray-500 text-xs mt-1">外形: {char.appearance}</p>
          )}
          {char.personality && (
            <p className="text-gray-500 text-xs mt-0.5">性格: {char.personality}</p>
          )}
        </div>
      )}
    </div>
  );
}


// ── Characters tab ────────────────────────────────────────────────────────

function CharactersTab({ projectId }: { projectId: string }) {
  const [characters, setCharacters] = useState<Character[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.listCharacters(projectId).then((cs) => {
      if (!cancelled) setCharacters(cs);
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [projectId]);

  async function handleAdd() {
    if (!newName.trim()) return;
    setSaving(true);
    try {
      const char = await api.createCharacter({ project_id: projectId, name: newName.trim() });
      setCharacters((prev) => [...prev, char]);
      setNewName("");
      setAdding(false);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="text-gray-500 text-sm">加载中...</div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <span className="text-gray-400 text-sm">{characters.length} 个角色</span>
        <button
          onClick={() => setAdding(true)}
          className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-600 text-white text-sm rounded-lg transition-colors"
        >
          + 添加角色
        </button>
      </div>

      {adding && (
        <div className="mb-4 flex gap-2">
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
            placeholder="角色名"
            className="flex-1 px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white text-sm focus:outline-none focus:border-indigo-500"
          />
          <button
            onClick={handleAdd}
            disabled={saving || !newName.trim()}
            className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm rounded-lg transition-colors"
          >
            {saving ? "..." : "添加"}
          </button>
          <button
            onClick={() => { setAdding(false); setNewName(""); }}
            className="px-3 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm rounded-lg transition-colors"
          >
            取消
          </button>
        </div>
      )}

      {characters.length === 0 && !adding && (
        <p className="text-gray-600 text-sm">暂无角色，点击&ldquo;添加角色&rdquo;创建第一个</p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {characters.map((c) => (
          <CharacterCard
            key={c.id}
            char={c}
            onUpdated={(updated) =>
              setCharacters((prev) => prev.map((x) => x.id === updated.id ? updated : x))
            }
            onDeleted={(id) =>
              setCharacters((prev) => prev.filter((x) => x.id !== id))
            }
          />
        ))}
      </div>
    </div>
  );
}


// ── Scene card ────────────────────────────────────────────────────────────

function SceneCard({
  scene,
  onUpdated,
  onDeleted,
}: {
  scene: Scene;
  onUpdated: (s: Scene) => void;
  onDeleted: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ ...scene });
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      const updated = await api.updateScene(scene.id, {
        name: form.name,
        time_of_day: form.time_of_day,
        description: form.description ?? undefined,
        color_temp: form.color_temp ?? undefined,
      });
      onUpdated(updated);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!confirm(`删除场景"${scene.name}"？`)) return;
    await api.deleteScene(scene.id);
    onDeleted(scene.id);
  }

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
      {editing ? (
        <div className="space-y-3">
          <input
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white text-sm focus:outline-none focus:border-indigo-500"
            placeholder="场景名"
          />
          <input
            value={form.time_of_day}
            onChange={(e) => setForm((p) => ({ ...p, time_of_day: e.target.value }))}
            className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white text-sm focus:outline-none focus:border-indigo-500"
            placeholder="时段（例：白天、夜间）"
          />
          <textarea
            rows={2}
            value={form.description ?? ""}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            placeholder="场景描述"
            className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white text-sm resize-none focus:outline-none focus:border-indigo-500"
          />
          <input
            value={form.color_temp ?? ""}
            onChange={(e) => setForm((p) => ({ ...p, color_temp: e.target.value }))}
            className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white text-sm focus:outline-none focus:border-indigo-500"
            placeholder="色温（例：暖黄、冷蓝）"
          />
          <div className="flex gap-2">
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm rounded-lg transition-colors"
            >
              {saving ? "保存中..." : "保存"}
            </button>
            <button
              onClick={() => { setForm({ ...scene }); setEditing(false); }}
              className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm rounded-lg transition-colors"
            >
              取消
            </button>
          </div>
        </div>
      ) : (
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-white font-medium">{scene.name}</span>
            <div className="flex gap-2">
              <button onClick={() => setEditing(true)} className="text-gray-500 hover:text-gray-300 text-sm transition-colors">编辑</button>
              <button onClick={handleDelete} className="text-gray-600 hover:text-red-400 text-sm transition-colors">删除</button>
            </div>
          </div>
          {scene.time_of_day && <p className="text-gray-500 text-xs">时段: {scene.time_of_day}</p>}
          {scene.description && <p className="text-gray-500 text-xs mt-0.5">{scene.description}</p>}
        </div>
      )}
    </div>
  );
}


// ── Scenes tab ────────────────────────────────────────────────────────────

function ScenesTab({ projectId }: { projectId: string }) {
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.listScenes(projectId).then((ss) => {
      if (!cancelled) setScenes(ss);
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [projectId]);

  async function handleAdd() {
    if (!newName.trim()) return;
    setSaving(true);
    try {
      const scene = await api.createScene({ project_id: projectId, name: newName.trim() });
      setScenes((prev) => [...prev, scene]);
      setNewName("");
      setAdding(false);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="text-gray-500 text-sm">加载中...</div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <span className="text-gray-400 text-sm">{scenes.length} 个场景</span>
        <button
          onClick={() => setAdding(true)}
          className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-600 text-white text-sm rounded-lg transition-colors"
        >
          + 添加场景
        </button>
      </div>

      {adding && (
        <div className="mb-4 flex gap-2">
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
            placeholder="场景名"
            className="flex-1 px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white text-sm focus:outline-none focus:border-indigo-500"
          />
          <button
            onClick={handleAdd}
            disabled={saving || !newName.trim()}
            className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm rounded-lg transition-colors"
          >
            {saving ? "..." : "添加"}
          </button>
          <button
            onClick={() => { setAdding(false); setNewName(""); }}
            className="px-3 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm rounded-lg transition-colors"
          >
            取消
          </button>
        </div>
      )}

      {scenes.length === 0 && !adding && (
        <p className="text-gray-600 text-sm">暂无场景，点击&ldquo;添加场景&rdquo;创建第一个</p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {scenes.map((s) => (
          <SceneCard
            key={s.id}
            scene={s}
            onUpdated={(updated) =>
              setScenes((prev) => prev.map((x) => x.id === updated.id ? updated : x))
            }
            onDeleted={(id) =>
              setScenes((prev) => prev.filter((x) => x.id !== id))
            }
          />
        ))}
      </div>
    </div>
  );
}


// ── Style Memory tab ──────────────────────────────────────────────────────

function StyleMemoryTab({ projectId }: { projectId: string }) {
  const [mem, setMem] = useState<StyleMemory | null>(null);
  const [loading, setLoading] = useState(true);
  const [editsText, setEditsText] = useState("[]");
  const [prefsText, setPrefsText] = useState("{}");
  const [editsValid, setEditsValid] = useState(true);
  const [prefsValid, setPrefsValid] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.getStyleMemory(projectId).then((m) => {
      if (cancelled) return;
      setMem(m);
      setEditsText(JSON.stringify(m.dialogue_style_edits, null, 2));
      setPrefsText(JSON.stringify(m.style_preferences, null, 2));
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [projectId]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    let editsObj: unknown[], prefsObj: Record<string, unknown>;
    try { editsObj = JSON.parse(editsText); if (!Array.isArray(editsObj)) throw new Error(); }
    catch { setError("对话风格编辑 JSON 格式无效（需要数组）"); return; }
    try { prefsObj = JSON.parse(prefsText); }
    catch { setError("风格偏好 JSON 格式无效"); return; }
    setSaving(true);
    setError(null);
    try {
      const updated = await api.updateStyleMemory(projectId, {
        dialogue_style_edits: editsObj,
        style_preferences: prefsObj,
      });
      setMem(updated);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="text-gray-500 text-sm">加载中...</div>;

  return (
    <form onSubmit={handleSave} className="max-w-2xl space-y-5">
      <p className="text-gray-500 text-sm">
        风格记忆由 AI 生成对话时自动填充，也可以手动调整。Gate1 在评审剧本时会读取这里的偏好。
      </p>
      <div>
        <label className="block text-sm text-gray-400 mb-1.5">对话风格编辑记录 (dialogue_style_edits)</label>
        <p className="text-xs text-gray-600 mb-1">JSON 数组，每条记录一次人工修改样例</p>
        <textarea
          rows={8}
          value={editsText}
          spellCheck={false}
          onChange={(e) => {
            setEditsText(e.target.value);
            setSaved(false);
            try { const v = JSON.parse(e.target.value); setEditsValid(Array.isArray(v)); } catch { setEditsValid(false); }
          }}
          className={`w-full px-3 py-2 bg-gray-900 border rounded-lg text-white text-xs font-mono resize-y focus:outline-none ${
            editsValid ? "border-gray-700 focus:border-indigo-500" : "border-red-600"
          }`}
        />
        {!editsValid && <p className="text-red-400 text-xs mt-0.5">需要 JSON 数组格式</p>}
      </div>
      <div>
        <label className="block text-sm text-gray-400 mb-1.5">风格偏好设置 (style_preferences)</label>
        <p className="text-xs text-gray-600 mb-1">JSON 对象，键值对描述风格要求</p>
        <textarea
          rows={6}
          value={prefsText}
          spellCheck={false}
          onChange={(e) => {
            setPrefsText(e.target.value);
            setSaved(false);
            try { JSON.parse(e.target.value); setPrefsValid(true); } catch { setPrefsValid(false); }
          }}
          className={`w-full px-3 py-2 bg-gray-900 border rounded-lg text-white text-xs font-mono resize-y focus:outline-none ${
            prefsValid ? "border-gray-700 focus:border-indigo-500" : "border-red-600"
          }`}
        />
        {!prefsValid && <p className="text-red-400 text-xs mt-0.5">JSON 格式无效</p>}
      </div>
      {error && <p className="text-red-400 text-sm">{error}</p>}
      <button
        type="submit"
        disabled={saving || !mem}
        className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg font-medium transition-colors"
      >
        {saving ? "保存中..." : saved ? "已保存 ✓" : "保存"}
      </button>
    </form>
  );
}


// ── Main page ─────────────────────────────────────────────────────────────

export default function BiblePage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("settings");

  useEffect(() => {
    let cancelled = false;
    api.getProject(projectId).then((p) => {
      if (!cancelled) setProject(p);
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [projectId]);

  if (loading) return <div className="text-gray-400">加载中...</div>;
  if (!project) return <div className="text-red-400">项目不存在</div>;

  const TABS: { id: Tab; label: string }[] = [
    { id: "settings", label: "项目设置" },
    { id: "characters", label: "角色" },
    { id: "scenes", label: "场景" },
    { id: "style_memory", label: "风格记忆" },
  ];

  return (
    <div>
      <div className="mb-6">
        <Link
          href={`/projects/${projectId}`}
          className="text-gray-500 hover:text-gray-300 text-sm transition-colors"
        >
          ← {project.name}
        </Link>
        <h1 className="text-2xl font-bold text-white mt-2">系列圣经</h1>
      </div>

      <div className="flex gap-1 mb-6 border-b border-gray-800">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px ${
              tab === id
                ? "border-indigo-500 text-white"
                : "border-transparent text-gray-500 hover:text-gray-300"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "settings" && (
        <SettingsTab project={project} onSaved={setProject} />
      )}
      {tab === "characters" && (
        <CharactersTab projectId={projectId} />
      )}
      {tab === "scenes" && (
        <ScenesTab projectId={projectId} />
      )}
      {tab === "style_memory" && (
        <StyleMemoryTab projectId={projectId} />
      )}
    </div>
  );
}
