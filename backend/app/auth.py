import uuid

from fastapi import Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import UserProfile


async def get_current_user(request: Request, db: AsyncSession = Depends(get_db)) -> UserProfile:
    """MVP auth shim. Replace X-User-Id with first-party JWT validation."""
    user_id_str = request.headers.get("X-User-Id")
    if not user_id_str:
        raise HTTPException(401, "Missing X-User-Id header")
    try:
        user_id = uuid.UUID(user_id_str)
    except ValueError:
        raise HTTPException(401, "Invalid X-User-Id")

    user = await db.get(UserProfile, user_id)
    if not user:
        raise HTTPException(401, "User not found")
    return user


async def require_admin(user: UserProfile = Depends(get_current_user)) -> UserProfile:
    if user.role != "admin":
        raise HTTPException(403, "Admin access required")
    return user
