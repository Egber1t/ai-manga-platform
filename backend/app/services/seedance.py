"""
Seedance 2.0 Fast video generation service.

Operations:
  - multimodal2video : generate a segment video from images + prompt
  - frames2video     : generate a transition video from first+last frames
  - query_result     : poll task status and retrieve CDN URL

Error classification follows the original auto_submit.py experience.
"""

from dataclasses import dataclass
from enum import Enum

from app.services.volcengine import (
    SEEDANCE_BASE_URL,
    SEEDANCE_FRAMES2VIDEO_REQ_KEY,
    SEEDANCE_MULTIMODAL2VIDEO_REQ_KEY,
    SEEDANCE_QUERY_ACTION,
    SEEDANCE_QUERY_REQ_KEY,
    SEEDANCE_SUBMIT_ACTION,
    encode_image_bytes,
    encode_image_file,
    post_json,
)

MODEL_VERSION = "seedance2.0fast"
SEG_DURATION = 15   # seconds, matches original script default
TRANS_DURATION = 4  # seconds, transition default
VIDEO_RATIO = "16:9"


class TaskStatus(str, Enum):
    QUEUED = "queued"
    GENERATING = "generating"
    SUCCEEDED = "succeeded"
    FAILED = "failed"
    # special statuses mapped from error keywords
    CONTENT_POLICY = "content_policy_violation"
    CREDIT_INSUFFICIENT = "credit_insufficient"


@dataclass
class VideoSubmitResult:
    submit_id: str
    raw_response: dict


@dataclass
class QueryResult:
    status: TaskStatus
    video_url: str | None
    fail_reason: str | None
    raw_response: dict


async def multimodal2video(
    prompt: str,
    image_paths: list[str],       # ordered list matching @参考图N in prompt
    image_bytes_list: list[bytes] | None = None,
    duration: int = SEG_DURATION,
    ratio: str = VIDEO_RATIO,
) -> VideoSubmitResult:
    """
    Submit a segment video generation task.
    Images must be in the same order as @参考图N references in the prompt.
    Provide either file paths or raw bytes (not both).
    """
    if image_bytes_list:
        images_b64 = [encode_image_bytes(b) for b in image_bytes_list]
    else:
        images_b64 = [encode_image_file(p) for p in image_paths]

    body = {
        "req_key": SEEDANCE_MULTIMODAL2VIDEO_REQ_KEY,
        "model_version": MODEL_VERSION,
        "prompt": prompt,
        "binary_data_base64": images_b64,
        "duration": duration,
        "ratio": ratio,
        "return_url": True,
    }
    result = await post_json(SEEDANCE_BASE_URL, SEEDANCE_SUBMIT_ACTION, body)
    submit_id = _extract_submit_id(result)
    return VideoSubmitResult(submit_id=submit_id, raw_response=result)


async def frames2video(
    prompt: str,
    first_frame_path: str | None = None,
    last_frame_path: str | None = None,
    first_frame_bytes: bytes | None = None,
    last_frame_bytes: bytes | None = None,
    duration: int = TRANS_DURATION,
    ratio: str = VIDEO_RATIO,
) -> VideoSubmitResult:
    """Submit a transition video generation task (first frame → last frame)."""
    first_b64 = (
        encode_image_bytes(first_frame_bytes)
        if first_frame_bytes
        else encode_image_file(first_frame_path)
    )
    last_b64 = (
        encode_image_bytes(last_frame_bytes)
        if last_frame_bytes
        else encode_image_file(last_frame_path)
    )

    body = {
        "req_key": SEEDANCE_FRAMES2VIDEO_REQ_KEY,
        "model_version": MODEL_VERSION,
        "prompt": prompt,
        "first_frame_image": first_b64,
        "last_frame_image": last_b64,
        "duration": duration,
        "ratio": ratio,
        "return_url": True,
    }
    result = await post_json(SEEDANCE_BASE_URL, SEEDANCE_SUBMIT_ACTION, body)
    submit_id = _extract_submit_id(result)
    return VideoSubmitResult(submit_id=submit_id, raw_response=result)


async def query_result(submit_id: str) -> QueryResult:
    """
    Poll a task. Returns status and CDN URL when succeeded.
    Maps Volcengine error strings to TaskStatus variants.
    """
    body = {
        "req_key": SEEDANCE_QUERY_REQ_KEY,
        "submit_id": submit_id,
    }
    try:
        result = await post_json(SEEDANCE_BASE_URL, SEEDANCE_QUERY_ACTION, body)
    except RuntimeError as e:
        return QueryResult(
            status=TaskStatus.FAILED,
            video_url=None,
            fail_reason=str(e),
            raw_response={},
        )

    raw_status = result.get("status", "").lower()
    fail_reason = result.get("fail_reason") or result.get("error_message")
    video_url: str | None = None

    # Map Volcengine status strings
    if raw_status in ("succeed", "success", "succeeded"):
        urls = result.get("video_url") or result.get("urls") or []
        video_url = urls[0] if isinstance(urls, list) and urls else (urls if isinstance(urls, str) else None)
        status = TaskStatus.SUCCEEDED
    elif raw_status in ("failed", "fail"):
        status = _classify_failure(fail_reason or "")
    elif raw_status in ("queuing", "queued", "waiting"):
        status = TaskStatus.QUEUED
    else:
        # generating / in_queue / processing / querying
        status = TaskStatus.GENERATING

    return QueryResult(
        status=status,
        video_url=video_url if status == TaskStatus.SUCCEEDED else None,
        fail_reason=fail_reason,
        raw_response=result,
    )


# ── Error classification (from original script experience) ──────────────────

def _classify_failure(fail_reason: str) -> TaskStatus:
    fr = fail_reason.lower()
    if "content policy" in fr or "content_policy" in fr:
        return TaskStatus.CONTENT_POLICY
    if "credit" in fr or "insufficient" in fr:
        return TaskStatus.CREDIT_INSUFFICIENT
    return TaskStatus.FAILED


def is_retryable(fail_reason: str) -> bool:
    """True if the failure can be automatically retried."""
    fr = (fail_reason or "").lower()
    return any(kw in fr for kw in ("eof", "timeout", "exceedconcurrencylimit", "upload phase"))


def _extract_submit_id(result: dict) -> str:
    sid = (
        result.get("submit_id")
        or result.get("data", {}).get("submit_id")
        or result.get("task_id")
    )
    if not sid:
        raise RuntimeError(f"No submit_id in response: {result}")
    return str(sid)
