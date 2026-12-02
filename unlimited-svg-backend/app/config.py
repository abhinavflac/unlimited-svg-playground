"""Runtime configuration for Unlimited SVG FastAPI Backend."""

from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    hf_space_url: str
    hf_token: str
    hf_space_shared_secret: str
    backend_api_key: str
    upstash_redis_rest_url: str
    upstash_redis_rest_token: str
    max_concurrent_jobs: int
    job_timeout_seconds: int
    job_ttl_seconds: int
    max_takes: int
    default_max_tokens: int
    space_connect_timeout_seconds: float
    space_read_timeout_seconds: float

    @property
    def hf_configured(self) -> bool:
        return bool(self.hf_space_url and self.hf_token)

    @property
    def redis_configured(self) -> bool:
        return bool(self.upstash_redis_rest_url and self.upstash_redis_rest_token)


def load_settings() -> Settings:
    return Settings(
        hf_space_url=os.environ.get("HF_SPACE_URL", "").strip().rstrip("/"),
        hf_token=os.environ.get("HF_TOKEN", "").strip(),
        hf_space_shared_secret=os.environ.get("HF_SPACE_SHARED_SECRET", "").strip(),
        backend_api_key=os.environ.get("BACKEND_API_KEY", "").strip(),
        upstash_redis_rest_url=os.environ.get("UPSTASH_REDIS_REST_URL", "").strip().rstrip("/"),
        upstash_redis_rest_token=os.environ.get("UPSTASH_REDIS_REST_TOKEN", "").strip(),
        max_concurrent_jobs=max(1, int(os.environ.get("MAX_CONCURRENT_JOBS", "2"))),
        job_timeout_seconds=max(30, int(os.environ.get("JOB_TIMEOUT_SECONDS", "360"))),
        job_ttl_seconds=max(120, int(os.environ.get("JOB_TTL_SECONDS", "1800"))),
        max_takes=max(1, min(int(os.environ.get("MAX_TAKES", "4")), 8)),
        default_max_tokens=max(512, min(int(os.environ.get("DEFAULT_MAX_TOKENS", "8192")), 30000)),
        space_connect_timeout_seconds=float(os.environ.get("SPACE_CONNECT_TIMEOUT_SECONDS", "25")),
        space_read_timeout_seconds=float(os.environ.get("SPACE_READ_TIMEOUT_SECONDS", "220")),
    )
