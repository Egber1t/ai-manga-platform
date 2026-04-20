"""
SeedDream image generation service.

Wraps Volcengine SeedDream API:
  - text2image  : generate character / scene images from prompt
  - image2image : generate three-view / variant images from reference + prompt

Both calls are fire-and-poll:
  Submit → returns submit_id (api_task_id)
  Poll   → via seedance.query_result (same query endpoint)
"""

from dataclasses import dataclass

from app.services.volcengine import (
    SEEDREAM_BASE_URL,
    SEEDREAM_IMAGE2IMAGE_REQ_KEY,
    SEEDREAM_TEXT2IMAGE_ACTION,
    SEEDREAM_TEXT2IMAGE_REQ_KEY,
    encode_image_bytes,
    encode_image_file,
    post_json,
)


@dataclass
class ImageSubmitResult:
    submit_id: str  # Volcengine task id
    raw_response: dict


async def text2image(
    prompt: str,
    ratio: str = "16:9",      # "9:16" for portrait characters, "16:9" for scenes
    resolution: str = "2k",
) -> ImageSubmitResult:
    """Submit a SeedDream text-to-image task. Returns immediately with task id."""
    body = {
        "req_key": SEEDREAM_TEXT2IMAGE_REQ_KEY,
        "prompt": prompt,
        "ratio": ratio,
        "resolution_type": resolution,
        "return_url": True,
    }
    result = await post_json(SEEDREAM_BASE_URL, SEEDREAM_TEXT2IMAGE_ACTION, body)
    submit_id = _extract_submit_id(result)
    return ImageSubmitResult(submit_id=submit_id, raw_response=result)


async def image2image(
    prompt: str,
    reference_image_path: str | None = None,
    reference_image_bytes: bytes | None = None,
    ratio: str = "3:2",
    resolution: str = "2k",
) -> ImageSubmitResult:
    """
    Submit a SeedDream image-to-image task.
    Provide either a file path or raw bytes for the reference image.
    """
    if reference_image_path:
        ref_b64 = encode_image_file(reference_image_path)
    elif reference_image_bytes:
        ref_b64 = encode_image_bytes(reference_image_bytes)
    else:
        raise ValueError("Provide reference_image_path or reference_image_bytes")

    body = {
        "req_key": SEEDREAM_IMAGE2IMAGE_REQ_KEY,
        "prompt": prompt,
        "binary_data_base64": [ref_b64],
        "ratio": ratio,
        "resolution_type": resolution,
        "return_url": True,
    }
    result = await post_json(SEEDREAM_BASE_URL, SEEDREAM_TEXT2IMAGE_ACTION, body)
    submit_id = _extract_submit_id(result)
    return ImageSubmitResult(submit_id=submit_id, raw_response=result)


def _extract_submit_id(result: dict) -> str:
    # Volcengine may return submit_id at top level or nested
    sid = (
        result.get("submit_id")
        or result.get("data", {}).get("submit_id")
        or result.get("task_id")
    )
    if not sid:
        raise RuntimeError(f"No submit_id in response: {result}")
    return str(sid)
