"""Async job store (Upstash Redis REST + in-memory TTL fallback) and worker manager."""

from __future__ import annotations

import asyncio
import logging
import tempfile
import time
import uuid
from pathlib import Path
from typing import Dict, Optional

import httpx

from app.config import Settings
from app.hf_client import InferenceUpstreamError, PrivateSpaceClient
from app.image_validation import CleanImagePayload
from app.models import GenerationMetrics, InputImageMetadata, JobRecord
from app.svg_sanitizer import SvgSanitizationError, extract_and_sanitize_svg

logger = logging.getLogger("unlimited_svg_backend.job_store")


class JobManager:
    """Coordinates async conversion jobs, concurrency limits, temp files, and TTL expiry."""

    def __init__(self, settings: Settings, space_client: PrivateSpaceClient) -> None:
        self._settings = settings
        self._space_client = space_client
        self._semaphore = asyncio.Semaphore(settings.max_concurrent_jobs)
        self._memory_store: Dict[str, JobRecord] = {}
        self._cancel_events: Dict[str, asyncio.Event] = {}
        self._tasks: Dict[str, asyncio.Task[None]] = {}
        self._temp_dir = Path(tempfile.gettempdir()) / "unlimited_svg_backend_tmp"
        self._temp_dir.mkdir(parents=True, exist_ok=True)

    @property
    def active_job_count(self) -> int:
        return sum(1 for task in self._tasks.values() if not task.done())

    async def _redis_set(self, record: JobRecord) -> None:
        if not self._settings.redis_configured:
            return
        key = f"usvg:job:{record.job_id}"
        url = f"{self._settings.upstash_redis_rest_url}/set/{key}"
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                await client.post(
                    url,
                    headers={"Authorization": f"Bearer {self._settings.upstash_redis_rest_token}"},
                    params={"EX": str(self._settings.job_ttl_seconds)},
                    content=record.model_dump_json().encode("utf-8"),
                )
        except Exception as exc:
            logger.warning("Upstash Redis SET failed for %s: %r", record.job_id, exc)

    async def _redis_get(self, job_id: str) -> Optional[JobRecord]:
        if not self._settings.redis_configured:
            return None
        key = f"usvg:job:{job_id}"
        url = f"{self._settings.upstash_redis_rest_url}/get/{key}"
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.get(
                    url,
                    headers={"Authorization": f"Bearer {self._settings.upstash_redis_rest_token}"},
                )
                if resp.status_code == 200:
                    raw = resp.json().get("result")
                    if raw:
                        return JobRecord.model_validate_json(raw)
        except Exception as exc:
            logger.warning("Upstash Redis GET failed for %s: %r", job_id, exc)
        return None

    async def _redis_delete(self, job_id: str) -> None:
        if not self._settings.redis_configured:
            return
        key = f"usvg:job:{job_id}"
        url = f"{self._settings.upstash_redis_rest_url}/del/{key}"
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                await client.post(
                    url,
                    headers={"Authorization": f"Bearer {self._settings.upstash_redis_rest_token}"},
                )
        except Exception:
            pass

    def _prune_expired_memory(self) -> None:
        now = time.time()
        expired = [
            jid
            for jid, rec in self._memory_store.items()
            if (now - rec.updated_at) > self._settings.job_ttl_seconds and jid not in self._tasks
        ]
        for jid in expired:
            self._memory_store.pop(jid, None)

        # Sweep any orphaned temp files older than 15 minutes
        for entry in self._temp_dir.iterdir():
            try:
                if entry.is_file() and (now - entry.stat().st_mtime) > 900:
                    entry.unlink(missing_ok=True)
            except OSError:
                pass

    async def _save(self, record: JobRecord) -> None:
        record.updated_at = time.time()
        self._memory_store[record.job_id] = record
        await self._redis_set(record)

    async def get_job(self, job_id: str) -> Optional[JobRecord]:
        self._prune_expired_memory()
        if job_id in self._memory_store:
            return self._memory_store[job_id]
        return await self._redis_get(job_id)

    async def submit_job(
        self,
        clean_image: CleanImagePayload,
        temperature: float,
        max_tokens: int,
    ) -> JobRecord:
        self._prune_expired_memory()

        job_id = uuid.uuid4().hex
        now = time.time()
        temp_file = self._temp_dir / f"{job_id}.png"
        temp_file.write_bytes(clean_image.clean_bytes)

        record = JobRecord(
            job_id=job_id,
            status="queued",
            phase_message="Queued for ZeroGPU inference...",
            created_at=now,
            updated_at=now,
            temperature=temperature,
            max_tokens=max_tokens,
            input_image=InputImageMetadata(
                format=clean_image.format,
                mime_type=clean_image.mime_type,
                width=clean_image.width,
                height=clean_image.height,
                byte_size=clean_image.original_byte_size,
            ),
        )
        await self._save(record)

        cancel_event = asyncio.Event()
        self._cancel_events[job_id] = cancel_event
        task = asyncio.create_task(self._run_job(job_id, temp_file, cancel_event))
        self._tasks[job_id] = task
        return record

    async def cancel_job(self, job_id: str) -> bool:
        record = await self.get_job(job_id)
        if record is None:
            return False

        cancel_event = self._cancel_events.get(job_id)
        if cancel_event:
            cancel_event.set()
        task = self._tasks.get(job_id)
        if task and not task.done():
            task.cancel()

        record.status = "cancelled"
        record.phase_message = "Conversion cancelled."
        record.completed_at = time.time()
        await self._save(record)
        return True

    async def _run_job(self, job_id: str, temp_file: Path, cancel_event: asyncio.Event) -> None:
        started_monotonic = time.perf_counter()
        record = self._memory_store.get(job_id)
        if record is None:
            temp_file.unlink(missing_ok=True)
            return

        async def _update_progress(status: str, message: str, take: int, tokens: int) -> None:
            record.status = status  # type: ignore[assignment]
            record.phase_message = message
            record.take = take
            record.tokens_generated = tokens
            await self._save(record)

        try:
            async with self._semaphore:
                if cancel_event.is_set():
                    raise asyncio.CancelledError()

                record.started_at = time.time()
                image_bytes = temp_file.read_bytes()
                # Delete temporary image file as soon as it is loaded into memory
                temp_file.unlink(missing_ok=True)

                output = await asyncio.wait_for(
                    self._space_client.generate_svg(
                        image_bytes=image_bytes,
                        temperature=record.temperature,
                        max_tokens=record.max_tokens,
                        on_progress=_update_progress,
                        cancel_event=cancel_event,
                    ),
                    timeout=self._settings.job_timeout_seconds,
                )

                record.status = "sanitizing"
                record.phase_message = "Validating and sanitizing generated SVG XML..."
                await self._save(record)

                sanitized = extract_and_sanitize_svg(output.raw_text)
                duration_ms = int(round((time.perf_counter() - started_monotonic) * 1000))

                record.status = "completed"
                record.phase_message = "SVG reconstruction complete."
                record.completed_at = time.time()
                record.take = output.takes
                record.tokens_generated = output.tokens_generated
                record.svg = sanitized.svg
                record.metrics = GenerationMetrics(
                    duration_ms=duration_ms,
                    takes=output.takes,
                    tokens_generated=output.tokens_generated,
                    peak_vram_mb=output.peak_vram_mb,
                    gpu_name=output.gpu_name,
                    svg_byte_size=len(sanitized.svg.encode("utf-8")),
                    sanitized_elements_removed=sanitized.removed_items,
                )
                await self._save(record)
        except asyncio.CancelledError:
            record.status = "cancelled"
            record.phase_message = "Conversion cancelled."
            record.completed_at = time.time()
            await self._save(record)
        except asyncio.TimeoutError:
            logger.error("Job %s timed out after %ss", job_id, self._settings.job_timeout_seconds)
            record.status = "failed"
            record.phase_message = "Generation timed out."
            record.error_code = "timeout"
            record.error_message = "Generation exceeded the server time limit. Try a simpler image."
            record.completed_at = time.time()
            await self._save(record)
        except InferenceUpstreamError as exc:
            logger.error("Job %s upstream failure [%s]: %s", job_id, exc.code, exc.detail or exc.public_message)
            record.status = "failed"
            record.phase_message = "Inference failed."
            record.error_code = exc.code
            record.error_message = exc.public_message
            record.completed_at = time.time()
            await self._save(record)
        except SvgSanitizationError as exc:
            logger.error("Job %s SVG sanitization failure: %s", job_id, exc)
            record.status = "failed"
            record.phase_message = "Generated SVG failed XML safety validation."
            record.error_code = "invalid_svg_output"
            record.error_message = "The model output could not be validated as safe SVG. Try regenerating."
            record.completed_at = time.time()
            await self._save(record)
        except Exception as exc:
            logger.exception("Job %s unexpected error: %r", job_id, exc)
            record.status = "failed"
            record.phase_message = "Unexpected backend error."
            record.error_code = "internal_error"
            record.error_message = "An unexpected server error occurred during conversion."
            record.completed_at = time.time()
            await self._save(record)
        finally:
            temp_file.unlink(missing_ok=True)
            self._cancel_events.pop(job_id, None)
            self._tasks.pop(job_id, None)
