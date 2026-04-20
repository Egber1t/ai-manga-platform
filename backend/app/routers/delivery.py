"""
Delivery router — read-only. Generates download manifests and ffmpeg commands.

No video stitching happens on the server. The manifest gives the frontend:
  - ordered list of succeeded video URLs + suggested local filenames
  - ffmpeg concat filelist text (save as _合集列表.txt)
  - the ffmpeg concat command (copy-mode, no re-encode)

Gate3 is NOT re-checked here; Gate3 must be run + passed before the UI exposes delivery.
"""

import re
import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user
from app.database import get_db
from app.models.episode import Episode
from app.models.project import Project
from app.models.segment import Segment
from app.models.user import UserProfile

router = APIRouter()


# ── Helpers ───────────────────────────────────────────────────────────────

def _safe_name(s: str) -> str:
    """Strip filesystem-unsafe characters, collapse whitespace."""
    s = re.sub(r'[\\/:*?"<>|]', "", s)
    return re.sub(r"\s+", "", s).strip() or "unnamed"


def _seg_filename(ep_order: int, ep_id: str, seg_number: int, seg_name: str) -> str:
    """e.g. 第01集01段-俯瞰燃烧村庄.mp4"""
    return f"第{ep_order:02d}集{seg_number:02d}段-{_safe_name(seg_name)}.mp4"


def _build_manifest_items(
    episodes: list[Episode],
) -> tuple[list[dict], list[str]]:
    """
    Returns (items, missing_labels).

    items   — dicts for succeeded segments, sorted by ep_order then seg_number
    missing — labels of segments not yet succeeded (for reporting only)
    """
    items: list[dict] = []
    missing: list[str] = []

    for ep in sorted(episodes, key=lambda e: e.ep_order):
        segs = sorted(ep.segments, key=lambda s: s.seg_number)
        for seg in segs:
            label = f"{ep.ep_id}-seg{seg.seg_number}"
            if seg.video_status == "succeeded" and seg.video_url:
                items.append({
                    "episode_id": str(ep.id),
                    "ep_id": ep.ep_id,
                    "ep_order": ep.ep_order,
                    "seg_number": seg.seg_number,
                    "seg_name": seg.seg_name,
                    "duration": seg.duration,
                    "suggested_filename": _seg_filename(
                        ep.ep_order, ep.ep_id, seg.seg_number, seg.seg_name
                    ),
                    "video_url": seg.video_url,
                })
            else:
                missing.append(label)

    return items, missing


def _build_filelist(items: list[dict]) -> str:
    """ffmpeg concat filelist text, ready to save as _合集列表.txt"""
    lines = [f"file '{item['suggested_filename']}'" for item in items]
    return "\n".join(lines)


def _build_ffmpeg_cmd(output_name: str) -> str:
    safe = _safe_name(output_name)
    return (
        f"ffmpeg -f concat -safe 0 -i _合集列表.txt -c copy {safe}.mp4 -y"
    )


async def _check_episode_access(
    episode_id: uuid.UUID, user: UserProfile, db: AsyncSession
) -> tuple[Episode, Project]:
    ep = await db.get(Episode, episode_id)
    if not ep:
        raise HTTPException(404, "Episode not found")
    project = await db.get(Project, ep.project_id)
    if user.role != "admin" and project.owner_id != user.id:
        raise HTTPException(404, "Episode not found")
    return ep, project


async def _check_project_access(
    project_id: uuid.UUID, user: UserProfile, db: AsyncSession
) -> Project:
    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    if user.role != "admin" and project.owner_id != user.id:
        raise HTTPException(404, "Project not found")
    return project


# ── Schemas ───────────────────────────────────────────────────────────────

class ManifestItem(BaseModel):
    episode_id: str
    ep_id: str
    ep_order: int
    seg_number: int
    seg_name: str
    duration: int
    suggested_filename: str
    video_url: str


class DeliveryManifest(BaseModel):
    label: str           # episode name or project name
    items: list[ManifestItem]
    missing_segments: list[str]
    total_segments: int
    ready_segments: int
    filelist_text: str
    ffmpeg_command: str


# ── Episode endpoints ─────────────────────────────────────────────────────

@router.get("/episode/{episode_id}/manifest", response_model=DeliveryManifest)
async def episode_manifest(
    episode_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ep, _ = await _check_episode_access(episode_id, user, db)

    items, missing = _build_manifest_items([ep])
    filelist = _build_filelist(items)
    label = ep.ep_name or ep.ep_id
    total = len(ep.segments)

    return DeliveryManifest(
        label=label,
        items=items,
        missing_segments=missing,
        total_segments=total,
        ready_segments=len(items),
        filelist_text=filelist,
        ffmpeg_command=_build_ffmpeg_cmd(label),
    )


@router.get("/episode/{episode_id}/ffmpeg-command")
async def episode_ffmpeg_command(
    episode_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ep, _ = await _check_episode_access(episode_id, user, db)
    label = ep.ep_name or ep.ep_id
    return {"ffmpeg_command": _build_ffmpeg_cmd(label)}


# ── Project endpoints ─────────────────────────────────────────────────────

@router.get("/project/{project_id}/manifest", response_model=DeliveryManifest)
async def project_manifest(
    project_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await _check_project_access(project_id, user, db)

    # Load all episodes with their segments (lazy="selectin" on Project already loads episodes)
    # but segments need to be loaded per episode
    eps_result = await db.execute(
        select(Episode).where(Episode.project_id == project_id).order_by(Episode.ep_order)
    )
    episodes = eps_result.scalars().all()

    # Ensure segments are loaded for each episode
    for ep in episodes:
        if not ep.segments:
            segs_result = await db.execute(
                select(Segment).where(Segment.episode_id == ep.id).order_by(Segment.seg_number)
            )
            ep.segments = segs_result.scalars().all()  # type: ignore[assignment]

    items, missing = _build_manifest_items(list(episodes))
    filelist = _build_filelist(items)
    total = sum(len(ep.segments) for ep in episodes)

    return DeliveryManifest(
        label=project.name,
        items=items,
        missing_segments=missing,
        total_segments=total,
        ready_segments=len(items),
        filelist_text=filelist,
        ffmpeg_command=_build_ffmpeg_cmd(project.name),
    )


@router.get("/project/{project_id}/ffmpeg-command")
async def project_ffmpeg_command(
    project_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await _check_project_access(project_id, user, db)
    return {"ffmpeg_command": _build_ffmpeg_cmd(project.name)}
