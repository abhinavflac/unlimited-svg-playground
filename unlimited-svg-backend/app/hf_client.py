"""Authenticated client for Private Hugging Face ZeroGPU Inference Space."""

from __future__ import annotations

import asyncio
import json
import logging
import re
from dataclasses import dataclass
from typing import Awaitable, Callable, Optional

import httpx

from app.config import Settings

logger = logging.getLogger("unlimited_svg_backend.hf_client")

_COMPLETE_SVG_RE = re.compile(r"<svg\b.*?</svg>", re.DOTALL | re.IGNORECASE)


class InferenceUpstreamError(RuntimeError):
    """Raised when the private Hugging Face Space returns an error or times out."""

    def __init__(self, public_message: str, code: str = "inference_error", detail: str = "") -> None:
        super().__init__(detail or public_message)
        self.public_message = public_message
        self.code = code
        self.detail = detail


@dataclass(frozen=True)
class SpaceGenerationOutput:
    raw_text: str
    takes: int
    tokens_generated: int
    peak_vram_mb: Optional[float]
    gpu_name: Optional[str]


ProgressCallback = Callable[[str, str, int, int], Awaitable[None]]


class PrivateSpaceClient:
    """Server-to-Space client using HF Bearer authentication over Gradio v2 SSE wire."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    def _auth_headers(self) -> dict[str, str]:
        headers = {"Authorization": f"Bearer {self._settings.hf_token}"}
        if self._settings.hf_space_shared_secret:
            headers["X-Space-Secret"] = self._settings.hf_space_shared_secret
        return headers

    async def probe_status(self) -> tuple[bool, str]:
        """Check whether the private HF Space is reachable and online."""
        if not self._settings.hf_configured:
            return False, "HF_SPACE_URL or HF_TOKEN is not configured."

        timeout = httpx.Timeout(connect=8.0, read=10.0, write=8.0, pool=8.0)
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                resp = await client.get(
                    f"{self._settings.hf_space_url}/api/status",
                    headers=self._auth_headers(),
                )
                if resp.status_code == 200:
                    payload = resp.json()
                    if payload.get("online"):
                        return True, "Private ZeroGPU inference Space is reachable."
                    return False, "Inference Space reported non-ready state."
                if resp.status_code in (401, 403):
                    logger.error("Private Space authentication failed with HTTP %s", resp.status_code)
                    return False, "Private Space authentication error."
                logger.warning("Private Space status returned HTTP %s", resp.status_code)
                return False, f"Inference Space returned HTTP {resp.status_code}."
        except httpx.TimeoutException:
            return False, "Inference Space health probe timed out (Space may be cold-starting)."
        except Exception as exc:
            logger.warning("Private Space health probe exception: %r", exc)
            return False, "Inference Space is currently unreachable."

    async def generate_svg(
        self,
        image_bytes: bytes,
        temperature: float,
        max_tokens: int,
        on_progress: Optional[ProgressCallback] = None,
        cancel_event: Optional[asyncio.Event] = None,
    ) -> SpaceGenerationOutput:
        """Upload image to Private Space, stream generation across chained takes, and purge upload."""
        if not self._settings.hf_configured:
            raise InferenceUpstreamError(
                public_message="The inference service is not configured yet.",
                code="service_unconfigured",
            )

        timeout = httpx.Timeout(
            connect=self._settings.space_connect_timeout_seconds,
            read=self._settings.space_read_timeout_seconds,
            write=60.0,
            pool=30.0,
        )
        headers = self._auth_headers()
        upload_id: Optional[str] = None

        async with httpx.AsyncClient(timeout=timeout) as client:
            if on_progress:
                await on_progress("uploading", "Uploading validated image to inference worker...", 0, 0)

            try:
                up_resp = await client.post(
                    f"{self._settings.hf_space_url}/api/upload",
                    headers={**headers, "Content-Type": "application/octet-stream"},
                    content=image_bytes,
                )
            except httpx.TimeoutException as exc:
                raise InferenceUpstreamError(
                    public_message="Timed out while connecting to the inference worker.",
                    code="upstream_timeout",
                    detail=repr(exc),
                ) from exc
            except httpx.HTTPError as exc:
                raise InferenceUpstreamError(
                    public_message="Unable to reach the inference worker right now.",
                    code="upstream_unreachable",
                    detail=repr(exc),
                ) from exc

            if up_resp.status_code in (401, 403):
                logger.error("Private Space /api/upload auth rejected: HTTP %s", up_resp.status_code)
                raise InferenceUpstreamError(
                    public_message="Inference backend authentication failed.",
                    code="upstream_auth_error",
                )
            if up_resp.status_code >= 400:
                logger.error("Private Space /api/upload failed: HTTP %s %s", up_resp.status_code, up_resp.text[:300])
                raise InferenceUpstreamError(
                    public_message="The inference worker rejected the uploaded image.",
                    code="upstream_upload_error",
                )

            upload_id = up_resp.json().get("upload_id")
            if not upload_id:
                raise InferenceUpstreamError(
                    public_message="Unexpected response from inference worker during upload.",
                    code="upstream_protocol_error",
                )

            accumulated = ""
            total_tokens = 0
            peak_vram_mb: Optional[float] = None
            gpu_name: Optional[str] = None
            restarts = 0

            try:
                for take in range(1, self._settings.max_takes + 1):
                    if cancel_event and cancel_event.is_set():
                        raise asyncio.CancelledError()

                    status_label = "generating" if take == 1 else "continuing"
                    msg = (
                        "Running Baidu Unlimited-SVG on ZeroGPU..."
                        if take == 1
                        else f"Continuing long SVG generation (take {take}/{self._settings.max_takes})..."
                    )
                    if on_progress:
                        await on_progress(status_label, msg, take, total_tokens)

                    call_body = {
                        "upload_id": upload_id,
                        "temperature": temperature,
                        "max_tokens": max_tokens,
                        "partial_svg": accumulated,
                        "shared_secret": self._settings.hf_space_shared_secret,
                    }

                    call_resp = await client.post(
                        f"{self._settings.hf_space_url}/gradio_api/call/v2/generate",
                        headers={**headers, "Content-Type": "application/json"},
                        json=call_body,
                    )
                    if call_resp.status_code >= 400:
                        logger.error(
                            "Private Space /gradio_api/call/v2/generate HTTP %s: %s",
                            call_resp.status_code,
                            call_resp.text[:300],
                        )
                        raise InferenceUpstreamError(
                            public_message="Inference worker could not start generation.",
                            code="upstream_start_error",
                        )

                    event_id = call_resp.json().get("event_id")
                    if not event_id:
                        raise InferenceUpstreamError(
                            public_message="Inference worker returned an invalid stream handle.",
                            code="upstream_protocol_error",
                        )

                    take_bytes = 0
                    last_reported_tokens = total_tokens

                    async with client.stream(
                        "GET",
                        f"{self._settings.hf_space_url}/gradio_api/call/v2/generate/{event_id}",
                        headers=headers,
                    ) as stream:
                        if stream.status_code >= 400:
                            logger.error("Private Space SSE stream HTTP %s", stream.status_code)
                            raise InferenceUpstreamError(
                                public_message="Inference stream failed to open.",
                                code="upstream_stream_error",
                            )

                        event_type = ""
                        async for line in stream.aiter_lines():
                            if cancel_event and cancel_event.is_set():
                                raise asyncio.CancelledError()

                            if line.startswith("event:"):
                                event_type = line.split(":", 1)[1].strip()
                                continue
                            if not line.startswith("data:"):
                                continue

                            raw_data = line.split(":", 1)[1].strip()
                            if not raw_data or raw_data == "null":
                                continue

                            try:
                                outer = json.loads(raw_data)
                                payload_str = outer[0] if isinstance(outer, list) and outer else outer
                                payload = json.loads(payload_str) if isinstance(payload_str, str) else payload_str
                            except Exception:
                                continue

                            if not isinstance(payload, dict):
                                continue

                            if payload.get("error"):
                                err_code = str(payload.get("code") or "inference_failed")
                                logger.error("Private Space reported error (%s): %s", err_code, payload.get("error"))
                                if err_code == "quota_exceeded":
                                    raise InferenceUpstreamError(
                                        public_message="GPU capacity is temporarily exhausted. Please try again later.",
                                        code="gpu_quota_exceeded",
                                    )
                                raise InferenceUpstreamError(
                                    public_message="SVG generation failed during model inference.",
                                    code=err_code,
                                    detail=str(payload.get("error")),
                                )

                            delta = payload.get("add")
                            if isinstance(delta, str) and delta:
                                # Guard against continuation restarts where the model starts a fresh <svg
                                if "<svg" in delta and "<svg" in accumulated and take_bytes < 400:
                                    restarts += 1
                                    if restarts >= 3:
                                        raise InferenceUpstreamError(
                                            public_message="Model failed to resume this complex image cleanly. Try a simpler image or higher temperature.",
                                            code="continuation_restart_loop",
                                        )
                                    accumulated = ""
                                accumulated += delta
                                take_bytes += len(delta)
                                total_tokens += 1
                                if on_progress and (total_tokens - last_reported_tokens) >= 64:
                                    last_reported_tokens = total_tokens
                                    await on_progress(
                                        status_label,
                                        f"Generating vector paths ({total_tokens:,} tokens, take {take})...",
                                        take,
                                        total_tokens,
                                    )

                            if payload.get("done"):
                                vram = payload.get("peak_vram_mb")
                                if isinstance(vram, (int, float)) and vram > 0:
                                    peak_vram_mb = max(peak_vram_mb or 0.0, float(vram))
                                if payload.get("gpu_name"):
                                    gpu_name = str(payload["gpu_name"])
                                if event_type == "complete":
                                    break

                    if _COMPLETE_SVG_RE.search(accumulated):
                        return SpaceGenerationOutput(
                            raw_text=accumulated,
                            takes=take,
                            tokens_generated=total_tokens,
                            peak_vram_mb=peak_vram_mb,
                            gpu_name=gpu_name,
                        )

                raise InferenceUpstreamError(
                    public_message="The SVG output did not finish within the maximum GPU take budget. Try cropping or simplifying the image.",
                    code="incomplete_svg",
                )
            finally:
                if upload_id:
                    try:
                        await client.delete(
                            f"{self._settings.hf_space_url}/api/upload/{upload_id}",
                            headers=headers,
                            timeout=10.0,
                        )
                    except Exception:
                        pass
