"""
Temporary file management for user-uploaded reference images.

Rules (from architecture doc):
- Only user-uploaded reference images go to temp dir.
- AI-generated images (character, scene, three-view) are saved to persistent asset dirs.
- Temp files are used for a single API call; periodic cleanup removes stale files.
"""

import uuid
from pathlib import Path

from app.config import settings

# Resolved from config; falls back to backend root / uploads
TEMP_DIR = Path(settings.temp_upload_dir)
ASSET_CHARACTER_DIR = Path(settings.asset_character_dir)
ASSET_SCENE_DIR = Path(settings.asset_scene_dir)


def _ensure_dirs() -> None:
    TEMP_DIR.mkdir(parents=True, exist_ok=True)
    ASSET_CHARACTER_DIR.mkdir(parents=True, exist_ok=True)
    ASSET_SCENE_DIR.mkdir(parents=True, exist_ok=True)


def save_temp_upload(data: bytes, suffix: str = ".png") -> Path:
    """
    Save uploaded reference image to the temp directory.
    Returns the absolute path. Call delete_temp_file() after the API call.
    """
    _ensure_dirs()
    filename = f"{uuid.uuid4().hex}{suffix}"
    path = TEMP_DIR / filename
    path.write_bytes(data)
    return path


def delete_temp_file(path: Path | str) -> None:
    p = Path(path)
    try:
        p.unlink(missing_ok=True)
    except OSError:
        pass


def save_asset_image(data: bytes, filename: str, asset_type: str) -> Path:
    """
    Persist an AI-generated image to the appropriate asset directory.
    asset_type: 'character' | 'three_view' → character dir
                'scene'                     → scene dir
    Returns the saved path.
    """
    _ensure_dirs()
    if asset_type in ("character", "three_view"):
        dest = ASSET_CHARACTER_DIR / filename
    else:
        dest = ASSET_SCENE_DIR / filename
    dest.write_bytes(data)
    return dest


def cleanup_stale_temp_files(max_age_seconds: int = 3600) -> int:
    """
    Delete temp files older than max_age_seconds. Returns count removed.
    Designed to be called periodically (e.g., from poller or a startup task).
    """
    import time

    removed = 0
    now = time.time()
    if not TEMP_DIR.exists():
        return 0
    for f in TEMP_DIR.iterdir():
        if f.is_file() and (now - f.stat().st_mtime) > max_age_seconds:
            f.unlink(missing_ok=True)
            removed += 1
    return removed
