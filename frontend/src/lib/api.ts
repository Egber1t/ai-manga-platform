const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") : null;
  const res = await fetch(`${API_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options?.headers,
    },
    ...options,
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(error.detail || res.statusText);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const api = {
  // Projects
  listProjects: () => request<Project[]>("/api/projects/"),
  getProject: (id: string) => request<Project>(`/api/projects/${id}`),
  createProject: (data: ProjectCreate) =>
    request<Project>("/api/projects/", { method: "POST", body: JSON.stringify(data) }),
  updateProject: (id: string, data: Partial<Project>) =>
    request<Project>(`/api/projects/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteProject: (id: string) =>
    request<void>(`/api/projects/${id}`, { method: "DELETE" }),

  // Episodes
  listEpisodes: (projectId: string) =>
    request<Episode[]>(`/api/episodes/by-project/${projectId}`),
  getEpisode: (id: string) => request<Episode>(`/api/episodes/${id}`),
  createEpisode: (data: EpisodeCreate) =>
    request<Episode>("/api/episodes/", { method: "POST", body: JSON.stringify(data) }),
  updateEpisode: (id: string, data: Partial<Episode>) =>
    request<Episode>(`/api/episodes/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
};

// Types
export interface Project {
  id: string;
  name: string;
  owner_id: string;
  total_episodes: number;
  style: string;
  style_keywords: string | null;
  series_bible: Record<string, unknown>;
  book_rules: Record<string, unknown>;
  current_focus: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface ProjectCreate {
  name: string;
  owner_id: string;
  total_episodes?: number;
  style?: string;
  series_bible?: Record<string, unknown>;
  book_rules?: Record<string, unknown>;
}

export interface Segment {
  id: string;
  seg_number: number;
  seg_name: string;
  duration: number;
  character_refs: string[] | null;
  scene_refs: string[] | null;
  video_prompt: string | null;
  video_status: string;
  video_url: string | null;
  credit_cost: number;
}

export interface Episode {
  id: string;
  project_id: string;
  ep_id: string;
  ep_name: string | null;
  chapter: string | null;
  ep_order: number;
  status: string;
  screenplay: Record<string, unknown> | null;
  screenplay_meta: Record<string, unknown> | null;
  dialogue_sheet: Record<string, unknown> | null;
  start_time: string | null;
  end_time: string | null;
  same_scene_next: boolean;
  segments: Segment[];
  created_at: string;
  updated_at: string;
}

export interface EpisodeCreate {
  project_id: string;
  ep_id: string;
  ep_name?: string;
  chapter?: string;
  ep_order: number;
  segments?: { seg_number: number; seg_name: string; character_refs?: string[]; scene_refs?: string[] }[];
}
