"""
Asset router.

Image tasks use FastAPI BackgroundTasks:
  - Submit to Volcengine immediately in the background.
  - Poll inline (images are typically ready in 15-60s).
  - Update Asset + GenerationTask on completion.

Video asset tasks (if any) go through the standalone poller.
"""

import re
import uuid
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user
from app.database import get_db
from app.models.asset import Asset
from app.models.gate_result import GenerationTask
from app.models.project import Project
from app.models.user import UserProfile
from app.services import seedream as seedream_svc
from app.services.temp_files import delete_temp_file, save_asset_image, save_temp_upload

router = APIRouter()

# ── Pydantic schemas ──────────────────────────────────────────────────────

class GenerateImageRequest(BaseModel):
    project_id: uuid.UUID
    asset_type: str           # "character" | "scene" | "three_view"
    ref_id: uuid.UUID | None = None   # character_id or scene_id
    prompt: str
    ratio: str = "16:9"       # "9:16" for character portraits
    suggested_filename: str | None = None


class AssetOut(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    asset_type: str
    ref_id: uuid.UUID | None
    file_url: str | None
    file_path: str | None
    status: str
    submit_id: str | None
    generation_prompt: str | None
    candidate_group: uuid.UUID | None
    is_selected: bool
    suggested_filename: str | None
    cdn_expires_at: str | None
    credit_cost: int

    model_config = {"from_attributes": True}

    @classmethod
    def from_orm(cls, obj: Asset) -> "AssetOut":  # type: ignore[override]
        meta = obj.metadata_ or {}
        return cls(
            id=obj.id,
            project_id=obj.project_id,
            asset_type=obj.asset_type,
            ref_id=obj.ref_id,
            file_url=obj.file_url,
            file_path=obj.file_path,
            status=obj.status,
            submit_id=obj.submit_id,
            generation_prompt=obj.generation_prompt,
            candidate_group=obj.candidate_group,
            is_selected=obj.is_selected,
            suggested_filename=meta.get("suggested_filename"),
            cdn_expires_at=meta.get("cdn_expires_at"),
            credit_cost=obj.credit_cost,
        )


# ── Helpers ───────────────────────────────────────────────────────────────

async def _verify_project(
    project_id: uuid.UUID, user: UserProfile, db: AsyncSession
) -> Project:
    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    if user.role != "admin" and project.owner_id != user.id:
        raise HTTPException(404, "Project not found")
    return project


def _safe_filename(name: str) -> str:
    """Strip chars that are unsafe in filenames."""
    return re.sub(r'[/\\:*?"<>|]', "", name)


# ── Background task: submit + poll image generation ───────────────────────

async def _run_image_generation(
    asset_id: uuid.UUID,
    task_id: uuid.UUID,
    prompt: str,
    ratio: str,
    asset_type: str,
    suggested_filename: str,
    ref_image_path: str | None,
    ref_image_bytes: bytes | None,
) -> None:
    """
    Runs in the background after the HTTP response is returned.
    Submits to Volcengine, polls until done, saves file, updates DB.
    """
    from app.database import async_session

    # 1. Submit
    try:
        if ref_image_path or ref_image_bytes:
            result = await seedream_svc.image2image(
                prompt=prompt,
                reference_image_path=ref_image_path,
                reference_image_bytes=ref_image_bytes,
                ratio=ratio,
            )
        else:
            result = await seedream_svc.text2image(prompt=prompt, ratio=ratio)
    except Exception as exc:
        async with async_session() as db:
            asset = await db.get(Asset, asset_id)
            task = await db.get(GenerationTask, task_id)
            if asset:
                asset.status = "failed"
            if task:
                task.status = "failed"
                task.error_message = str(exc)
            await db.commit()
        if ref_image_path:
            delete_temp_file(ref_image_path)
        return

    # 2. Update DB with submit_id
    async with async_session() as db:
        asset = await db.get(Asset, asset_id)
        task = await db.get(GenerationTask, task_id)
        if asset:
            asset.status = "generating"
            asset.submit_id = result.submit_id
        if task:
            task.status = "generating"
            task.api_task_id = result.submit_id
            task.response_data = result.raw_response
        await db.commit()

    # 3. Poll for result (images are typically ready in 15-60s; try up to 90s)
    import asyncio
    from app.services import seedance as seedance_svc
    from app.services.seedance import TaskStatus

    video_url: str | None = None
    fail_reason: str | None = None
    final_status = "failed"

    for _ in range(18):  # 18 * 5s = 90s
        await asyncio.sleep(5)
        try:
            qr = await seedance_svc.query_result(result.submit_id)
        except Exception:
            continue

        if qr.status == TaskStatus.SUCCEEDED:
            video_url = qr.video_url
            final_status = "succeeded"
            break
        elif qr.status in (TaskStatus.FAILED, TaskStatus.CONTENT_POLICY, TaskStatus.CREDIT_INSUFFICIENT):
            fail_reason = qr.fail_reason
            final_status = qr.status.value
            break
        # else still generating

    # 4. Download and persist the image file if succeeded
    saved_path: str | None = None
    if final_status == "succeeded" and video_url:
        try:
            import httpx
            async with httpx.AsyncClient(timeout=60) as client:
                resp = await client.get(video_url)
                resp.raise_for_status()
                img_bytes = resp.content
            saved_path = str(save_asset_image(img_bytes, _safe_filename(suggested_filename), asset_type))
        except Exception:
            pass  # CDN URL still usable even if local save fails

    # 5. Final DB update
    from datetime import datetime, timedelta, timezone as tz
    async with async_session() as db:
        asset = await db.get(Asset, asset_id)
        task = await db.get(GenerationTask, task_id)
        if asset:
            asset.status = final_status
            asset.file_url = video_url
            if saved_path:
                asset.file_path = saved_path
            if video_url and final_status == "succeeded":
                meta = dict(asset.metadata_ or {})
                meta["cdn_expires_at"] = (
                    datetime.now(tz.utc) + timedelta(hours=24)
                ).isoformat()
                asset.metadata_ = meta
        if task:
            task.status = final_status
            task.error_message = fail_reason
        await db.commit()

    # 6. Clean up temp file
    if ref_image_path:
        delete_temp_file(ref_image_path)


# ── Endpoints ─────────────────────────────────────────────────────────────

@router.post("/generate-image", response_model=AssetOut, status_code=202)
async def generate_image(
    data: GenerateImageRequest,
    background_tasks: BackgroundTasks,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Submit a text2image task for character or scene image generation."""
    await _verify_project(data.project_id, user, db)

    if data.asset_type not in ("character", "scene", "three_view"):
        raise HTTPException(422, "asset_type must be character, scene, or three_view")

    group_id = uuid.uuid4()
    suggested = data.suggested_filename or f"{data.asset_type}-{uuid.uuid4().hex[:8]}.png"

    asset = Asset(
        project_id=data.project_id,
        asset_type=data.asset_type,
        ref_id=data.ref_id,
        generation_prompt=data.prompt,
        candidate_group=group_id,
        status="pending",
        metadata_={"suggested_filename": suggested},
    )
    db.add(asset)
    await db.flush()

    task = GenerationTask(
        project_id=data.project_id,
        task_type=f"image_text2image",
        api_provider="volcengine",
        status="pending",
        created_by=user.id,
        request_payload={
            "asset_id": str(asset.id),
            "prompt": data.prompt,
            "ratio": data.ratio,
            "asset_type": data.asset_type,
        },
    )
    db.add(task)
    await db.commit()
    await db.refresh(asset)

    background_tasks.add_task(
        _run_image_generation,
        asset_id=asset.id,
        task_id=task.id,
        prompt=data.prompt,
        ratio=data.ratio,
        asset_type=data.asset_type,
        suggested_filename=suggested,
        ref_image_path=None,
        ref_image_bytes=None,
    )

    return AssetOut.from_orm(asset)


@router.post("/image2image", response_model=AssetOut, status_code=202)
async def image2image(
    background_tasks: BackgroundTasks,
    project_id: uuid.UUID = Form(...),
    asset_type: str = Form("three_view"),
    ref_id: uuid.UUID | None = Form(None),
    prompt: str = Form(...),
    ratio: str = Form("3:2"),
    suggested_filename: str | None = Form(None),
    reference_image: UploadFile = File(...),
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Upload a reference image and submit an image2image task."""
    if asset_type not in ("character", "scene", "three_view"):
        raise HTTPException(422, f"Invalid asset_type '{asset_type}'. Must be one of: character, scene, three_view")
    await _verify_project(project_id, user, db)

    # Save reference image to temp dir
    img_bytes = await reference_image.read()
    suffix = Path(reference_image.filename or "ref.png").suffix or ".png"
    temp_path = save_temp_upload(img_bytes, suffix)

    if not suggested_filename:
        prefix = {"three_view": "三视图", "character": "角色-参考", "scene": "场景-参考"}.get(asset_type, "参考图")
        suggested = f"{prefix}-{uuid.uuid4().hex[:8]}.png"
    else:
        suggested = suggested_filename
    group_id = uuid.uuid4()

    asset = Asset(
        project_id=project_id,
        asset_type=asset_type,
        ref_id=ref_id,
        generation_prompt=prompt,
        candidate_group=group_id,
        status="pending",
        metadata_={"suggested_filename": suggested},
    )
    db.add(asset)
    await db.flush()

    task = GenerationTask(
        project_id=project_id,
        task_type="image_image2image",
        api_provider="volcengine",
        status="pending",
        created_by=user.id,
        request_payload={
            "asset_id": str(asset.id),
            "prompt": prompt,
            "ratio": ratio,
            "asset_type": asset_type,
        },
    )
    db.add(task)
    await db.commit()
    await db.refresh(asset)

    background_tasks.add_task(
        _run_image_generation,
        asset_id=asset.id,
        task_id=task.id,
        prompt=prompt,
        ratio=ratio,
        asset_type=asset_type,
        suggested_filename=suggested,
        ref_image_path=str(temp_path),
        ref_image_bytes=None,
    )

    return AssetOut.from_orm(asset)


@router.get("/by-project/{project_id}", response_model=list[AssetOut])
async def list_assets(
    project_id: uuid.UUID,
    asset_type: str | None = None,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _verify_project(project_id, user, db)
    q = select(Asset).where(Asset.project_id == project_id)
    if asset_type:
        q = q.where(Asset.asset_type == asset_type)
    q = q.order_by(Asset.created_at)
    result = await db.execute(q)
    return [AssetOut.from_orm(a) for a in result.scalars().all()]


@router.patch("/{asset_id}/select", response_model=AssetOut)
async def select_asset(
    asset_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Mark this asset as selected (卡点3). Deselects others in the same candidate_group."""
    asset = await db.get(Asset, asset_id)
    if not asset:
        raise HTTPException(404, "Asset not found")
    await _verify_project(asset.project_id, user, db)

    if asset.status != "succeeded":
        raise HTTPException(422, "Only succeeded assets can be selected")

    # Deselect siblings in the same candidate group
    if asset.candidate_group:
        siblings = await db.execute(
            select(Asset).where(
                Asset.candidate_group == asset.candidate_group,
                Asset.id != asset_id,
            )
        )
        for sib in siblings.scalars().all():
            sib.is_selected = False

    asset.is_selected = True
    await db.commit()
    await db.refresh(asset)
    return AssetOut.from_orm(asset)


@router.post("/{asset_id}/revoke-selection", response_model=AssetOut)
async def revoke_selection(
    asset_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    asset = await db.get(Asset, asset_id)
    if not asset:
        raise HTTPException(404, "Asset not found")
    await _verify_project(asset.project_id, user, db)
    asset.is_selected = False
    await db.commit()
    await db.refresh(asset)
    return AssetOut.from_orm(asset)


@router.post("/{asset_id}/regenerate", response_model=AssetOut, status_code=202)
async def regenerate_asset(
    asset_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Regenerate a new candidate using the same prompt.
    Preserves the original asset; creates a new Asset in the same candidate_group.
    """
    original = await db.get(Asset, asset_id)
    if not original:
        raise HTTPException(404, "Asset not found")
    await _verify_project(original.project_id, user, db)
    if not original.generation_prompt:
        raise HTTPException(422, "Original asset has no stored prompt")

    meta = original.metadata_ or {}
    suggested = meta.get("suggested_filename", f"{original.asset_type}-{uuid.uuid4().hex[:8]}.png")

    new_asset = Asset(
        project_id=original.project_id,
        asset_type=original.asset_type,
        ref_id=original.ref_id,
        generation_prompt=original.generation_prompt,
        candidate_group=original.candidate_group,
        status="pending",
        metadata_={"suggested_filename": suggested, "regenerated_from": str(asset_id)},
    )
    db.add(new_asset)
    await db.flush()

    task = GenerationTask(
        project_id=original.project_id,
        task_type="image_text2image",
        api_provider="volcengine",
        status="pending",
        created_by=user.id,
        request_payload={
            "asset_id": str(new_asset.id),
            "prompt": original.generation_prompt,
            "asset_type": original.asset_type,
        },
    )
    db.add(task)
    await db.commit()
    await db.refresh(new_asset)

    background_tasks.add_task(
        _run_image_generation,
        asset_id=new_asset.id,
        task_id=task.id,
        prompt=original.generation_prompt,
        ratio="9:16" if original.asset_type == "character" else "16:9",
        asset_type=original.asset_type,
        suggested_filename=suggested,
        ref_image_path=None,
        ref_image_bytes=None,
    )

    return AssetOut.from_orm(new_asset)


@router.get("/{asset_id}/download")
async def get_download_url(
    asset_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    asset = await db.get(Asset, asset_id)
    if not asset:
        raise HTTPException(404, "Asset not found")
    await _verify_project(asset.project_id, user, db)
    if not asset.file_url:
        raise HTTPException(422, "Asset has no download URL yet")
    meta = asset.metadata_ or {}
    return {
        "download_url": asset.file_url,
        "suggested_filename": meta.get("suggested_filename"),
        "status": asset.status,
    }


@router.get("/{asset_id}", response_model=AssetOut)
async def get_asset(
    asset_id: uuid.UUID,
    user: UserProfile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    asset = await db.get(Asset, asset_id)
    if not asset:
        raise HTTPException(404, "Asset not found")
    await _verify_project(asset.project_id, user, db)
    return AssetOut.from_orm(asset)
