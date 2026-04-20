"""
Volcengine Visual AI HTTP client.

Authentication: single API key passed as Bearer token.

Volcengine visual API returns asynchronous tasks:
  - Submit → get task_id (submit_id)
  - Poll   → GET status + result URLs

Base URLs and action names are defined as constants below.
Update them if the official SDK or docs disagree.
"""

import base64
from pathlib import Path

import httpx

from app.config import settings

# ── Endpoint constants ──────────────────────────────────────────────────────
# SeedDream image generation (text2image / image2image)
SEEDREAM_BASE_URL = "https://visual.volcengineapi.com"
SEEDREAM_TEXT2IMAGE_ACTION = "CVProcess"
SEEDREAM_TEXT2IMAGE_REQ_KEY = "seeddream_t2i_l20"
SEEDREAM_IMAGE2IMAGE_REQ_KEY = "seeddream_i2i_l20"

# Seedance video generation (multimodal2video / frames2video / query_result)
SEEDANCE_BASE_URL = "https://visual.volcengineapi.com"
SEEDANCE_SUBMIT_ACTION = "CVProcess"
SEEDANCE_MULTIMODAL2VIDEO_REQ_KEY = "seedance_multimodal2video"
SEEDANCE_FRAMES2VIDEO_REQ_KEY = "seedance_frames2video"
SEEDANCE_QUERY_ACTION = "CVProcess"
SEEDANCE_QUERY_REQ_KEY = "seedance_query"

API_VERSION = "2022-08-31"
# ────────────────────────────────────────────────────────────────────────────


def _auth_headers() -> dict:
    return {
        "Authorization": f"Bearer {settings.volcengine_api_key}",
        "Content-Type": "application/json",
    }


def encode_image_file(path: str | Path) -> str:
    """Return base64-encoded content of an image file."""
    return base64.b64encode(Path(path).read_bytes()).decode()


def encode_image_bytes(data: bytes) -> str:
    return base64.b64encode(data).decode()


async def post_json(base_url: str, action: str, body: dict) -> dict:
    """
    POST a JSON body to Volcengine visual API.
    Query string carries Action + Version; body is the request payload.
    Raises httpx.HTTPStatusError on non-2xx or RuntimeError on API-level errors.
    """
    params = {"Action": action, "Version": API_VERSION}
    async with httpx.AsyncClient(timeout=60.0) as client:
        resp = await client.post(
            base_url,
            params=params,
            headers=_auth_headers(),
            json=body,
        )
        resp.raise_for_status()
        data = resp.json()

    # Volcengine wraps results in ResponseMetadata + Result
    meta = data.get("ResponseMetadata", {})
    if meta.get("Error"):
        code = meta["Error"].get("Code", "unknown")
        msg = meta["Error"].get("Message", str(data))
        raise RuntimeError(f"Volcengine API error [{code}]: {msg}")

    return data.get("Result", data)


async def get_json(base_url: str, action: str, params_extra: dict) -> dict:
    params = {"Action": action, "Version": API_VERSION, **params_extra}
    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.get(base_url, params=params, headers=_auth_headers())
        resp.raise_for_status()
        data = resp.json()

    meta = data.get("ResponseMetadata", {})
    if meta.get("Error"):
        code = meta["Error"].get("Code", "unknown")
        msg = meta["Error"].get("Message", str(data))
        raise RuntimeError(f"Volcengine API error [{code}]: {msg}")

    return data.get("Result", data)
