import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user
from app.database import get_db
from app.models.project import Project
from app.models.scene import Scene
from app.models.user import UserProfile

router = APIRouter()


class SceneCreate(BaseModel):
    project_id: uuid.UUID
    name: str
    time_of_day: str = ""
    description: str | None = None
    color_temp: str | None = None


class SceneUpdate(BaseModel):
    name: str | None = None
    time_of_day: str | None = None
    description: str | None = None
    color_temp: str | None = None


class SceneOut(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    name: str
    time_of_day: str
    description: str | None
    color_temp: str | None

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


@router.get("/by-project/{project_id}", response_model=list[SceneOut])
async def list_scenes(
    project_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _check_project_access(project_id, user, db)
    result = await db.execute(
        select(Scene).where(Scene.project_id == project_id).order_by(Scene.created_at)
    )
    return result.scalars().all()


@router.post("/", response_model=SceneOut, status_code=201)
async def create_scene(
    data: SceneCreate,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _check_project_access(data.project_id, user, db)
    scene = Scene(**data.model_dump())
    db.add(scene)
    await db.commit()
    await db.refresh(scene)
    return scene


@router.patch("/{scene_id}", response_model=SceneOut)
async def update_scene(
    scene_id: uuid.UUID,
    data: SceneUpdate,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    scene = await db.get(Scene, scene_id)
    if not scene:
        raise HTTPException(404, "Scene not found")
    await _check_project_access(scene.project_id, user, db)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(scene, field, value)
    await db.commit()
    await db.refresh(scene)
    return scene


@router.delete("/{scene_id}", status_code=204)
async def delete_scene(
    scene_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    scene = await db.get(Scene, scene_id)
    if not scene:
        raise HTTPException(404, "Scene not found")
    await _check_project_access(scene.project_id, user, db)
    await db.delete(scene)
    await db.commit()
