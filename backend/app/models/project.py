import uuid
from datetime import datetime

from sqlalchemy import Text, Integer, DateTime, ForeignKey, func
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    owner_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("user_profiles.id"))
    total_episodes: Mapped[int] = mapped_column(Integer, default=20)
    style: Mapped[str] = mapped_column(Text, default="3D热血国漫")
    style_keywords: Mapped[str | None] = mapped_column(Text, nullable=True)
    series_bible: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    book_rules: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    current_focus: Mapped[dict] = mapped_column(JSONB, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    episodes: Mapped[list["Episode"]] = relationship(back_populates="project", lazy="selectin")
    characters: Mapped[list["Character"]] = relationship(back_populates="project", lazy="selectin")
    scenes: Mapped[list["Scene"]] = relationship(back_populates="project", lazy="selectin")


class UserStyleMemory(Base):
    __tablename__ = "user_style_memory"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), unique=True)
    dialogue_style_edits: Mapped[dict] = mapped_column(JSONB, nullable=False, default=list)
    style_preferences: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


# Avoid circular import — Episode/Character/Scene imported at type-check time only
from app.models.episode import Episode  # noqa: E402, F401
from app.models.character import Character  # noqa: E402, F401
from app.models.scene import Scene  # noqa: E402, F401
