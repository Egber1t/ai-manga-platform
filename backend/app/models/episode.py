import uuid
from datetime import datetime

from sqlalchemy import Text, Integer, Boolean, DateTime, ForeignKey, func
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Episode(Base):
    __tablename__ = "episodes"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"))
    ep_id: Mapped[str] = mapped_column(Text, nullable=False)
    ep_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    chapter: Mapped[str | None] = mapped_column(Text, nullable=True)
    ep_order: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(Text, default="draft")

    # 剧本
    screenplay: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    screenplay_meta: Mapped[dict | None] = mapped_column(JSONB, nullable=True)

    # 台词表
    dialogue_sheet: Mapped[dict | None] = mapped_column(JSONB, nullable=True)

    # 时间线
    start_time: Mapped[str | None] = mapped_column(Text, nullable=True)
    start_scene: Mapped[str | None] = mapped_column(Text, nullable=True)
    end_time: Mapped[str | None] = mapped_column(Text, nullable=True)
    end_scene: Mapped[str | None] = mapped_column(Text, nullable=True)

    # 转场
    next_episode_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    same_scene_next: Mapped[bool] = mapped_column(Boolean, default=False)
    transition_desc: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    project: Mapped["Project"] = relationship(back_populates="episodes")
    segments: Mapped[list["Segment"]] = relationship(back_populates="episode", lazy="selectin")


from app.models.project import Project  # noqa: E402, F401
from app.models.segment import Segment  # noqa: E402, F401
