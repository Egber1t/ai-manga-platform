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
  approveScript: (id: string) =>
    request<Episode>(`/api/episodes/${id}/approve-script`, { method: "POST" }),
  revokeScriptApproval: (id: string) =>
    request<Episode>(`/api/episodes/${id}/revoke-script-approval`, { method: "POST" }),

  // Assets
  listAssets: (projectId: string) =>
    request<Asset[]>(`/api/assets/by-project/${projectId}`),
  selectAsset: (id: string) =>
    request<Asset>(`/api/assets/${id}/select`, { method: "PATCH" }),
  revokeAssetSelection: (id: string) =>
    request<Asset>(`/api/assets/${id}/revoke-selection`, { method: "POST" }),
  regenerateAsset: (id: string) =>
    request<Asset>(`/api/assets/${id}/regenerate`, { method: "POST" }),

  // Segments
  getSegment: (id: string) => request<Segment>(`/api/segments/${id}`),
  updatePrompt: (segmentId: string, prompt: string) =>
    request<Segment>(`/api/segments/${segmentId}/prompt`, {
      method: "POST", body: JSON.stringify({ video_prompt: prompt }),
    }),
  generateVideo: (segmentId: string, imageAssetIds: string[], force = false) =>
    request<unknown>(`/api/segments/${segmentId}/generate-video`, {
      method: "POST", body: JSON.stringify({ image_asset_ids: imageAssetIds, force }),
    }),
  regenerateVideo: (segmentId: string, imageAssetIds: string[], force = false) =>
    request<unknown>(`/api/segments/${segmentId}/regenerate-video`, {
      method: "POST", body: JSON.stringify({ image_asset_ids: imageAssetIds, force }),
    }),
  generateTransition: (segmentId: string, firstFrameAssetId: string, lastFrameAssetId: string, prompt: string) =>
    request<unknown>(`/api/segments/${segmentId}/generate-transition`, {
      method: "POST", body: JSON.stringify({ first_frame_asset_id: firstFrameAssetId, last_frame_asset_id: lastFrameAssetId, prompt }),
    }),
  downloadAsset: (assetId: string) =>
    request<{ download_url: string; suggested_filename: string | null; status: string }>(`/api/assets/${assetId}/download`),
  regenerateScript: (episodeId: string) =>
    request<Episode>(`/api/episodes/${episodeId}/regenerate-script`, { method: "POST" }),

  // Assets (generate)
  generateImage: (data: GenerateImageRequest) =>
    request<Asset>("/api/assets/generate-image", { method: "POST", body: JSON.stringify(data) }),
  triggerPoll: async () => {
    const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") ?? "" : "";
    const res = await fetch(`${API_URL}/api/tasks/poll`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(err.detail || res.statusText);
    }
    return res;
  },

  // Character states
  getCharacterStates: (episodeId: string) =>
    request<CharacterStateOut[]>(`/api/character-states/episode/${episodeId}`),
  upsertCharacterStates: (episodeId: string, states: CharacterStateIn[]) =>
    request<CharacterStateOut[]>(`/api/character-states/episode/${episodeId}`, {
      method: "PUT", body: JSON.stringify(states),
    }),

  // image2image (multipart — not using request() helper)
  generateImageFromRef: (formData: FormData) =>
    fetch(`${API_URL}/api/assets/image2image`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${typeof window !== "undefined" ? localStorage.getItem("auth_token") ?? "" : ""}`,
        // NO Content-Type — browser sets it with boundary for multipart
      },
      body: formData,
    }).then(async (res) => {
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: res.statusText }));
        throw new Error(err.detail || res.statusText);
      }
      return res.json() as Promise<Asset>;
    }),

  // Gates
  getGateResults: (episodeId: string) =>
    request<GateResult[]>(`/api/gates/episode/${episodeId}`),
  runGate: (episodeId: string, gate: "gate0" | "gate1" | "gate2" | "gate3") =>
    request<GateResult>(`/api/gates/episode/${episodeId}/${gate}`, { method: "POST" }),

  // Characters
  listCharacters: (projectId: string) =>
    request<Character[]>(`/api/characters/by-project/${projectId}`),
  createCharacter: (data: CharacterCreate) =>
    request<Character>("/api/characters/", { method: "POST", body: JSON.stringify(data) }),
  updateCharacter: (id: string, data: Partial<CharacterCreate>) =>
    request<Character>(`/api/characters/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteCharacter: (id: string) =>
    request<void>(`/api/characters/${id}`, { method: "DELETE" }),

  // Scenes
  listScenes: (projectId: string) =>
    request<Scene[]>(`/api/scenes/by-project/${projectId}`),
  createScene: (data: SceneCreate) =>
    request<Scene>("/api/scenes/", { method: "POST", body: JSON.stringify(data) }),
  updateScene: (id: string, data: Partial<SceneCreate>) =>
    request<Scene>(`/api/scenes/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteScene: (id: string) =>
    request<void>(`/api/scenes/${id}`, { method: "DELETE" }),

  // Delivery
  getEpisodeManifest: (episodeId: string) =>
    request<DeliveryManifest>(`/api/delivery/episode/${episodeId}/manifest`),
  getProjectManifest: (projectId: string) =>
    request<DeliveryManifest>(`/api/delivery/project/${projectId}/manifest`),

  // Style memory
  getStyleMemory: (projectId: string) =>
    request<StyleMemory>(`/api/projects/${projectId}/style-memory`),
  updateStyleMemory: (projectId: string, data: StyleMemoryUpdate) =>
    request<StyleMemory>(`/api/projects/${projectId}/style-memory`, {
      method: "PUT", body: JSON.stringify(data),
    }),

  // Settings
  changePassword: (currentPassword: string, newPassword: string) =>
    request<void>("/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    }),

  // Admin
  listUsers: () => request<AdminUser[]>("/api/admin/users"),
  createUser: (data: UserCreate) =>
    request<AdminUser>("/api/admin/users", { method: "POST", body: JSON.stringify(data) }),
  updateUser: (id: string, data: UserPatch) =>
    request<AdminUser>(`/api/admin/users/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  listAllTasks: (status?: string, limit = 100) =>
    request<AdminTask[]>(`/api/tasks/admin/all${status ? `?status=${status}&limit=${limit}` : `?limit=${limit}`}`),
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
  total_episodes?: number;
  style?: string;
  style_keywords?: string | null;
  series_bible?: Record<string, unknown>;
  book_rules?: Record<string, unknown>;
  current_focus?: Record<string, unknown>;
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
  video_task_id: string | null;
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
  start_scene: string | null;
  end_time: string | null;
  end_scene: string | null;
  same_scene_next: boolean;
  transition_desc: string | null;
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

export interface GenerateImageRequest {
  project_id: string;
  asset_type: "character" | "scene" | "three_view";
  ref_id?: string;
  prompt: string;
  ratio?: string;
  suggested_filename?: string;
}

export interface Asset {
  id: string;
  project_id: string;
  asset_type: string;
  ref_id: string | null;
  file_url: string | null;
  file_path: string | null;
  status: string;
  submit_id: string | null;
  generation_prompt: string | null;
  candidate_group: string | null;
  is_selected: boolean;
  suggested_filename: string | null;
  cdn_expires_at: string | null;
  credit_cost: number;
}

export interface StyleMemory {
  dialogue_style_edits: unknown[];
  style_preferences: Record<string, unknown>;
}

export interface StyleMemoryUpdate {
  dialogue_style_edits?: unknown[];
  style_preferences?: Record<string, unknown>;
}

export interface Character {
  id: string;
  project_id: string;
  name: string;
  appearance: string | null;
  personality: string | null;
  abilities: string | null;
  forbidden: string | null;
  voice_desc: string | null;
}

export interface CharacterCreate {
  project_id: string;
  name: string;
  appearance?: string;
  personality?: string;
  abilities?: string;
  forbidden?: string;
  voice_desc?: string;
}

export interface Scene {
  id: string;
  project_id: string;
  name: string;
  time_of_day: string;
  description: string | null;
  color_temp: string | null;
}

export interface SceneCreate {
  project_id: string;
  name: string;
  time_of_day?: string;
  description?: string;
  color_temp?: string;
}

export interface DeliveryManifest {
  label: string;
  items: {
    episode_id: string;
    ep_id: string;
    ep_order: number;
    seg_number: number;
    seg_name: string;
    duration: number;
    suggested_filename: string;
    video_url: string;
  }[];
  missing_segments: string[];
  total_segments: number;
  ready_segments: number;
  filelist_text: string;
  ffmpeg_command: string;
}

export interface CharacterStateIn {
  character_id: string;
  injury?: string;
  location?: string;
  emotion?: string;
  power_shown?: string;
}

export interface CharacterStateOut {
  id: string;
  episode_id: string;
  character_id: string;
  character_name: string | null;
  injury: string | null;
  location: string | null;
  emotion: string | null;
  power_shown: string | null;
}

export interface AdminUser {
  id: string;
  email: string;
  display_name: string;
  role: string;
  is_active: boolean;
}

export interface UserCreate {
  email: string;
  display_name: string;
  password: string;
  role?: string;
}

export interface UserPatch {
  display_name?: string;
  is_active?: boolean;
  password?: string;
  role?: string;
}

export interface AdminTask {
  id: string;
  project_id: string;
  episode_id: string | null;
  task_type: string;
  api_provider: string;
  api_task_id: string | null;
  status: string;
  error_message: string | null;
  credit_cost: number;
  created_by: string | null;
}

export interface GateIssue {
  level: "blocker" | "warning";
  rule: string;
  message: string;
}

export interface GateResult {
  id: string;
  episode_id: string;
  gate_type: "gate0" | "gate1" | "gate2" | "gate3";
  passed: boolean;
  checks: Record<string, number>;
  issues: GateIssue[];
}
