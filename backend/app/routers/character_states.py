"""
CharacterState router.

Records the ending state of each character in an episode (location, injury,
emotion, power_shown). Gate0 reads these to check cross-episode continuity.

Upsert semantics: PUT /episode/{id}/states replaces ALL states for that episode.
GET /episode/{id}/states returns current states.
"""

import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user
from app.database import get_db
from app.models.character import Character
from app.models.episode import Episode
from app.models.gate_result import CharacterState
from app.models.project import Project
from app.models.user import UserProfile

router = APIRouter()


class CharacterStateIn(BaseModel):
    character_id: uuid.UUID
    injury: str | None = None
    location: str | None = None
    emotion: str | None = None
    power_shown: str | None = None


class CharacterStateOut(BaseModel):
    id: uuid.UUID
    episode_id: uuid.UUID
    character_id: uuid.UUID
    character_name: str | None = None   # joined from characters table
    injury: str | None
    location: str | None
    emotion: str | None
    power_shown: str | None

    model_config = {"from_attributes": True}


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


@router.get("/episode/{episode_id}", response_model=list[CharacterStateOut])
async def get_states(
    episode_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ep, _ = await _check_episode_access(episode_id, user, db)

    result = await db.execute(
        select(CharacterState).where(CharacterState.episode_id == ep.id)
    )
    states = result.scalars().all()

    # Join character names
    char_ids = [s.character_id for s in states]
    name_map: dict[uuid.UUID, str] = {}
    if char_ids:
        cr = await db.execute(select(Character).where(Character.id.in_(char_ids)))
        name_map = {c.id: c.name for c in cr.scalars().all()}

    return [
        CharacterStateOut(
            id=s.id,
            episode_id=s.episode_id,
            character_id=s.character_id,
            character_name=name_map.get(s.character_id),
            injury=s.injury,
            location=s.location,
            emotion=s.emotion,
            power_shown=s.power_shown,
        )
        for s in states
    ]


@router.put("/episode/{episode_id}", response_model=list[CharacterStateOut])
async def upsert_states(
    episode_id: uuid.UUID,
    states: list[CharacterStateIn],
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Replace all character states for this episode."""
    ep, project = await _check_episode_access(episode_id, user, db)

    # Validate every supplied character_id belongs to this project
    if states:
        incoming_ids = [s.character_id for s in states]
        cr = await db.execute(
            select(Character).where(
                Character.id.in_(incoming_ids),
                Character.project_id == project.id,
            )
        )
        valid_ids = {c.id for c in cr.scalars().all()}
        bad = [str(cid) for cid in incoming_ids if cid not in valid_ids]
        if bad:
            raise HTTPException(422, f"Character(s) not in this project: {', '.join(bad)}")

    # Delete existing
    existing = await db.execute(
        select(CharacterState).where(CharacterState.episode_id == ep.id)
    )
    for old in existing.scalars().all():
        await db.delete(old)

    # Insert new
    new_states: list[CharacterState] = []
    for s in states:
        cs = CharacterState(
            episode_id=ep.id,
            character_id=s.character_id,
            injury=s.injury,
            location=s.location,
            emotion=s.emotion,
            power_shown=s.power_shown,
        )
        db.add(cs)
        new_states.append(cs)

    await db.commit()

    # Reload with names
    return await get_states(episode_id, user, db)
