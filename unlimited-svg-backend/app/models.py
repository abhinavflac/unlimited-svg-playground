"""Pydantic response and internal job models."""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

JobStatus = Literal[
    "queued",
    "uploading",
    "generating",
    "continuing",
    "sanitizing",
    "completed",
    "failed",
    "cancelled",
]


class InputImageMetadata(BaseModel):
    format: str
    mime_type: str
    width: int
    height: int
    byte_size: int


class GenerationMetrics(BaseModel):
    duration_ms: int = Field(ge=0)
    takes: int = Field(ge=0)
    tokens_generated: int = Field(ge=0)
    peak_vram_mb: Optional[float] = None
    gpu_name: Optional[str] = None
    svg_byte_size: Optional[int] = None
    sanitized_elements_removed: int = 0


class JobRecord(BaseModel):
    job_id: str
    status: JobStatus
    phase_message: str
    created_at: float
    updated_at: float
    started_at: Optional[float] = None
    completed_at: Optional[float] = None
    temperature: float = 0.0
    max_tokens: int = 8192
    take: int = 0
    tokens_generated: int = 0
    input_image: InputImageMetadata
    svg: Optional[str] = None
    metrics: Optional[GenerationMetrics] = None
    error_code: Optional[str] = None
    error_message: Optional[str] = None


class JobCreateResponse(BaseModel):
    job_id: str
    status: JobStatus
    phase_message: str
    input_image: InputImageMetadata


class ServiceStatusResponse(BaseModel):
    service: str = "unlimited-svg-backend"
    status: Literal["operational", "degraded", "unconfigured"]
    inference_ready: bool
    model: str = "baidu/Unlimited-SVG"
    active_jobs: int
    max_concurrent_jobs: int
    detail: Optional[str] = None
