import uuid
from datetime import datetime
from pydantic import BaseModel


class ProjectCreate(BaseModel):
    name: str
    total_episodes: int = 20
    style: str = "3D热血国漫"
    style_keywords: str | None = None
    series_bible: dict | None = None
    book_rules: dict | None = None


class ProjectUpdate(BaseModel):
    name: str | None = None
    total_episodes: int | None = None
    style: str | None = None
    style_keywords: str | None = None
    series_bible: dict | None = None
    book_rules: dict | None = None
    current_focus: dict | None = None


class ProjectOut(BaseModel):
    id: uuid.UUID
    name: str
    owner_id: uuid.UUID
    total_episodes: int
    style: str
    style_keywords: str | None
    series_bible: dict
    book_rules: dict
    current_focus: dict
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
