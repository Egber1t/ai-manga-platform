import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user, require_admin
from app.database import get_db
from app.models.gate_result import GenerationTask
from app.models.user import UserProfile

router = APIRouter()


class TaskOut(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    episode_id: uuid.UUID | None
    task_type: str
    api_provider: str
    api_task_id: str | None
    status: str
    error_message: str | None
    credit_cost: int
    created_by: uuid.UUID | None

    model_config = {"from_attributes": True}


@router.get("/{task_id}", response_model=TaskOut)
async def get_task(
    task_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    task = await db.get(GenerationTask, task_id)
    if not task:
        raise HTTPException(404, "Task not found")
    # non-admin can only see own tasks
    if user.role != "admin" and task.created_by != user.id:
        raise HTTPException(404, "Task not found")
    return task


@router.post("/poll", status_code=202)
async def trigger_poll(
    _admin: UserProfile = Depends(require_admin),
):
    """
    Manually trigger one poll cycle (useful for testing / manual retry).
    The full cycle runs asynchronously in the background.
    """
    import asyncio
    from app.poller_utils import poll_cycle_once
    asyncio.create_task(poll_cycle_once())
    return {"message": "Poll cycle triggered."}


@router.get("/admin/all", response_model=list[TaskOut])
async def list_all_tasks(
    status: str | None = None,
    limit: int = 100,
    _admin: UserProfile = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    q = select(GenerationTask).order_by(GenerationTask.created_at.desc()).limit(limit)
    if status:
        q = q.where(GenerationTask.status == status)
    result = await db.execute(q)
    return result.scalars().all()
