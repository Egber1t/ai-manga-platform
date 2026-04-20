"""
Standalone video task poller.  Run as a separate process:
    python poller.py

Polls the DB every POLL_INTERVAL seconds, enforces Seedance concurrency
(MAX_CONCURRENT=3), submits queued tasks, and updates results.
"""

import asyncio
import logging
import sys

from app.poller_utils import poll_cycle_once
from app.services.temp_files import cleanup_stale_temp_files

POLL_INTERVAL = 15
STALE_TEMP_CLEANUP_INTERVAL = 3600  # seconds

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [poller] %(levelname)s %(message)s",
    stream=sys.stdout,
)
log = logging.getLogger("poller")


async def main() -> None:
    log.info("Poller started. interval=%ds max_concurrent=3", POLL_INTERVAL)
    cleanup_counter = 0

    while True:
        await poll_cycle_once()

        cleanup_counter += POLL_INTERVAL
        if cleanup_counter >= STALE_TEMP_CLEANUP_INTERVAL:
            removed = cleanup_stale_temp_files(STALE_TEMP_CLEANUP_INTERVAL)
            if removed:
                log.info("Cleaned %d stale temp files.", removed)
            cleanup_counter = 0

        await asyncio.sleep(POLL_INTERVAL)


if __name__ == "__main__":
    asyncio.run(main())
