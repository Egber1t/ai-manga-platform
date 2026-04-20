import uuid
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.auth import get_current_user
from app.models.user import UserProfile
from app.models.project import Project, UserStyleMemory
from app.schemas.project import ProjectCreate, ProjectUpdate, ProjectOut

router = APIRouter()


def _project_query(user: UserProfile):
    """admin 看全部，普通编导只看自己的"""
    q = select(Project)
    if user.role != "admin":
        q = q.where(Project.owner_id == user.id)
    return q


@router.get("/", response_model=list[ProjectOut])
async def list_projects(
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(_project_query(user).order_by(Project.created_at.desc()))
    return result.scalars().all()


@router.post("/", response_model=ProjectOut, status_code=201)
async def create_project(
    data: ProjectCreate,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = Project(
        name=data.name,
        owner_id=user.id,
        total_episodes=data.total_episodes,
        style=data.style,
        style_keywords=data.style_keywords,
        series_bible=data.series_bible or {},
        book_rules=data.book_rules or {},
    )
    db.add(project)
    await db.flush()

    style_mem = UserStyleMemory(project_id=project.id)
    db.add(style_mem)

    await db.commit()
    await db.refresh(project)
    return project


async def _get_project_for_user(project_id: uuid.UUID, user: UserProfile, db: AsyncSession) -> Project:
    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    if user.role != "admin" and project.owner_id != user.id:
        raise HTTPException(404, "Project not found")
    return project


@router.get("/{project_id}", response_model=ProjectOut)
async def get_project(
    project_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await _get_project_for_user(project_id, user, db)


@router.patch("/{project_id}", response_model=ProjectOut)
async def update_project(
    project_id: uuid.UUID,
    data: ProjectUpdate,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await _get_project_for_user(project_id, user, db)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(project, field, value)
    await db.commit()
    await db.refresh(project)
    return project


@router.delete("/{project_id}", status_code=204)
async def delete_project(
    project_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await _get_project_for_user(project_id, user, db)
    await db.delete(project)
    await db.commit()


# ── Style memory ──────────────────────────────────────────────────────────

class StyleMemoryOut(BaseModel):
    dialogue_style_edits: list
    style_preferences: dict
    model_config = {"from_attributes": True}


class StyleMemoryUpdate(BaseModel):
    dialogue_style_edits: list | None = None
    style_preferences: dict | None = None


async def _get_or_create_style_memory(
    project_id: uuid.UUID, db: AsyncSession
) -> UserStyleMemory:
    result = await db.execute(
        select(UserStyleMemory).where(UserStyleMemory.project_id == project_id)
    )
    mem = result.scalar_one_or_none()
    if not mem:
        mem = UserStyleMemory(project_id=project_id)
        db.add(mem)
        await db.commit()
        await db.refresh(mem)
    return mem


@router.get("/{project_id}/style-memory", response_model=StyleMemoryOut)
async def get_style_memory(
    project_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _get_project_for_user(project_id, user, db)
    return await _get_or_create_style_memory(project_id, db)


@router.put("/{project_id}/style-memory", response_model=StyleMemoryOut)
async def update_style_memory(
    project_id: uuid.UUID,
    data: StyleMemoryUpdate,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _get_project_for_user(project_id, user, db)
    mem = await _get_or_create_style_memory(project_id, db)
    if data.dialogue_style_edits is not None:
        mem.dialogue_style_edits = data.dialogue_style_edits
    if data.style_preferences is not None:
        mem.style_preferences = data.style_preferences
    await db.commit()
    await db.refresh(mem)
    return mem
