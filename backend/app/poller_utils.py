"""
Shared poll cycle logic used by both poller.py (standalone process)
and the /api/tasks/poll endpoint (manual trigger).
"""

from app.database import async_session
from app.models.gate_result import GenerationTask
from app.models.segment import Segment
from app.services import seedance as seedance_svc
from app.services.seedance import TaskStatus, is_retryable

import logging
from datetime import datetime, timezone
from sqlalchemy import select

log = logging.getLogger("poller")

MAX_CONCURRENT = 3


async def count_active_video_tasks(db) -> int:
    result = await db.execute(
        select(GenerationTask).where(
            GenerationTask.task_type.in_(["video_multimodal2video", "video_frames2video"]),
            GenerationTask.status.in_(["submitting", "generating"]),
        )
    )
    return len(result.scalars().all())


async def promote_queued_tasks(db, slots: int) -> list:
    if slots <= 0:
        return []
    result = await db.execute(
        select(GenerationTask)
        .where(
            GenerationTask.task_type.in_(["video_multimodal2video", "video_frames2video"]),
            GenerationTask.status == "queued",
        )
        .order_by(GenerationTask.created_at)
        .limit(slots)
        .with_for_update(skip_locked=True)
    )
    tasks = result.scalars().all()
    for t in tasks:
        t.status = "submitting"
    await db.flush()
    return tasks


async def submit_task(db, task: GenerationTask) -> None:
    payload = task.request_payload or {}
    try:
        if task.task_type == "video_multimodal2video":
            result = await seedance_svc.multimodal2video(
                prompt=payload["prompt"],
                image_paths=payload.get("image_paths", []),
                duration=payload.get("duration", seedance_svc.SEG_DURATION),
                ratio=payload.get("ratio", seedance_svc.VIDEO_RATIO),
            )
        elif task.task_type == "video_frames2video":
            result = await seedance_svc.frames2video(
                prompt=payload["prompt"],
                first_frame_path=payload.get("first_frame_path"),
                last_frame_path=payload.get("last_frame_path"),
                duration=payload.get("duration", seedance_svc.TRANS_DURATION),
                ratio=payload.get("ratio", seedance_svc.VIDEO_RATIO),
            )
        else:
            raise ValueError(f"Unknown task_type: {task.task_type}")

        task.api_task_id = result.submit_id
        task.status = "generating"
        task.response_data = result.raw_response

        # Update segment video_task_id
        segment_id = payload.get("segment_id")
        if segment_id:
            seg = await db.get(Segment, segment_id)
            if seg:
                seg.video_status = "generating"
                seg.video_task_id = result.submit_id

    except Exception as exc:
        err = str(exc)
        if is_retryable(err):
            task.status = "queued"
        else:
            task.status = "failed"
            task.error_message = err
            task.completed_at = datetime.now(timezone.utc)

    await db.flush()


async def poll_generating_tasks(db) -> None:
    result = await db.execute(
        select(GenerationTask).where(
            GenerationTask.task_type.in_(["video_multimodal2video", "video_frames2video"]),
            GenerationTask.status == "generating",
            GenerationTask.api_task_id.isnot(None),
        )
    )
    tasks = result.scalars().all()

    for task in tasks:
        try:
            qr = await seedance_svc.query_result(task.api_task_id)
        except Exception as exc:
            log.warning("query_result failed for %s: %s", task.api_task_id, exc)
            continue

        task.response_data = qr.raw_response

        if qr.status == TaskStatus.SUCCEEDED:
            task.status = "succeeded"
            task.completed_at = datetime.now(timezone.utc)
            await _update_segment_success(db, task, qr.video_url)

        elif qr.status in (TaskStatus.FAILED, TaskStatus.CONTENT_POLICY, TaskStatus.CREDIT_INSUFFICIENT):
            # Check retryable first — retryable errors go back to queued regardless of status enum
            if is_retryable(qr.fail_reason or ""):
                task.status = "queued"
                task.api_task_id = None
            else:
                task.status = qr.status.value
                task.error_message = qr.fail_reason
                task.completed_at = datetime.now(timezone.utc)
                await _update_segment_failed(db, task)

    if tasks:
        await db.flush()


async def _update_segment_success(db, task: GenerationTask, video_url: str | None) -> None:
    segment_id = (task.request_payload or {}).get("segment_id")
    if not segment_id:
        return
    seg = await db.get(Segment, segment_id)
    if seg:
        seg.video_status = "succeeded"
        seg.video_url = video_url


async def _update_segment_failed(db, task: GenerationTask) -> None:
    segment_id = (task.request_payload or {}).get("segment_id")
    if not segment_id:
        return
    seg = await db.get(Segment, segment_id)
    if seg:
        seg.video_status = "failed"


async def poll_cycle_once() -> None:
    async with async_session() as db:
        try:
            active = await count_active_video_tasks(db)
            slots = MAX_CONCURRENT - active
            to_submit = await promote_queued_tasks(db, slots)
            for task in to_submit:
                await submit_task(db, task)
            await poll_generating_tasks(db)
            await db.commit()
        except Exception as exc:
            await db.rollback()
            log.error("Poll cycle error: %s", exc, exc_info=True)
