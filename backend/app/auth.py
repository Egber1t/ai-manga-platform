"""
认证 & 权限
===========
简单模式：owner_id 隔离 + admin 跨用户

- 普通编导：只看到自己 owner_id 的数据
- admin：看到所有人的数据 + admin 看板

从 Supabase Auth JWT 中提取 user_id，查 user_profiles 获取 role。
"""

import uuid

from fastapi import Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import UserProfile


async def get_current_user(request: Request, db: AsyncSession = Depends(get_db)) -> UserProfile:
    """从请求头解析当前用户。MVP 阶段用简单 header 传 user_id。"""
    # TODO: 接入 Supabase JWT 验证后替换此逻辑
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
    """仅 admin 可访问"""
    if user.role != "admin":
        raise HTTPException(403, "Admin access required")
    return user
