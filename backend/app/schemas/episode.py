import uuid
from datetime import datetime
from pydantic import BaseModel


class SegmentCreate(BaseModel):
    seg_number: int
    seg_name: str
    character_refs: list[str] | None = None
    scene_refs: list[str] | None = None


class SegmentOut(BaseModel):
    id: uuid.UUID
    seg_number: int
    seg_name: str
    duration: int
    character_refs: list[str] | None
    scene_refs: list[str] | None
    video_prompt: str | None
    video_status: str
    video_url: str | None
    credit_cost: int

    model_config = {"from_attributes": True}


class EpisodeCreate(BaseModel):
    project_id: uuid.UUID
    ep_id: str
    ep_name: str | None = None
    chapter: str | None = None
    ep_order: int
    segments: list[SegmentCreate] | None = None


class EpisodeUpdate(BaseModel):
    ep_name: str | None = None
    chapter: str | None = None
    status: str | None = None
    screenplay: dict | None = None
    screenplay_meta: dict | None = None
    dialogue_sheet: dict | None = None
    start_time: str | None = None
    start_scene: str | None = None
    end_time: str | None = None
    end_scene: str | None = None
    same_scene_next: bool | None = None
    transition_desc: str | None = None


class EpisodeOut(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    ep_id: str
    ep_name: str | None
    chapter: str | None
    ep_order: int
    status: str
    screenplay: dict | None
    screenplay_meta: dict | None
    dialogue_sheet: dict | None
    start_time: str | None
    start_scene: str | None
    end_time: str | None
    end_scene: str | None
    same_scene_next: bool
    transition_desc: str | None
    segments: list[SegmentOut] = []
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
