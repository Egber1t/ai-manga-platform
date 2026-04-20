# -*- coding: utf-8 -*-
"""
Gate check logic (pure, no DB access).

Gate0 and Gate1 receive already-loaded data from the router.
Gate2 and Gate3 are fully self-contained.

All check functions return lists of issue dicts:
  {"level": "blocker"|"warning", "rule": "R08", "message": "..."}
"""

import re
from collections import Counter, defaultdict

# ── Gate2: prompt compliance (static regex scan) ─────────────────────────
# Migrated verbatim from auto_submit.py PROMPT_RULES.

_GATE2_RULES = [
    ("R08", r"\u5feb\u901f|\u8fc5\u901f|\u98de\u901f|\u9ad8\u901f",
     "含高速词，改为慢动作或匀速缓慢", True),
    ("R09", r"\u4e24\u4eba(?!.*\u76f8\u8ddd)",
     "双角色未写距离，补两人相距约X米中间有明确空白距离", True),
    ("R10", r'\uff1a(?:\u201c[^\u201d]{7,}\u201d|"[^"]{7,}")',
     "单段口型对白超6字，拆分到多个时间段", True),
    ("R11", r"\u624b\u90e8\u7279\u5199|\u624b\u6307\u7ec6\u8282",
     "禁止手部特写", True),
    ("R14", r"\u53e0\u5316|\u6eb6\u89e3",
     "含溶解词，转场必须用硬切", True),
    ("R15", r"\d+-\d+s\uff1a(?:(?!\u6447\u52a8|\u8df3\u52a8|\u98d8\u52a8|\u7c92\u5b50|\u6d41\u52a8|\u6643\u52a8).){0,60}$",
     "时间段可能缺少动态元素", False),
]


def check_gate2_prompt(prompt_text: str, label: str) -> dict:
    issues = []
    has_blocker = False
    for rule_id, pattern, message, is_blocker in _GATE2_RULES:
        if re.search(pattern, prompt_text, re.MULTILINE):
            level = "blocker" if is_blocker else "warning"
            issues.append({"level": level, "rule": rule_id, "message": message})
            if is_blocker:
                has_blocker = True
    return {"label": label, "passed": not has_blocker, "issues": issues}


# ── Gate3: timeline continuity check ─────────────────────────────────────

_TIME_ORDER = [
    "\u6df1\u591c", "\u591c\u95f4", "\u51cc\u6668", "\u6e05\u6668",
    "\u4e0a\u5348", "\u767d\u5929", "\u4e0b\u5348", "\u9ec4\u660f", "\u508d\u665a",
]


def _time_rank(t: str) -> int:
    for i, tok in enumerate(_TIME_ORDER):
        if tok in (t or ""):
            return i
    return -1


def check_gate3_timeline(
    episode_id: str,
    current_start_time: str | None,
    prev_end_time: str | None,
    prev_end_scene: str | None,
    current_start_scene: str | None,
    same_scene_next: bool,
    has_failed_tasks: bool,
    has_unresolved_blockers: bool,
    missing_video_urls: list[str],
) -> dict:
    issues = []
    r_prev = _time_rank(prev_end_time or "")
    r_cur = _time_rank(current_start_time or "")
    if r_prev != -1 and r_cur != -1 and r_cur < r_prev:
        issues.append({
            "level": "blocker", "rule": "R01",
            "message": f"时间倒退：上集结尾 {prev_end_time!r} → 本集开场 {current_start_time!r}",
        })
    if prev_end_scene and current_start_scene and not same_scene_next:
        if prev_end_scene == current_start_scene:
            issues.append({
                "level": "blocker", "rule": "R02",
                "message": "开场场景与上集结尾相同，但 same_scene_next 未设为 true",
            })
    if has_failed_tasks:
        issues.append({"level": "blocker", "rule": "R03", "message": "本集存在失败任务，无法交付"})
    if has_unresolved_blockers:
        issues.append({"level": "blocker", "rule": "R04", "message": "存在未处理的 Gate blocker"})
    for seg_label in missing_video_urls:
        issues.append({"level": "blocker", "rule": "R05", "message": f"视频 URL 缺失：{seg_label}"})
    return {
        "label": episode_id,
        "passed": not any(i["level"] == "blocker" for i in issues),
        "issues": issues,
    }


# ── Gate0: screenplay + dialogue checks ──────────────────────────────────

def check_gate0_meta(
    screenplay_meta: dict | None,
    series_bible: dict | None,
) -> list[dict]:
    """
    Frontmatter completeness + villain level constraint.
    series_bible.chapters expected: [{name, max_villain_level, ...}]
    screenplay_meta expected: {villain_level, villain_name, character_states, ...}
    """
    issues = []
    meta = screenplay_meta or {}

    for field in ("villain_level", "villain_name", "character_states"):
        if field not in meta:
            issues.append({
                "level": "blocker", "rule": "G0-FM",
                "message": f"screenplay_meta missing required field: {field}",
            })

    villain_level = meta.get("villain_level")
    chapters = (series_bible or {}).get("chapters", [])
    if villain_level is not None and chapters:
        for ch in chapters:
            max_vl = ch.get("max_villain_level")
            if max_vl is not None and villain_level > max_vl:
                issues.append({
                    "level": "blocker", "rule": "G0-VL",
                    "message": (
                        f"villain_level {villain_level} exceeds chapter max {max_vl} "
                        f"in chapter {ch.get('name', 'unknown')}"
                    ),
                })
                break

    return issues


def check_gate0_dialogue(
    dialogue_sheet: dict | None,
    prev_dialogue_sheet: dict | None,
    prev2_dialogue_sheet: dict | None,
) -> list[dict]:
    """
    Dialogue repetition, voice conflicts, and intent declarations.

    dialogue_sheet expected:
      {"lines": [{"time_range": "0-3s",
                  "voice_type": "dialogue"|"monologue"|"narration"|null,
                  "speaker": str, "text": str, "alone": bool}, ...]}

    Unknown or missing structure skips individual checks gracefully.
    """
    issues = []
    lines = (dialogue_sheet or {}).get("lines", [])
    if not lines:
        return issues

    # Voice conflict: same time_range has both monologue and dialogue
    by_time: dict = defaultdict(list)
    for ln in lines:
        t = ln.get("time_range", "")
        vt = ln.get("voice_type", "")
        if t and vt:
            by_time[t].append(vt)
    for t, vtypes in by_time.items():
        if "monologue" in vtypes and "dialogue" in vtypes:
            issues.append({
                "level": "blocker", "rule": "G0-VC",
                "message": f"Voice conflict at {t}: both monologue and dialogue in same segment",
            })

    # Scene isolation: character is alone but has lip-sync dialogue
    for ln in lines:
        if ln.get("alone") and ln.get("voice_type") == "dialogue":
            issues.append({
                "level": "blocker", "rule": "G0-SI",
                "message": f"Lip-sync dialogue while character is alone at {ln.get('time_range')}",
            })

    # Intra-episode keyword repetition (CJK word > 2 times)
    all_text = " ".join(ln.get("text", "") for ln in lines)
    words = re.findall(r"[\u4e00-\u9fff]{2,}", all_text)
    for word, count in Counter(words).items():
        if count > 2:
            issues.append({
                "level": "blocker", "rule": "G0-KW",
                "message": f"关键词在本集重复 {count} 次：{word!r}",
            })

    # Cross-episode: exact duplicate lines from prev 2 episodes
    prev_texts: set[str] = set()
    for prev_ds in (prev_dialogue_sheet, prev2_dialogue_sheet):
        for ln in (prev_ds or {}).get("lines", []):
            t = ln.get("text", "").strip()
            if len(t) >= 4:
                prev_texts.add(t)
    for ln in lines:
        t = ln.get("text", "").strip()
        if t in prev_texts:
            issues.append({
                "level": "blocker", "rule": "G0-CE",
                "message": f"台词与前两集重复：{t!r}",
            })

    # Warning: 3+ consecutive voiced segments without visual silence
    voiced_run = 0
    warned = False
    for ln in lines:
        if ln.get("voice_type") in ("dialogue", "monologue", "narration"):
            voiced_run += 1
            if voiced_run >= 3 and not warned:
                issues.append({
                    "level": "warning", "rule": "G0-VS",
                    "message": "连续3段以上有配音，缺少纯画面留白",
                })
                warned = True
        else:
            voiced_run = 0

    return issues


def check_gate0_character_continuity(
    screenplay_meta: dict | None,
    prev_character_states: list[dict],
) -> list[dict]:
    """
    Opening character states must match previous episode's ending states.
    prev_character_states: [{character_name, location, injury, emotion, power_shown}]
    screenplay_meta.character_states: {char_name: {location, ...}}
    """
    issues = []
    cur_states = (screenplay_meta or {}).get("character_states", {})
    if not cur_states or not prev_character_states:
        return issues

    prev_by_name = {s.get("character_name", ""): s for s in prev_character_states}
    for char_name, cur_state in (cur_states if isinstance(cur_states, dict) else {}).items():
        prev = prev_by_name.get(char_name)
        if prev and cur_state.get("location") and prev.get("location"):
            if cur_state["location"] != prev["location"]:
                issues.append({
                    "level": "warning", "rule": "G0-CC",
                    "message": (
                        f"{char_name} 位置不连续："
                        f"上集结尾 {prev['location']!r} → 本集开场 {cur_state['location']!r}"
                    ),
                })
    return issues


# ── Gate1: asset completeness checks ─────────────────────────────────────

def check_gate1_coverage(
    segments: list[dict],
    assets_by_type: dict[str, list[dict]],
) -> list[dict]:
    """
    Every segment must have all required character and scene assets selected.

    segments: [{seg_number, character_refs: [str], scene_refs: [str]}]
    assets_by_type: {
      "character": [{ref_id: str, status, is_selected}],
      "scene":     [{ref_id: str, status, is_selected}],
    }
    """
    issues = []

    selected_char_refs = {
        str(a["ref_id"]) for a in assets_by_type.get("character", [])
        if a.get("is_selected") and a.get("status") == "succeeded" and a.get("ref_id")
    }
    selected_scene_refs = {
        str(a["ref_id"]) for a in assets_by_type.get("scene", [])
        if a.get("is_selected") and a.get("status") == "succeeded" and a.get("ref_id")
    }

    for seg in segments:
        label = f"seg{seg.get('seg_number', '?')}"
        for char_ref in (seg.get("character_refs") or []):
            if char_ref not in selected_char_refs:
                issues.append({
                    "level": "blocker", "rule": "G1-CM",
                    "message": f"{label}: 缺少角色素材 {char_ref!r}（未选择或未生成）",
                })
        for scene_ref in (seg.get("scene_refs") or []):
            if scene_ref not in selected_scene_refs:
                issues.append({
                    "level": "blocker", "rule": "G1-SM",
                    "message": f"{label}: 缺少场景素材 {scene_ref!r}（未选择或未生成）",
                })

    return issues


def check_gate1_any_selected(assets: list[dict]) -> list[dict]:
    """Gate1 卡点3：必须有至少一个素材被选中。"""
    if assets and not any(a.get("is_selected") for a in assets):
        return [{"level": "blocker", "rule": "G1-NS",
                 "message": "尚未选择任何素材（卡点3 未完成）"}]
    return []
