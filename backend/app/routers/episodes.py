import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.auth import get_current_user
from app.models.user import UserProfile
from app.models.project import Project
from app.models.episode import Episode
from app.models.segment import Segment
from app.schemas.episode import EpisodeCreate, EpisodeUpdate, EpisodeOut

router = APIRouter()


async def _verify_project_access(project_id: uuid.UUID, user: UserProfile, db: AsyncSession) -> Project:
    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    if user.role != "admin" and project.owner_id != user.id:
        raise HTTPException(404, "Project not found")
    return project


@router.get("/by-project/{project_id}", response_model=list[EpisodeOut])
async def list_episodes(
    project_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _verify_project_access(project_id, user, db)
    result = await db.execute(
        select(Episode).where(Episode.project_id == project_id).order_by(Episode.ep_order)
    )
    return result.scalars().all()


@router.post("/", response_model=EpisodeOut, status_code=201)
async def create_episode(
    data: EpisodeCreate,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _verify_project_access(data.project_id, user, db)
    episode = Episode(
        project_id=data.project_id,
        ep_id=data.ep_id,
        ep_name=data.ep_name,
        chapter=data.chapter,
        ep_order=data.ep_order,
    )
    db.add(episode)
    await db.flush()

    for seg in data.segments or []:
        db.add(Segment(
            episode_id=episode.id,
            seg_number=seg.seg_number,
            seg_name=seg.seg_name,
            character_refs=seg.character_refs,
            scene_refs=seg.scene_refs,
        ))

    await db.commit()
    await db.refresh(episode)
    return episode


@router.get("/{episode_id}", response_model=EpisodeOut)
async def get_episode(
    episode_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    episode = await db.get(Episode, episode_id)
    if not episode:
        raise HTTPException(404, "Episode not found")
    await _verify_project_access(episode.project_id, user, db)
    return episode


@router.post("/{episode_id}/approve-script", response_model=EpisodeOut)
async def approve_script(
    episode_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Advance episode from screenplay_review/dialogue_review to assets_review."""
    episode = await db.get(Episode, episode_id)
    if not episode:
        raise HTTPException(404, "Episode not found")
    await _verify_project_access(episode.project_id, user, db)
    if episode.status not in ("screenplay_review", "dialogue_review", "draft"):
        raise HTTPException(422, f"Cannot approve script in status '{episode.status}'")
    episode.status = "assets_review"
    await db.commit()
    await db.refresh(episode)
    return episode


@router.post("/{episode_id}/revoke-script-approval", response_model=EpisodeOut)
async def revoke_script_approval(
    episode_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Revert episode status back to screenplay_review for re-editing."""
    episode = await db.get(Episode, episode_id)
    if not episode:
        raise HTTPException(404, "Episode not found")
    await _verify_project_access(episode.project_id, user, db)
    if episode.status not in ("assets_review", "dialogue_review"):
        raise HTTPException(422, f"Cannot revoke approval in status '{episode.status}'")
    episode.status = "screenplay_review"
    await db.commit()
    await db.refresh(episode)
    return episode


@router.post("/{episode_id}/regenerate-script", response_model=EpisodeOut)
async def regenerate_script(
    episode_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Reset episode status to draft so screenplay/dialogue can be re-edited.
    Existing content is preserved; only the status is reverted."""
    episode = await db.get(Episode, episode_id)
    if not episode:
        raise HTTPException(404, "Episode not found")
    await _verify_project_access(episode.project_id, user, db)
    episode.status = "draft"
    await db.commit()
    await db.refresh(episode)
    return episode


@router.patch("/{episode_id}", response_model=EpisodeOut)
async def update_episode(
    episode_id: uuid.UUID,
    data: EpisodeUpdate,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    episode = await db.get(Episode, episode_id)
    if not episode:
        raise HTTPException(404, "Episode not found")
    await _verify_project_access(episode.project_id, user, db)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(episode, field, value)
    await db.commit()
    await db.refresh(episode)
    return episode
