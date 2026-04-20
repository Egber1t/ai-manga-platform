"""
Segment / Video router.

Video tasks are queued in the DB. The standalone poller (poller.py) picks
them up, enforces MAX_CONCURRENT=3, submits to Seedance, and polls results.

The router only:
  - Accepts the request
  - Validates Gate2 (prompt compliance check)
  - Writes GenerationTask(status='queued') + updates Segment(video_status='queued')
  - Returns 202
"""

import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user
from app.database import get_db
from app.models.episode import Episode
from app.models.gate_result import GenerationTask
from app.models.project import Project
from app.models.segment import Segment
from app.models.user import UserProfile
from app.services.gates import check_gate2_prompt

router = APIRouter()


# ── Schemas ───────────────────────────────────────────────────────────────

class PromptUpdate(BaseModel):
    video_prompt: str


class VideoGenerateRequest(BaseModel):
    """
    image_asset_ids: ordered list of asset IDs whose file_path / file_url
    will be passed as @参考图N inputs. Order must match the prompt.
    """
    image_asset_ids: list[uuid.UUID]
    force: bool = False   # skip Gate2 blockers (admin only override)


class TransitionGenerateRequest(BaseModel):
    first_frame_asset_id: uuid.UUID
    last_frame_asset_id: uuid.UUID
    prompt: str


class SegmentOut(BaseModel):
    id: uuid.UUID
    episode_id: uuid.UUID
    seg_number: int
    seg_name: str
    duration: int
    character_refs: list[str] | None
    scene_refs: list[str] | None
    video_prompt: str | None
    video_status: str
    video_task_id: str | None
    video_url: str | None
    credit_cost: int

    model_config = {"from_attributes": True}


# ── Helpers ───────────────────────────────────────────────────────────────

async def _get_segment_with_access(
    segment_id: uuid.UUID, user: UserProfile, db: AsyncSession
) -> tuple[Segment, Episode, Project]:
    seg = await db.get(Segment, segment_id)
    if not seg:
        raise HTTPException(404, "Segment not found")
    ep = await db.get(Episode, seg.episode_id)
    project = await db.get(Project, ep.project_id)
    if user.role != "admin" and project.owner_id != user.id:
        raise HTTPException(404, "Segment not found")
    return seg, ep, project


# ── Endpoints ─────────────────────────────────────────────────────────────

@router.get("/{segment_id}", response_model=SegmentOut)
async def get_segment(
    segment_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    seg, _, _ = await _get_segment_with_access(segment_id, user, db)
    return seg


@router.post("/{segment_id}/prompt", response_model=SegmentOut)
async def update_prompt(
    segment_id: uuid.UUID,
    data: PromptUpdate,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Save or replace the video prompt for a segment."""
    seg, _, _ = await _get_segment_with_access(segment_id, user, db)
    seg.video_prompt = data.video_prompt
    await db.commit()
    await db.refresh(seg)
    return seg


@router.post("/{segment_id}/generate-video", status_code=202)
async def generate_video(
    segment_id: uuid.UUID,
    data: VideoGenerateRequest,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Queue a multimodal2video task.
    Runs Gate2 prompt compliance check first; blocks on failures unless force=True.
    """
    seg, ep, project = await _get_segment_with_access(segment_id, user, db)

    if not seg.video_prompt:
        raise HTTPException(422, "Segment has no video prompt. Set it first.")

    # Gate2: prompt compliance
    gate2 = check_gate2_prompt(seg.video_prompt, f"EP-seg{seg.seg_number}")
    if not gate2["passed"]:
        if data.force and user.role == "admin":
            pass  # admin override
        else:
            return {
                "queued": False,
                "gate2_failed": True,
                "issues": gate2["issues"],
                "message": "Gate2 check failed. Fix prompt or ask admin to force.",
            }

    # Resolve image paths from asset IDs — must be local file paths
    from app.models.asset import Asset
    image_paths: list[str] = []
    for aid in data.image_asset_ids:
        asset = await db.get(Asset, aid)
        if not asset or asset.status != "succeeded":
            raise HTTPException(422, f"Asset {aid} is not ready (status: {asset.status if asset else 'not found'})")
        if not asset.file_path:
            raise HTTPException(
                422,
                f"Asset {aid} has no local file_path. "
                "The image must be saved to the server before video generation.",
            )
        image_paths.append(asset.file_path)

    task = GenerationTask(
        project_id=project.id,
        episode_id=ep.id,
        task_type="video_multimodal2video",
        api_provider="volcengine",
        status="queued",
        created_by=user.id,
        request_payload={
            "segment_id": str(seg.id),
            "prompt": seg.video_prompt,
            "image_paths": image_paths,
            "image_asset_ids": [str(a) for a in data.image_asset_ids],
            "duration": seg.duration,
            "ratio": "16:9",
            "gate2_result": gate2,
        },
    )
    db.add(task)

    seg.video_status = "queued"
    seg.video_task_id = None
    seg.video_url = None

    await db.commit()
    await db.refresh(seg)

    return {
        "queued": True,
        "segment_id": str(seg.id),
        "task_id": str(task.id),
        "gate2": gate2,
        "message": "Video generation queued. Poll segment status for updates.",
    }


@router.post("/{segment_id}/regenerate-video", status_code=202)
async def regenerate_video(
    segment_id: uuid.UUID,
    data: VideoGenerateRequest,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Queue a new video generation task, preserving the previous result in
    the task history (GenerationTask records are never deleted).
    Resets video_status to queued and clears video_url.
    """
    # Same logic as generate-video; the old GenerationTask record stays in DB.
    return await generate_video(segment_id, data, user, db)


@router.post("/{segment_id}/generate-transition", status_code=202)
async def generate_transition(
    segment_id: uuid.UUID,
    data: TransitionGenerateRequest,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Queue a frames2video transition task."""
    seg, ep, project = await _get_segment_with_access(segment_id, user, db)

    from app.models.asset import Asset
    first = await db.get(Asset, data.first_frame_asset_id)
    last = await db.get(Asset, data.last_frame_asset_id)
    if not first or not last:
        raise HTTPException(422, "Frame assets not found")
    if first.status != "succeeded" or last.status != "succeeded":
        raise HTTPException(422, "Frame assets are not ready")
    if not first.file_path:
        raise HTTPException(422, f"Asset {first.id} has no local file_path; re-generate the asset before creating a transition")
    if not last.file_path:
        raise HTTPException(422, f"Asset {last.id} has no local file_path; re-generate the asset before creating a transition")

    task = GenerationTask(
        project_id=project.id,
        episode_id=ep.id,
        task_type="video_frames2video",
        api_provider="volcengine",
        status="queued",
        created_by=user.id,
        request_payload={
            "segment_id": str(seg.id),
            "prompt": data.prompt,
            "first_frame_path": first.file_path,
            "last_frame_path": last.file_path,
            "duration": 4,
            "ratio": "16:9",
        },
    )
    db.add(task)

    seg.video_status = "queued"
    seg.video_task_id = None
    seg.video_url = None

    await db.commit()

    return {
        "queued": True,
        "segment_id": str(seg.id),
        "task_id": str(task.id),
        "message": "Transition generation queued.",
    }
