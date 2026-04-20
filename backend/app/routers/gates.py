"""
Gate check router.

All four gates follow the same pattern:
  1. Load episode + related data from DB.
  2. Run pure-logic checks from services/gates.py.
  3. Persist a GateResult record (upsert: replace latest result for same gate_type).
  4. Return the result.

Gate results are informational — they do NOT automatically block other operations.
The router for video generation (segments.py) reads Gate2 inline.
Gate3 is checked before delivery (delivery router, Step 7).
"""

import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user
from app.database import get_db
from app.models.asset import Asset
from app.models.character import Character
from app.models.episode import Episode
from app.models.gate_result import CharacterState, GateResult, GenerationTask
from app.models.project import Project
from app.models.scene import Scene
from app.models.segment import Segment
from app.models.user import UserProfile
from app.services.gates import (
    check_gate0_character_continuity,
    check_gate0_dialogue,
    check_gate0_meta,
    check_gate1_any_selected,
    check_gate1_coverage,
    check_gate2_prompt,
    check_gate3_timeline,
)

router = APIRouter()


# ── Schemas ───────────────────────────────────────────────────────────────

class GateResultOut(BaseModel):
    id: uuid.UUID
    episode_id: uuid.UUID
    gate_type: str
    passed: bool
    checks: dict
    issues: list

    model_config = {"from_attributes": True}


# ── Helpers ───────────────────────────────────────────────────────────────

async def _load_episode_with_access(
    episode_id: uuid.UUID, user: UserProfile, db: AsyncSession
) -> tuple[Episode, Project]:
    ep = await db.get(Episode, episode_id)
    if not ep:
        raise HTTPException(404, "Episode not found")
    project = await db.get(Project, ep.project_id)
    if user.role != "admin" and project.owner_id != user.id:
        raise HTTPException(404, "Episode not found")
    return ep, project


async def _prev_episodes(
    ep: Episode, db: AsyncSession, count: int = 2
) -> list[Episode]:
    """Return up to `count` episodes preceding `ep` in the same project, ordered."""
    result = await db.execute(
        select(Episode)
        .where(
            Episode.project_id == ep.project_id,
            Episode.ep_order < ep.ep_order,
        )
        .order_by(Episode.ep_order.desc())
        .limit(count)
    )
    return list(reversed(result.scalars().all()))


async def _upsert_gate_result(
    db: AsyncSession,
    episode_id: uuid.UUID,
    gate_type: str,
    passed: bool,
    checks: dict,
    issues: list,
) -> GateResult:
    """Replace the most recent gate result for (episode_id, gate_type)."""
    existing = await db.execute(
        select(GateResult)
        .where(GateResult.episode_id == episode_id, GateResult.gate_type == gate_type)
        .order_by(GateResult.created_at.desc())
        .limit(1)
    )
    old = existing.scalar_one_or_none()
    if old:
        await db.delete(old)

    gr = GateResult(
        episode_id=episode_id,
        gate_type=gate_type,
        passed=passed,
        checks=checks,
        issues=issues,
    )
    db.add(gr)
    await db.flush()
    return gr


def _issues_to_checks(issues: list[dict]) -> dict:
    """Summarise issue list into a {rule: count} checks dict."""
    from collections import Counter
    return dict(Counter(i["rule"] for i in issues))


# ── Gate0: screenplay + dialogue ──────────────────────────────────────────

@router.post("/episode/{episode_id}/gate0", response_model=GateResultOut)
async def run_gate0(
    episode_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ep, project = await _load_episode_with_access(episode_id, user, db)

    if not ep.screenplay_meta:
        raise HTTPException(422, "Episode has no screenplay_meta yet")

    prev_eps = await _prev_episodes(ep, db, count=2)
    prev1 = prev_eps[-1] if prev_eps else None
    prev2 = prev_eps[-2] if len(prev_eps) >= 2 else None

    # Load previous episode character states with character names
    prev_states: list[dict] = []
    if prev1:
        cs_result = await db.execute(
            select(CharacterState).where(CharacterState.episode_id == prev1.id)
        )
        char_states = cs_result.scalars().all()
        # Batch-load character names
        char_ids = [cs.character_id for cs in char_states]
        if char_ids:
            char_result = await db.execute(
                select(Character).where(Character.id.in_(char_ids))
            )
            char_name_map: dict[uuid.UUID, str] = {
                c.id: c.name for c in char_result.scalars().all()
            }
        else:
            char_name_map = {}
        for cs in char_states:
            prev_states.append({
                "character_name": char_name_map.get(cs.character_id, str(cs.character_id)),
                "injury": cs.injury,
                "location": cs.location,
                "emotion": cs.emotion,
                "power_shown": cs.power_shown,
            })

    issues: list[dict] = []
    issues += check_gate0_meta(ep.screenplay_meta, project.series_bible)
    issues += check_gate0_dialogue(
        ep.dialogue_sheet,
        prev1.dialogue_sheet if prev1 else None,
        prev2.dialogue_sheet if prev2 else None,
    )
    issues += check_gate0_character_continuity(ep.screenplay_meta, prev_states)

    passed = not any(i["level"] == "blocker" for i in issues)
    gr = await _upsert_gate_result(
        db, episode_id, "gate0", passed, _issues_to_checks(issues), issues
    )
    await db.commit()
    await db.refresh(gr)
    return gr


# ── Gate1: asset completeness ─────────────────────────────────────────────

@router.post("/episode/{episode_id}/gate1", response_model=GateResultOut)
async def run_gate1(
    episode_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ep, project = await _load_episode_with_access(episode_id, user, db)

    # Load all segments for this episode
    segs_result = await db.execute(
        select(Segment).where(Segment.episode_id == episode_id).order_by(Segment.seg_number)
    )
    raw_segments = segs_result.scalars().all()

    # Build name→uuid maps for characters and scenes so we can normalize refs
    # (segment.character_refs / scene_refs may store names OR UUID strings)
    char_map_result = await db.execute(
        select(Character).where(Character.project_id == project.id)
    )
    char_name_to_uuid: dict[str, str] = {
        c.name: str(c.id) for c in char_map_result.scalars().all()
    }
    scene_map_result = await db.execute(
        select(Scene).where(Scene.project_id == project.id)
    )
    scene_name_to_uuid: dict[str, str] = {
        s.name: str(s.id) for s in scene_map_result.scalars().all()
    }

    def _normalize_refs(refs: list[str], name_to_uuid: dict[str, str]) -> list[str]:
        """Return refs as UUID strings, converting names when possible."""
        out = []
        for r in refs:
            out.append(name_to_uuid.get(r, r))
        return out

    segments = [
        {
            "seg_number": s.seg_number,
            "character_refs": _normalize_refs(s.character_refs or [], char_name_to_uuid),
            "scene_refs": _normalize_refs(s.scene_refs or [], scene_name_to_uuid),
        }
        for s in raw_segments
    ]

    # Load all project assets
    assets_result = await db.execute(
        select(Asset).where(Asset.project_id == project.id)
    )
    all_assets = assets_result.scalars().all()
    assets_by_type: dict[str, list[dict]] = {"character": [], "scene": [], "three_view": []}
    for a in all_assets:
        entry = {
            "ref_id": str(a.ref_id) if a.ref_id else None,
            "status": a.status,
            "is_selected": a.is_selected,
            "asset_type": a.asset_type,
        }
        if a.asset_type in assets_by_type:
            assets_by_type[a.asset_type].append(entry)

    issues: list[dict] = []
    issues += check_gate1_coverage(segments, assets_by_type)
    issues += check_gate1_any_selected(all_assets and [
        {"is_selected": a.is_selected} for a in all_assets
    ])

    passed = not any(i["level"] == "blocker" for i in issues)
    gr = await _upsert_gate_result(
        db, episode_id, "gate1", passed, _issues_to_checks(issues), issues
    )
    await db.commit()
    await db.refresh(gr)
    return gr


# ── Gate2: video prompt compliance ───────────────────────────────────────

@router.post("/episode/{episode_id}/gate2", response_model=GateResultOut)
async def run_gate2(
    episode_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ep, _ = await _load_episode_with_access(episode_id, user, db)

    segs_result = await db.execute(
        select(Segment)
        .where(Segment.episode_id == episode_id)
        .order_by(Segment.seg_number)
    )
    segments = segs_result.scalars().all()

    issues: list[dict] = []
    for seg in segments:
        if not seg.video_prompt:
            issues.append({
                "level": "blocker", "rule": "G2-NP",
                "message": f"seg{seg.seg_number}: no video prompt",
            })
            continue
        result = check_gate2_prompt(seg.video_prompt, f"seg{seg.seg_number}")
        issues.extend(result["issues"])

    passed = not any(i["level"] == "blocker" for i in issues)
    gr = await _upsert_gate_result(
        db, episode_id, "gate2", passed, _issues_to_checks(issues), issues
    )
    await db.commit()
    await db.refresh(gr)
    return gr


# ── Gate3: timeline + delivery readiness ─────────────────────────────────

@router.post("/episode/{episode_id}/gate3", response_model=GateResultOut)
async def run_gate3(
    episode_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ep, _ = await _load_episode_with_access(episode_id, user, db)

    prev_eps = await _prev_episodes(ep, db, count=1)
    prev1 = prev_eps[0] if prev_eps else None

    # Collect segments and check video readiness
    segs_result = await db.execute(
        select(Segment)
        .where(Segment.episode_id == episode_id)
        .order_by(Segment.seg_number)
    )
    segments = segs_result.scalars().all()
    missing_urls = [
        f"seg{s.seg_number}" for s in segments
        if s.video_status != "succeeded" or not s.video_url
    ]

    # Check for failed generation tasks
    tasks_result = await db.execute(
        select(GenerationTask).where(
            GenerationTask.episode_id == episode_id,
            GenerationTask.status.in_(["failed", "content_policy_violation", "credit_insufficient"]),
        )
    )
    has_failed_tasks = tasks_result.scalars().first() is not None

    # Check for unresolved Gate blockers (gate0, gate1, gate2)
    prev_gates_result = await db.execute(
        select(GateResult).where(
            GateResult.episode_id == episode_id,
            GateResult.gate_type.in_(["gate0", "gate1", "gate2"]),
        )
    )
    has_unresolved_blockers = any(
        not g.passed for g in prev_gates_result.scalars().all()
    )

    result = check_gate3_timeline(
        episode_id=ep.ep_id,
        current_start_time=ep.start_time,
        prev_end_time=prev1.end_time if prev1 else None,
        prev_end_scene=prev1.end_scene if prev1 else None,
        current_start_scene=ep.start_scene,
        same_scene_next=prev1.same_scene_next if prev1 else False,
        has_failed_tasks=has_failed_tasks,
        has_unresolved_blockers=has_unresolved_blockers,
        missing_video_urls=missing_urls,
    )

    gr = await _upsert_gate_result(
        db, episode_id, "gate3",
        result["passed"],
        _issues_to_checks(result["issues"]),
        result["issues"],
    )
    await db.commit()
    await db.refresh(gr)
    return gr


# ── GET: view results ─────────────────────────────────────────────────────

@router.get("/episode/{episode_id}", response_model=list[GateResultOut])
async def get_gate_results(
    episode_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _load_episode_with_access(episode_id, user, db)
    result = await db.execute(
        select(GateResult)
        .where(GateResult.episode_id == episode_id)
        .order_by(GateResult.gate_type, GateResult.created_at.desc())
    )
    return result.scalars().all()
