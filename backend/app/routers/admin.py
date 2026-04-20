import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import require_admin
from app.database import get_db
from app.models.user import UserProfile
from app.services.security import hash_password

router = APIRouter()


class UserCreate(BaseModel):
    email: EmailStr
    display_name: str
    password: str
    role: str = "editor"


class UserPatch(BaseModel):
    display_name: str | None = None
    is_active: bool | None = None
    password: str | None = None
    role: str | None = None


class UserOut(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str
    role: str
    is_active: bool

    model_config = {"from_attributes": True}


@router.post("/users", response_model=UserOut, status_code=201)
async def create_user(
    data: UserCreate,
    db: AsyncSession = Depends(get_db),
    _admin: UserProfile = Depends(require_admin),
):
    existing = await db.execute(select(UserProfile).where(UserProfile.email == data.email))
    if existing.scalar_one_or_none():
        raise HTTPException(status.HTTP_409_CONFLICT, "Email already registered")

    if data.role not in ("editor", "admin"):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "role must be editor or admin")

    user = UserProfile(
        email=data.email,
        display_name=data.display_name,
        password_hash=hash_password(data.password),
        role=data.role,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


@router.patch("/users/{user_id}", response_model=UserOut)
async def update_user(
    user_id: uuid.UUID,
    data: UserPatch,
    db: AsyncSession = Depends(get_db),
    _admin: UserProfile = Depends(require_admin),
):
    user = await db.get(UserProfile, user_id)
    if not user:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")

    if data.display_name is not None:
        user.display_name = data.display_name
    if data.is_active is not None:
        user.is_active = data.is_active
    if data.password is not None:
        user.password_hash = hash_password(data.password)
    if data.role is not None:
        if data.role not in ("editor", "admin"):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "role must be editor or admin")
        user.role = data.role

    await db.commit()
    await db.refresh(user)
    return user


@router.get("/users", response_model=list[UserOut])
async def list_users(
    db: AsyncSession = Depends(get_db),
    _admin: UserProfile = Depends(require_admin),
):
    result = await db.execute(select(UserProfile).order_by(UserProfile.created_at))
    return result.scalars().all()
