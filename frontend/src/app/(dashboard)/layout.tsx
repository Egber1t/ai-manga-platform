"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [token] = useState(() =>
    typeof window !== "undefined" ? localStorage.getItem("auth_token") : null
  );
  const [userEmail] = useState(() =>
    typeof window !== "undefined"
      ? localStorage.getItem("auth_user_email") || "Signed in"
      : "Signed in"
  );
  const [isAdmin] = useState(() =>
    typeof window !== "undefined"
      ? localStorage.getItem("auth_user_role") === "admin"
      : false
  );
  const router = useRouter();

  useEffect(() => {
    if (!token) {
      router.push("/login");
    }
  }, [router, token]);

  function handleLogout() {
    localStorage.removeItem("auth_token");
    localStorage.removeItem("auth_user_email");
    localStorage.removeItem("auth_user_role");
    router.push("/login");
  }

  if (!token) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-950">
        <div className="text-gray-400">Loading...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-950">
      <nav className="border-b border-gray-800 bg-gray-900/80 backdrop-blur-sm sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 h-14 flex items-center justify-between">
          <Link href="/projects" className="text-white font-bold text-lg">
            AI Manga Platform
          </Link>
          <div className="flex items-center gap-4">
            {isAdmin && (
              <div className="flex gap-3">
                <Link href="/admin/users" className="text-gray-500 hover:text-gray-300 text-sm transition-colors">用户管理</Link>
                <Link href="/admin/tasks" className="text-gray-500 hover:text-gray-300 text-sm transition-colors">任务监控</Link>
              </div>
            )}
            <span className="text-gray-400 text-sm">{userEmail}</span>
            <Link href="/settings" className="text-gray-500 hover:text-gray-300 text-sm transition-colors">
              设置
            </Link>
            <button
              onClick={handleLogout}
              className="text-gray-500 hover:text-gray-300 text-sm transition-colors"
            >
              Sign out
            </button>
          </div>
        </div>
      </nav>
      <main className="max-w-7xl mx-auto px-4 py-6">{children}</main>
    </div>
  );
}
