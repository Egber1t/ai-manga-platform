"use client";

import { useEffect, useState } from "react";
import { api, type AdminUser } from "@/lib/api";

function UserRow({
  user,
  onUpdated,
}: {
  user: AdminUser;
  onUpdated: (u: AdminUser) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    display_name: user.display_name,
    role: user.role,
    password: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const patch: { display_name?: string; role?: string; password?: string } = {};
      if (form.display_name !== user.display_name) patch.display_name = form.display_name;
      if (form.role !== user.role) patch.role = form.role;
      if (form.password) patch.password = form.password;
      const updated = await api.updateUser(user.id, patch);
      onUpdated(updated);
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive() {
    setSaving(true);
    try {
      const updated = await api.updateUser(user.id, { is_active: !user.is_active });
      onUpdated(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败");
    } finally {
      setSaving(false);
    }
  }

  return (
    <tr className={`border-b border-gray-800 text-sm ${!user.is_active ? "opacity-50" : ""}`}>
      <td className="px-4 py-3 text-white">{user.display_name}</td>
      <td className="px-4 py-3 text-gray-400">{user.email}</td>
      <td className="px-4 py-3">
        <span className={`px-2 py-0.5 rounded text-xs ${user.role === "admin" ? "bg-purple-900 text-purple-300" : "bg-gray-800 text-gray-400"}`}>
          {user.role}
        </span>
      </td>
      <td className="px-4 py-3">
        <span className={`px-2 py-0.5 rounded text-xs ${user.is_active ? "bg-green-900 text-green-300" : "bg-gray-800 text-gray-500"}`}>
          {user.is_active ? "活跃" : "已禁用"}
        </span>
      </td>
      <td className="px-4 py-3">
        {editing ? (
          <div className="flex flex-col gap-2 py-1">
            <input
              value={form.display_name}
              onChange={(e) => setForm((p) => ({ ...p, display_name: e.target.value }))}
              className="px-2 py-1 bg-gray-800 border border-gray-700 rounded text-white text-xs w-32"
              placeholder="显示名"
            />
            <select
              value={form.role}
              onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
              className="px-2 py-1 bg-gray-800 border border-gray-700 rounded text-white text-xs"
            >
              <option value="editor">editor</option>
              <option value="admin">admin</option>
            </select>
            <input
              type="password"
              value={form.password}
              onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
              className="px-2 py-1 bg-gray-800 border border-gray-700 rounded text-white text-xs w-32"
              placeholder="新密码（可留空）"
            />
            {error && <p className="text-red-400 text-xs">{error}</p>}
            <div className="flex gap-1">
              <button onClick={handleSave} disabled={saving} className="px-2 py-1 bg-indigo-700 hover:bg-indigo-600 text-white text-xs rounded disabled:opacity-50">
                {saving ? "..." : "保存"}
              </button>
              <button onClick={() => { setEditing(false); setForm({ display_name: user.display_name, role: user.role, password: "" }); }} className="px-2 py-1 bg-gray-700 hover:bg-gray-600 text-gray-300 text-xs rounded">
                取消
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            <button onClick={() => setEditing(true)} className="text-gray-500 hover:text-gray-300 text-xs">编辑</button>
            <button onClick={handleToggleActive} disabled={saving} className="text-gray-500 hover:text-yellow-400 text-xs disabled:opacity-50">
              {user.is_active ? "禁用" : "启用"}
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [newForm, setNewForm] = useState({ email: "", display_name: "", password: "", role: "editor" });
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.listUsers().then((us) => { if (!cancelled) setUsers(us); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : "加载失败"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    try {
      const user = await api.createUser(newForm);
      setUsers((prev) => [...prev, user]);
      setNewForm({ email: "", display_name: "", password: "", role: "editor" });
      setShowAdd(false);
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : "创建失败");
    } finally {
      setCreating(false);
    }
  }

  if (loading) return <div className="text-gray-400">加载中...</div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-white">用户管理</h1>
        <button
          onClick={() => setShowAdd(true)}
          className="px-4 py-2 bg-indigo-700 hover:bg-indigo-600 text-white text-sm rounded-lg transition-colors"
        >
          + 创建账号
        </button>
      </div>

      {error && <div className="mb-4 text-red-400 text-sm">{error}</div>}

      {showAdd && (
        <form onSubmit={handleCreate} className="mb-6 p-5 bg-gray-900 border border-gray-700 rounded-xl space-y-3 max-w-md">
          <h2 className="text-white font-medium">新建账号</h2>
          <input
            required type="email" placeholder="邮箱"
            value={newForm.email}
            onChange={(e) => setNewForm((p) => ({ ...p, email: e.target.value }))}
            className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-sm focus:outline-none focus:border-indigo-500"
          />
          <input
            required placeholder="显示名"
            value={newForm.display_name}
            onChange={(e) => setNewForm((p) => ({ ...p, display_name: e.target.value }))}
            className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-sm focus:outline-none focus:border-indigo-500"
          />
          <input
            required type="password" placeholder="密码"
            value={newForm.password}
            onChange={(e) => setNewForm((p) => ({ ...p, password: e.target.value }))}
            className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-sm focus:outline-none focus:border-indigo-500"
          />
          <select
            value={newForm.role}
            onChange={(e) => setNewForm((p) => ({ ...p, role: e.target.value }))}
            className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-sm"
          >
            <option value="editor">editor</option>
            <option value="admin">admin</option>
          </select>
          {createError && <p className="text-red-400 text-xs">{createError}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={creating} className="px-4 py-2 bg-indigo-700 hover:bg-indigo-600 disabled:opacity-50 text-white text-sm rounded-lg">
              {creating ? "创建中..." : "创建"}
            </button>
            <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-gray-300 text-sm rounded-lg">
              取消
            </button>
          </div>
        </form>
      )}

      <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="text-left text-gray-500 text-xs border-b border-gray-800">
              <th className="px-4 py-3">显示名</th>
              <th className="px-4 py-3">邮箱</th>
              <th className="px-4 py-3">角色</th>
              <th className="px-4 py-3">状态</th>
              <th className="px-4 py-3">操作</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <UserRow
                key={u.id}
                user={u}
                onUpdated={(updated) =>
                  setUsers((prev) => prev.map((x) => x.id === updated.id ? updated : x))
                }
              />
            ))}
          </tbody>
        </table>
        {users.length === 0 && (
          <p className="px-4 py-8 text-center text-gray-600 text-sm">暂无用户</p>
        )}
      </div>
    </div>
  );
}
