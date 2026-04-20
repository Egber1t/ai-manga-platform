import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user
from app.database import get_db
from app.models.character import Character
from app.models.project import Project
from app.models.user import UserProfile

router = APIRouter()


class CharacterCreate(BaseModel):
    project_id: uuid.UUID
    name: str
    appearance: str | None = None
    personality: str | None = None
    abilities: str | None = None
    forbidden: str | None = None
    voice_desc: str | None = None


class CharacterUpdate(BaseModel):
    name: str | None = None
    appearance: str | None = None
    personality: str | None = None
    abilities: str | None = None
    forbidden: str | None = None
    voice_desc: str | None = None


class CharacterOut(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    name: str
    appearance: str | None
    personality: str | None
    abilities: str | None
    forbidden: str | None
    voice_desc: str | None

    model_config = {"from_attributes": True}


async def _check_project_access(
    project_id: uuid.UUID, user: UserProfile, db: AsyncSession
) -> Project:
    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    if user.role != "admin" and project.owner_id != user.id:
        raise HTTPException(404, "Project not found")
    return project


@router.get("/by-project/{project_id}", response_model=list[CharacterOut])
async def list_characters(
    project_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _check_project_access(project_id, user, db)
    result = await db.execute(
        select(Character).where(Character.project_id == project_id).order_by(Character.created_at)
    )
    return result.scalars().all()


@router.post("/", response_model=CharacterOut, status_code=201)
async def create_character(
    data: CharacterCreate,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _check_project_access(data.project_id, user, db)
    char = Character(**data.model_dump())
    db.add(char)
    await db.commit()
    await db.refresh(char)
    return char


@router.patch("/{character_id}", response_model=CharacterOut)
async def update_character(
    character_id: uuid.UUID,
    data: CharacterUpdate,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    char = await db.get(Character, character_id)
    if not char:
        raise HTTPException(404, "Character not found")
    await _check_project_access(char.project_id, user, db)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(char, field, value)
    await db.commit()
    await db.refresh(char)
    return char


@router.delete("/{character_id}", status_code=204)
async def delete_character(
    character_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    char = await db.get(Character, character_id)
    if not char:
        raise HTTPException(404, "Character not found")
    await _check_project_access(char.project_id, user, db)
    await db.delete(char)
    await db.commit()
