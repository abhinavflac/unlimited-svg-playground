"""FastAPI Backend for Unlimited SVG Playground.

Bridges Next.js server API routes to the Private Hugging Face ZeroGPU Space
with strict server-side image validation, async job orchestration, temp file
cleanup, and strict SVG XML sanitization.
"""

from __future__ import annotations

import hmac
import logging
import re
import time
from typing import Optional

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import JSONResponse

from app.config import Settings, load_settings
from app.hf_client import PrivateSpaceClient
from app.image_validation import MAX_UPLOAD_BYTES, ImageValidationError, validate_and_clean_image
from app.job_store import JobManager
from app.models import JobCreateResponse, JobRecord, ServiceStatusResponse

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger("unlimited_svg_backend.api")

_JOB_ID_RE = re.compile(r"^[a-f0-9]{32}$")


def create_app(
    settings: Optional[Settings] = None,
    space_client: Optional[PrivateSpaceClient] = None,
) -> FastAPI:
    cfg = settings or load_settings()
    client = space_client or PrivateSpaceClient(cfg)
    manager = JobManager(cfg, client)

    status_cache: dict[str, object] = {"checked_at": 0.0, "ready": False, "detail": ""}

    app = FastAPI(
        title="Unlimited SVG Backend",
        version="1.0.0",
        docs_url=None,  # Disable public Swagger UI in production backend
        redoc_url=None,
    )

    def require_backend_key(
        x_backend_api_key: Optional[str] = Header(default=None, alias="X-Backend-API-Key"),
    ) -> None:
        if not cfg.backend_api_key:
            logger.error("BACKEND_API_KEY is not configured; refusing authenticated route.")
            raise HTTPException(status_code=503, detail="Backend authentication is not configured.")
        if not x_backend_api_key or not hmac.compare_digest(x_backend_api_key, cfg.backend_api_key):
            raise HTTPException(status_code=401, detail="Unauthorized.")

    @app.get("/health")
    async def health():
        return JSONResponse({"ok": True, "service": "unlimited-svg-backend"})

    @app.get(
        "/api/v1/status",
        response_model=ServiceStatusResponse,
        dependencies=[Depends(require_backend_key)],
    )
    async def service_status() -> ServiceStatusResponse:
        if not cfg.hf_configured:
            return ServiceStatusResponse(
                status="unconfigured",
                inference_ready=False,
                active_jobs=manager.active_job_count,
                max_concurrent_jobs=cfg.max_concurrent_jobs,
                detail="Private Hugging Face Space credentials are not configured.",
            )

        now = time.monotonic()
        if now - float(status_cache["checked_at"]) > 15.0:
            ready, detail = await client.probe_status()
            status_cache["checked_at"] = now
            status_cache["ready"] = ready
            status_cache["detail"] = detail

        ready = bool(status_cache["ready"])
        return ServiceStatusResponse(
            status="operational" if ready else "degraded",
            inference_ready=ready,
            active_jobs=manager.active_job_count,
            max_concurrent_jobs=cfg.max_concurrent_jobs,
            detail=str(status_cache["detail"]),
        )

    @app.post(
        "/api/v1/jobs",
        response_model=JobCreateResponse,
        status_code=202,
        dependencies=[Depends(require_backend_key)],
    )
    async def create_job(
        file: UploadFile = File(...),
        temperature: float = Form(0.0),
        max_tokens: Optional[int] = Form(None),
    ) -> JobCreateResponse:
        if not cfg.hf_configured:
            raise HTTPException(
                status_code=503,
                detail="Inference service is not configured.",
            )

        if manager.active_job_count >= cfg.max_concurrent_jobs * 3:
            raise HTTPException(
                status_code=429,
                detail="Inference queue is temporarily full. Please wait a moment and try again.",
            )

        # Read up to MAX_UPLOAD_BYTES + 1 byte to enforce hard cap before decoding
        raw = await file.read(MAX_UPLOAD_BYTES + 1)
        await file.close()

        try:
            clean_image = validate_and_clean_image(raw)
        except ImageValidationError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

        clamped_temp = max(0.0, min(float(temperature), 0.8))
        clamped_tokens = max(
            512,
            min(int(max_tokens or cfg.default_max_tokens), 30000),
        )

        record = await manager.submit_job(
            clean_image=clean_image,
            temperature=clamped_temp,
            max_tokens=clamped_tokens,
        )
        return JobCreateResponse(
            job_id=record.job_id,
            status=record.status,
            phase_message=record.phase_message,
            input_image=record.input_image,
        )

    @app.get(
        "/api/v1/jobs/{job_id}",
        response_model=JobRecord,
        dependencies=[Depends(require_backend_key)],
    )
    async def get_job(job_id: str) -> JobRecord:
        if not _JOB_ID_RE.match(job_id):
            raise HTTPException(status_code=400, detail="Invalid job identifier.")
        record = await manager.get_job(job_id)
        if record is None:
            raise HTTPException(status_code=404, detail="Job not found or expired.")
        return record

    @app.delete(
        "/api/v1/jobs/{job_id}",
        dependencies=[Depends(require_backend_key)],
    )
    async def delete_job(job_id: str):
        if not _JOB_ID_RE.match(job_id):
            raise HTTPException(status_code=400, detail="Invalid job identifier.")
        cancelled = await manager.cancel_job(job_id)
        if not cancelled:
            raise HTTPException(status_code=404, detail="Job not found.")
        return JSONResponse({"job_id": job_id, "cancelled": True})

    return app


app = create_app()
