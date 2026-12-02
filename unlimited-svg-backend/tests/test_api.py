"""Integration tests for FastAPI backend endpoints, auth, and async job flow."""

from __future__ import annotations

import io
import time

from fastapi.testclient import TestClient
from PIL import Image

from app.config import Settings
from app.hf_client import PrivateSpaceClient, SpaceGenerationOutput
from app.main import create_app


class _StubSpaceClient(PrivateSpaceClient):
    """Test-only stand-in for network transport to HF Space in unit tests."""

    async def probe_status(self) -> tuple[bool, str]:
        return True, "Reachable in test harness."

    async def generate_svg(self, image_bytes, temperature, max_tokens, on_progress=None, cancel_event=None):
        if on_progress:
            await on_progress("generating", "Generating...", 1, 128)
        return SpaceGenerationOutput(
            raw_text=(
                '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" onload="alert(1)">'
                '<script>bad()</script>'
                '<rect x="4" y="4" width="56" height="56" fill="#3b82f6"/>'
                "</svg>"
            ),
            takes=1,
            tokens_generated=128,
            peak_vram_mb=12480.5,
            gpu_name="NVIDIA H200",
        )


def _test_settings() -> Settings:
    return Settings(
        hf_space_url="https://example-space.hf.space",
        hf_token="hf_test_token",
        hf_space_shared_secret="",
        backend_api_key="test-secret-key",
        upstash_redis_rest_url="",
        upstash_redis_rest_token="",
        max_concurrent_jobs=2,
        job_timeout_seconds=60,
        job_ttl_seconds=300,
        max_takes=2,
        default_max_tokens=4096,
        space_connect_timeout_seconds=5.0,
        space_read_timeout_seconds=10.0,
    )


def _png_bytes() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), (10, 20, 30)).save(buf, format="PNG")
    return buf.getvalue()


def test_requires_backend_api_key():
    app = create_app(settings=_test_settings(), space_client=_StubSpaceClient(_test_settings()))
    client = TestClient(app)

    assert client.get("/health").status_code == 200
    assert client.get("/api/v1/status").status_code == 401
    assert client.post("/api/v1/jobs", files={"file": ("x.png", _png_bytes(), "image/png")}).status_code == 401


def test_end_to_end_async_job_sanitizes_svg_and_records_metrics():
    settings = _test_settings()
    app = create_app(settings=settings, space_client=_StubSpaceClient(settings))
    headers = {"X-Backend-API-Key": settings.backend_api_key}

    with TestClient(app) as client:
        status_resp = client.get("/api/v1/status", headers=headers)
        assert status_resp.status_code == 200
        assert status_resp.json()["status"] == "operational"

        create_resp = client.post(
            "/api/v1/jobs",
            headers=headers,
            files={"file": ("spoofed.exe", _png_bytes(), "application/octet-stream")},
            data={"temperature": "0.0"},
        )
        assert create_resp.status_code == 202
        job_id = create_resp.json()["job_id"]

        # Poll until background task finishes
        final_payload = None
        for _ in range(30):
            poll = client.get(f"/api/v1/jobs/{job_id}", headers=headers)
            assert poll.status_code == 200
            body = poll.json()
            if body["status"] in ("completed", "failed"):
                final_payload = body
                break
            time.sleep(0.05)

        assert final_payload is not None
        assert final_payload["status"] == "completed"
        svg = final_payload["svg"]
        assert "<script" not in svg.lower()
        assert "onload" not in svg.lower()
        assert '<rect x="4" y="4" width="56" height="56" fill="#3b82f6"' in svg
        assert final_payload["metrics"]["takes"] == 1
        assert final_payload["metrics"]["sanitized_elements_removed"] >= 2


def test_rejects_non_image_file_even_with_image_mime_header():
    settings = _test_settings()
    app = create_app(settings=settings, space_client=_StubSpaceClient(settings))
    headers = {"X-Backend-API-Key": settings.backend_api_key}

    with TestClient(app) as client:
        resp = client.post(
            "/api/v1/jobs",
            headers=headers,
            files={"file": ("fake.png", b"<html><script>alert(1)</script></html>", "image/png")},
        )
        assert resp.status_code == 415
