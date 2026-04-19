"""
JSONB 字段结构定义
=================
为数据库中所有 JSONB 字段定义 Pydantic 模型，用于：
1. API 请求/响应的序列化校验
2. DB 存取时的结构保障
3. 前端 TypeScript 类型生成的参照

每个模型对应一个数据库表的某个 JSONB 字段。
"""

from __future__ import annotations
from typing import Optional
from pydantic import BaseModel, Field


# ══════════════════════════════════════════════════
# projects.series_bible
# ══════════════════════════════════════════════════

class VillainLevelDef(BaseModel):
    level_id: str                        # "L1_外门弟子"
    description: str                     # "外门弟子、杂役弟子、低阶同门"


class ChapterDef(BaseModel):
    chapter_name: str                    # "第一章 回归之怒"
    episode_range: str                   # "EP01-05"
    arc: str                             # "重返宗门·逐级碾压"
    core_theme: str                      # "我还活着"
    allowed_villain_levels: list[str]    # ["L1_外门弟子", "L2_内门弟子"]
    forbidden_villain_levels: list[str]  # ["L5_长老团联合"]


class CharacterBibleEntry(BaseModel):
    name: str
    identity: str
    appearance_anchor: str
    personality: str
    abilities: str
    signature_moves: Optional[str] = None
    forbidden: list[str] = Field(default_factory=list)


class SeriesBible(BaseModel):
    worldview: str
    power_system: str = ""
    factions: list[str] = Field(default_factory=list)
    history_background: str = ""
    characters: list[CharacterBibleEntry] = Field(default_factory=list)
    visual_style: dict = Field(default_factory=dict)
    chapters: list[ChapterDef] = Field(default_factory=list)
    villain_levels: list[VillainLevelDef] = Field(default_factory=list)
    pacing_rules: dict = Field(default_factory=dict)


# ══════════════════════════════════════════════════
# projects.book_rules
# ══════════════════════════════════════════════════

class VoiceConfig(BaseModel):
    speaker: str
    voice_desc: str
    age_range: str = ""


class CharacterAppearanceAnchor(BaseModel):
    character_name: str
    anchor_keywords: list[str]
    forbidden: list[str] = Field(default_factory=list)


class BookRules(BaseModel):
    genre_template: str
    style_global_keywords: str
    appearance_anchors: list[CharacterAppearanceAnchor] = Field(default_factory=list)
    scene_color_temps: dict[str, str] = Field(default_factory=dict)
    action_rules: list[str] = Field(default_factory=list)
    voice_configs: list[VoiceConfig] = Field(default_factory=list)
    dialogue_rules: dict = Field(default_factory=dict)
    used_camera_shots: list[str] = Field(default_factory=list)


# ══════════════════════════════════════════════════
# projects.current_focus
# ══════════════════════════════════════════════════

class CompletedEpisodeRecord(BaseModel):
    ep_id: str
    ep_name: str
    villain_name: str
    villain_level: str
    status: str


class CurrentFocus(BaseModel):
    project_stage: str = ""
    next_step: str = ""
    completed_episodes: list[CompletedEpisodeRecord] = Field(default_factory=list)
    pending_items: list[str] = Field(default_factory=list)
    chapter_focus: str = ""
    key_hooks: list[str] = Field(default_factory=list)


# ══════════════════════════════════════════════════
# episodes.screenplay_meta  (YAML frontmatter)
# ══════════════════════════════════════════════════

class CharacterEndState(BaseModel):
    injury: str
    location: str
    emotion: str
    power_shown: str


class ScreenplayMeta(BaseModel):
    ep_id: str
    ep_name: str
    chapter: str
    villain_name: str
    villain_level: str
    prev_ep_end_state: str
    hooks_to_resolve: list[str] = Field(default_factory=list)
    new_hooks_planted: list[str] = Field(default_factory=list)
    character_states_at_end: dict[str, CharacterEndState] = Field(default_factory=dict)


# ══════════════════════════════════════════════════
# episodes.screenplay  (剧本正文)
# ══════════════════════════════════════════════════

class ScreenplaySegment(BaseModel):
    seg_number: int
    seg_name: str
    time_range: str                      # "0-15s"
    scene: str
    visual_description: str
    emotion_beat: str
    voice_markers: str
    plot_function: str


class ScreenplayContext(BaseModel):
    chapter: str
    core_theme: str
    villain_range: str
    prev_ep_state: str
    hooks_to_resolve: list[str] = Field(default_factory=list)


class NewCharacterIntro(BaseModel):
    name: str
    identity: str
    appearance_direction: str
    signature_energy: str = ""
    personality: str = ""
    relation_to_protagonist: str = ""


class Screenplay(BaseModel):
    context: ScreenplayContext
    new_characters: list[NewCharacterIntro] = Field(default_factory=list)
    segments: list[ScreenplaySegment]


# ══════════════════════════════════════════════════
# episodes.dialogue_sheet  (台词表)
# ══════════════════════════════════════════════════

class DialogueLine(BaseModel):
    time_slot: str                       # "0-3s"
    line_type: str                       # "留白" | "旁白" | "台词" | "独白"
    speaker: Optional[str] = None
    content: Optional[str] = None
    plot_function: str = ""


class DialogueSegment(BaseModel):
    seg_number: int
    seg_name: str
    time_range: str
    lines: list[DialogueLine]


class DialogueStats(BaseModel):
    total_oral_lines: int = 0
    total_narration: int = 0
    total_monologue: int = 0
    silent_slots: int = 0
    total_slots: int = 25
    silent_ratio: float = 0.0
    genre_template: str = ""
    golden_line: str = ""


class RepetitionCheck(BaseModel):
    intra_episode_pass: bool = True
    cross_episode_pass: bool = True
    flagged_words: list[str] = Field(default_factory=list)


class DialogueSheet(BaseModel):
    stats: DialogueStats
    repetition_check: RepetitionCheck
    segments: list[DialogueSegment]


# ══════════════════════════════════════════════════
# gate_results.checks / issues
# ══════════════════════════════════════════════════

class GateChecks(BaseModel):
    chapter_consistent: Optional[bool] = None
    dialogue_reasonable: Optional[bool] = None
    asset_complete: Optional[bool] = None
    prompt_compliant: Optional[bool] = None
    timeline_forward: Optional[bool] = None


class GateIssue(BaseModel):
    rule_id: str
    severity: str                        # "blocker" | "warning"
    message: str


class GateResultData(BaseModel):
    checks: GateChecks
    issues: list[GateIssue] = Field(default_factory=list)
    notes: str = ""


# ══════════════════════════════════════════════════
# user_style_memory
# ══════════════════════════════════════════════════

class DialogueEdit(BaseModel):
    episode_id: str
    seg_number: int
    time_slot: str
    original_type: str
    original_speaker: str
    original_content: str
    edited_content: str
    edit_reason: Optional[str] = None
    edited_at: str


class DialogueStyleEdits(BaseModel):
    edits: list[DialogueEdit] = Field(default_factory=list)
    total_edits: int = 0


class StylePreferences(BaseModel):
    preferred_monologue_length: Optional[str] = None
    preferred_oral_style: Optional[str] = None
    disliked_patterns: list[str] = Field(default_factory=list)
    preferred_patterns: list[str] = Field(default_factory=list)
    narration_tone: Optional[str] = None
    golden_line_style: Optional[str] = None
    custom_notes: Optional[str] = None
    last_summarized_at: Optional[str] = None
