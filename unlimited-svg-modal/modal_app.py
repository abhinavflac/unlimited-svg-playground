"""Serverless GPU + FastAPI Backend for Unlimited SVG Playground on Modal.

Runs on Modal's Starter plan ($0/month + $30/month free compute credits) with
scale-to-zero NVIDIA L4 (24 GB BF16) GPUs — zero idle cost and no monthly
subscription required.

Exposes the exact same authenticated FastAPI contract as unlimited-svg-backend/
so unlimited-svg-playground (Next.js on Vercel) connects directly via
FASTAPI_BACKEND_URL + BACKEND_API_KEY.
"""

import hmac
import math
import os
import re
import sys
import tempfile
import threading
import time
import traceback
import uuid
from pathlib import Path
from typing import Optional

import modal

APP_NAME = "unlimited-svg-playground"
MODEL_ID = "baidu/Unlimited-SVG"
PROMPT = "<image> SVG:"
INPUT_RESOLUTION = 2048
CONTEXT_LIMIT = 32768
DEFAULT_MAX_NEW_TOKENS = 12288
MAX_NEW_TOKENS = 28000
IMAGE_TOKEN_ID = 128815
PATCH_SIZE = 16
DOWNSAMPLE_RATIO = 4
JOB_TTL_SECONDS = 1800
QUEUE_TIMEOUT_SECONDS = 600
GENERATION_STALL_SECONDS = 240
GPU_JOB_TIMEOUT_SECONDS = 1800
GPU_SCALEDOWN_SECONDS = 300
PARTIAL_PUBLISH_SECONDS = 1.0
MAX_PARTIAL_CHARS = 700_000
MAX_CONCURRENT_JOBS = 2

BACKEND_APP_LOCAL_DIR = Path(__file__).resolve().parent.parent / "unlimited-svg-backend" / "app"

app = modal.App(APP_NAME)

hf_cache_volume = modal.Volume.from_name("unlimited-svg-hf-cache", create_if_missing=True)
job_store = modal.Dict.from_name("unlimited-svg-jobs", create_if_missing=True)

# Official baidu/Unlimited-SVG verified Transformers 4.46.3 BF16 GPU image
gpu_image = (
    modal.Image.debian_slim(python_version="3.12")
    .pip_install(
        "torch==2.6.0",
        "torchvision==0.21.0",
        "transformers==4.46.3",
        "tokenizers==0.20.3",
        "safetensors==0.8.0",
        "huggingface-hub==0.36.0",
        "accelerate==1.16.0",
        "einops==0.8.2",
        "addict==2.4.0",
        "easydict==1.14",
        "pillow==11.2.1",
        "requests==2.34.2",
        "matplotlib",
        "hf_transfer",
        "defusedxml==0.7.1",
    )
    .env(
        {
            "HF_HOME": "/cache/huggingface",
            "HF_HUB_ENABLE_HF_TRANSFER": "1",
            "PYTORCH_CUDA_ALLOC_CONF": "expandable_segments:True",
        }
    )
    .add_local_dir(str(BACKEND_APP_LOCAL_DIR), remote_path="/root/backend_app")
)

# Ultra-lightweight CPU image for the FastAPI gateway (no GPU billed while polling/validating)
web_image = (
    modal.Image.debian_slim(python_version="3.12")
    .pip_install(
        "fastapi==0.115.12",
        "python-multipart==0.0.20",
        "pillow==11.2.1",
        "defusedxml==0.7.1",
        "pydantic==2.11.3",
    )
    .add_local_dir(str(BACKEND_APP_LOCAL_DIR), remote_path="/root/backend_app")
)


def _flatten_alpha(image):
    """Composite transparent pixels onto pure white per baidu/Unlimited-SVG model card."""
    from PIL import Image

    if image.mode not in ("RGBA", "LA", "PA") and "transparency" not in image.info:
        return image.convert("RGB")
    rgba = image.convert("RGBA")
    white = Image.new("RGB", rgba.size, (255, 255, 255))
    white.paste(rgba, mask=rgba.getchannel("A"))
    return white


@app.cls(
    image=gpu_image,
    gpu="L4",
    volumes={"/cache/huggingface": hf_cache_volume},
    scaledown_window=GPU_SCALEDOWN_SECONDS,
    timeout=GPU_JOB_TIMEOUT_SECONDS,
    startup_timeout=600,
    max_containers=MAX_CONCURRENT_JOBS,
)
class SvgInferenceWorker:
    """Scale-to-zero NVIDIA L4 (24 GB BF16) worker running baidu/Unlimited-SVG."""

    @modal.enter()
    def load_model(self) -> None:
        import torch
        from huggingface_hub import snapshot_download
        from safetensors import safe_open
        from safetensors.torch import load_file
        from transformers import AutoModel, AutoTokenizer

        print(f"[modal-gpu] loading {MODEL_ID}...", flush=True)
        model_path = snapshot_download(MODEL_ID)
        hf_cache_volume.commit()

        self.tokenizer = AutoTokenizer.from_pretrained(model_path, trust_remote_code=True)

        options: dict = {"low_cpu_mem_usage": True}
        weights = sorted(Path(model_path).glob("model*.safetensors"))
        if len(weights) == 1:
            with safe_open(weights[0], framework="pt", device="cpu") as shard:
                metadata = shard.metadata()
            if metadata is None:
                options = {"low_cpu_mem_usage": False, "state_dict": load_file(weights[0])}

        try:
            self.model = (
                AutoModel.from_pretrained(
                    model_path,
                    trust_remote_code=True,
                    use_safetensors=True,
                    torch_dtype=torch.bfloat16,
                    attn_implementation="eager",
                    **options,
                )
                .eval()
                .cuda()
            )
        except Exception as exc:
            print(f"[modal-gpu] primary load failed ({exc!r}); retrying low_cpu_mem_usage=True", flush=True)
            self.model = (
                AutoModel.from_pretrained(
                    model_path,
                    trust_remote_code=True,
                    use_safetensors=True,
                    torch_dtype=torch.bfloat16,
                    attn_implementation="eager",
                    low_cpu_mem_usage=True,
                )
                .eval()
                .cuda()
            )

        dyn_mod = sys.modules[type(self.model).__module__]
        self._format_messages = dyn_mod.format_messages
        self._text_encode = dyn_mod.text_encode
        self._load_pil_images = dyn_mod.load_pil_images
        self._BasicImageTransform = dyn_mod.BasicImageTransform
        print(f"[modal-gpu] model ready on {torch.cuda.get_device_name(0)}", flush=True)

    def _build_inputs(self, prepared_image_path: str):
        import torch
        from PIL import ImageOps

        conversation = [
            {"role": "<|User|>", "content": PROMPT, "images": [prepared_image_path]},
            {"role": "<|Assistant|>", "content": ""},
        ]
        prompt = self._format_messages(conversations=conversation, sft_format="plain", system_prompt="")
        images = self._load_pil_images(conversation)
        transform = self._BasicImageTransform(mean=(0.5, 0.5, 0.5), std=(0.5, 0.5, 0.5), normalize=True)
        num_queries = math.ceil((INPUT_RESOLUTION // PATCH_SIZE) / DOWNSAMPLE_RATIO)
        text_splits = prompt.split("<image>")

        tokenized_str: list[int] = []
        seq_mask: list[bool] = []
        image_tensors = []
        spatial: list[list[int]] = []

        for text_sep, image in zip(text_splits, images):
            sep_tokens = self._text_encode(self.tokenizer, text_sep, bos=False, eos=False)
            tokenized_str += sep_tokens
            seq_mask += [False] * len(sep_tokens)

            global_view = ImageOps.pad(
                image,
                (INPUT_RESOLUTION, INPUT_RESOLUTION),
                color=tuple(int(x * 255) for x in transform.mean),
            )
            image_tensors.append(transform(global_view).to(torch.bfloat16))
            spatial.append([1, 1])

            image_tokens = ([IMAGE_TOKEN_ID] * num_queries + [IMAGE_TOKEN_ID]) * num_queries
            image_tokens += [IMAGE_TOKEN_ID]
            tokenized_str += image_tokens
            seq_mask += [True] * len(image_tokens)

        tail_tokens = self._text_encode(self.tokenizer, text_splits[-1], bos=False, eos=False)
        tokenized_str += tail_tokens
        seq_mask += [False] * len(tail_tokens)

        tokenized_str = [0] + tokenized_str
        seq_mask = [False] + seq_mask

        return (
            torch.LongTensor(tokenized_str),
            torch.tensor(seq_mask, dtype=torch.bool),
            torch.stack(image_tensors, dim=0),
            torch.tensor(spatial, dtype=torch.long),
            len(tokenized_str),
        )

    def _run_inference_core(
        self,
        clean_png_bytes: bytes,
        temperature: float,
        max_tokens: int,
        job_id: Optional[str] = None,
    ) -> dict:
        import io
        import torch
        from PIL import Image, ImageOps
        from transformers import TextIteratorStreamer

        if "/root" not in sys.path:
            sys.path.insert(0, "/root")
        from backend_app.svg_sanitizer import SvgSanitizationError, extract_and_sanitize_svg

        def _update_record(**updates) -> None:
            if not job_id:
                return
            try:
                rec = job_store.get(job_id)
                if isinstance(rec, dict):
                    rec.update(updates)
                    rec["updated_at"] = time.time()
                    job_store[job_id] = rec
            except Exception as exc:
                print(f"[modal-gpu] job_store update warning: {exc!r}", flush=True)

        def _publish_partial(text: str) -> None:
            """Expose the in-progress SVG so the browser can draw it live."""
            if not job_id:
                return
            try:
                job_store[f"partial:{job_id}"] = text
            except Exception as exc:
                print(f"[modal-gpu] partial publish warning: {exc!r}", flush=True)

        def _clear_partial() -> None:
            if not job_id:
                return
            try:
                job_store.pop(f"partial:{job_id}")
            except Exception:
                pass

        started = time.perf_counter()
        torch.cuda.reset_peak_memory_stats()
        gpu_name = torch.cuda.get_device_name(0)

        _update_record(
            status="generating",
            phase_message=f"Running baidu/Unlimited-SVG on {gpu_name}...",
            started_at=time.time(),
            take=1,
        )

        with tempfile.TemporaryDirectory() as tmpdir:
            prepared_path = Path(tmpdir) / "input.png"
            with Image.open(io.BytesIO(clean_png_bytes)) as img:
                padded = ImageOps.pad(
                    _flatten_alpha(ImageOps.exif_transpose(img)),
                    (INPUT_RESOLUTION, INPUT_RESOLUTION),
                    method=Image.Resampling.BICUBIC,
                    color=(127, 127, 127),
                )
                padded.save(prepared_path, format="PNG")

            input_ids, images_seq_mask, images_ori, images_spatial_crop, prompt_tokens = (
                self._build_inputs(str(prepared_path))
            )
            images_crop = torch.zeros((1, 3, INPUT_RESOLUTION, INPUT_RESOLUTION))

            budget = max(512, min(int(max_tokens or DEFAULT_MAX_NEW_TOKENS), MAX_NEW_TOKENS, CONTEXT_LIMIT - prompt_tokens))
            streamer = TextIteratorStreamer(
                self.tokenizer,
                skip_prompt=True,
                skip_special_tokens=False,
                timeout=300.0,
            )

            gen_kwargs: dict = dict(
                input_ids=input_ids.unsqueeze(0).cuda(),
                images=[(images_crop.cuda(), images_ori.cuda())],
                images_seq_mask=images_seq_mask.unsqueeze(0).cuda(),
                images_spatial_crop=images_spatial_crop,
                eos_token_id=self.tokenizer.eos_token_id,
                streamer=streamer,
                max_new_tokens=budget,
                use_cache=True,
            )
            if temperature and temperature > 0.0:
                gen_kwargs.update(
                    do_sample=True,
                    temperature=float(temperature),
                    top_p=1.0,
                    top_k=0,
                    repetition_penalty=1.0,
                )
            else:
                gen_kwargs.update(
                    do_sample=False,
                    no_repeat_ngram_size=0,
                    repetition_penalty=1.0,
                )

            worker_err: list[BaseException] = []

            def _gen_thread() -> None:
                try:
                    with torch.autocast("cuda", dtype=torch.bfloat16), torch.no_grad():
                        self.model.generate(**gen_kwargs)
                except BaseException as exc:
                    worker_err.append(exc)
                    traceback.print_exc()

            thread = threading.Thread(target=_gen_thread, daemon=True)
            thread.start()

            eos_text = self.tokenizer.decode([self.tokenizer.eos_token_id], skip_special_tokens=False)
            chunks: list[str] = []
            tokens_generated = 0
            last_push = 0
            last_partial_at = 0.0

            for piece in streamer:
                clean_piece = piece.replace(eos_text, "")
                if clean_piece:
                    chunks.append(clean_piece)
                    tokens_generated += 1
                    if job_id and (tokens_generated - last_push) >= 64:
                        last_push = tokens_generated
                        _update_record(
                            status="generating",
                            phase_message=f"Generating vector paths ({tokens_generated:,} tokens)...",
                            tokens_generated=tokens_generated,
                        )
                    now = time.perf_counter()
                    if job_id and (now - last_partial_at) >= PARTIAL_PUBLISH_SECONDS:
                        last_partial_at = now
                        _publish_partial("".join(chunks)[:MAX_PARTIAL_CHARS])

            thread.join(timeout=60.0)
            if worker_err:
                raise worker_err[0]

        raw_output = "".join(chunks)
        peak_vram_mb = round(torch.cuda.max_memory_allocated() / (1024 * 1024), 1)
        duration_ms = int(round((time.perf_counter() - started) * 1000))

        _update_record(
            status="sanitizing",
            phase_message="Validating and sanitizing generated SVG XML...",
            tokens_generated=tokens_generated,
        )

        try:
            sanitized = extract_and_sanitize_svg(raw_output)
        except SvgSanitizationError as exc:
            print(f"[modal-gpu] SVG sanitization failed: {exc}", flush=True)
            _clear_partial()
            _update_record(
                status="failed",
                phase_message="Generated SVG failed XML safety validation.",
                error_code="invalid_svg_output",
                error_message="The model output did not form a complete, valid SVG. Try a simpler image or higher temperature.",
                completed_at=time.time(),
            )
            raise

        metrics = {
            "duration_ms": duration_ms,
            "takes": 1,
            "tokens_generated": tokens_generated,
            "peak_vram_mb": peak_vram_mb,
            "gpu_name": gpu_name,
            "svg_byte_size": len(sanitized.svg.encode("utf-8")),
            "sanitized_elements_removed": sanitized.removed_items,
        }

        print(
            f"[modal-gpu] completed job={job_id or 'cli'} tokens={tokens_generated} "
            f"duration={duration_ms}ms peak_vram={peak_vram_mb}MB svg_bytes={metrics['svg_byte_size']}",
            flush=True,
        )

        _update_record(
            status="completed",
            phase_message="SVG reconstruction complete.",
            completed_at=time.time(),
            take=1,
            tokens_generated=tokens_generated,
            svg=sanitized.svg,
            metrics=metrics,
            error_code=None,
            error_message=None,
        )
        _clear_partial()
        return {"svg": sanitized.svg, "metrics": metrics}

    @modal.method()
    def run_job(
        self,
        job_id: str,
        clean_png_bytes: bytes,
        temperature: float = 0.0,
        max_tokens: int = DEFAULT_MAX_NEW_TOKENS,
    ) -> dict:
        try:
            return self._run_inference_core(clean_png_bytes, temperature, max_tokens, job_id=job_id)
        except Exception as exc:
            print(f"[modal-gpu] job {job_id} error: {exc!r}", flush=True)
            try:
                job_store.pop(f"partial:{job_id}")
            except Exception:
                pass
            rec = job_store.get(job_id)
            if isinstance(rec, dict) and rec.get("status") != "failed":
                rec.update(
                    {
                        "status": "failed",
                        "phase_message": "Inference failed.",
                        "error_code": "inference_failed",
                        "error_message": "SVG generation failed during model inference. Please retry.",
                        "completed_at": time.time(),
                        "updated_at": time.time(),
                    }
                )
                job_store[job_id] = rec
            raise

    @modal.method()
    def convert_direct(
        self,
        clean_png_bytes: bytes,
        temperature: float = 0.0,
        max_tokens: int = DEFAULT_MAX_NEW_TOKENS,
    ) -> dict:
        return self._run_inference_core(clean_png_bytes, temperature, max_tokens, job_id=None)


def _mark_job_failed(job_id: str, record: dict, code: str, message: str) -> dict:
    """Persist a terminal failure so a killed or stalled worker never leaves a job hanging."""
    now = time.time()
    record.update(
        {
            "status": "failed",
            "phase_message": message,
            "error_code": code,
            "error_message": message,
            "completed_at": now,
            "updated_at": now,
        }
    )
    try:
        job_store[job_id] = record
    except Exception as exc:
        print(f"[modal-backend] job_store failure write warning: {exc!r}", flush=True)

    call_id = record.get("modal_call_id")
    if call_id:
        try:
            modal.FunctionCall.from_id(call_id).cancel()
        except Exception as exc:
            print(f"[modal-backend] cancel warning: {exc!r}", flush=True)

    return record


@app.function(
    image=web_image,
    secrets=[modal.Secret.from_name("unlimited-svg-secrets")],
    scaledown_window=120,
    timeout=60,
)
@modal.asgi_app(label="unlimited-svg-api")
def fastapi_gateway():
    """Lightweight CPU FastAPI backend matching unlimited-svg-backend/ API contract."""
    if "/root" not in sys.path:
        sys.path.insert(0, "/root")

    from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
    from fastapi.responses import JSONResponse

    from backend_app.image_validation import (
        MAX_UPLOAD_BYTES,
        ImageValidationError,
        validate_and_clean_image,
    )

    job_id_re = re.compile(r"^[a-f0-9]{32}$")
    api = FastAPI(title="Unlimited SVG Modal Backend", docs_url=None, redoc_url=None)

    def require_api_key(
        x_backend_api_key: Optional[str] = Header(default=None, alias="X-Backend-API-Key"),
    ) -> None:
        expected = os.environ.get("BACKEND_API_KEY", "").strip()
        if not expected:
            raise HTTPException(status_code=503, detail="Backend API key is not configured.")
        if not x_backend_api_key or not hmac.compare_digest(x_backend_api_key, expected):
            raise HTTPException(status_code=401, detail="Unauthorized.")

    @api.get("/health")
    async def health():
        return JSONResponse({"ok": True, "service": "unlimited-svg-modal-backend"})

    @api.get("/api/v1/status", dependencies=[Depends(require_api_key)])
    async def status():
        return JSONResponse(
            {
                "service": "unlimited-svg-modal-backend",
                "status": "operational",
                "inference_ready": True,
                "model": MODEL_ID,
                "active_jobs": 0,
                "max_concurrent_jobs": MAX_CONCURRENT_JOBS,
                "detail": "Modal L4 serverless GPU ready (scale-to-zero).",
            }
        )

    @api.post("/api/v1/jobs", status_code=202, dependencies=[Depends(require_api_key)])
    async def create_job(
        file: UploadFile = File(...),
        temperature: float = Form(0.0),
        max_tokens: Optional[int] = Form(None),
    ):
        raw = await file.read(MAX_UPLOAD_BYTES + 1)
        await file.close()

        try:
            clean = validate_and_clean_image(raw)
        except ImageValidationError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

        clamped_temp = max(0.0, min(float(temperature), 0.8))
        clamped_tokens = max(512, min(int(max_tokens or DEFAULT_MAX_NEW_TOKENS), MAX_NEW_TOKENS))

        job_id = uuid.uuid4().hex
        now = time.time()
        input_meta = {
            "format": clean.format,
            "mime_type": clean.mime_type,
            "width": clean.width,
            "height": clean.height,
            "byte_size": clean.original_byte_size,
        }

        record = {
            "job_id": job_id,
            "status": "queued",
            "phase_message": "Starting NVIDIA L4 GPU container...",
            "created_at": now,
            "updated_at": now,
            "started_at": None,
            "completed_at": None,
            "temperature": clamped_temp,
            "max_tokens": clamped_tokens,
            "take": 0,
            "tokens_generated": 0,
            "input_image": input_meta,
            "svg": None,
            "metrics": None,
            "error_code": None,
            "error_message": None,
            "modal_call_id": None,
        }
        job_store[job_id] = record

        call = SvgInferenceWorker().run_job.spawn(
            job_id=job_id,
            clean_png_bytes=clean.clean_bytes,
            temperature=clamped_temp,
            max_tokens=clamped_tokens,
        )
        record["modal_call_id"] = call.object_id
        job_store[job_id] = record

        return JSONResponse(
            {
                "job_id": job_id,
                "status": "queued",
                "phase_message": record["phase_message"],
                "input_image": input_meta,
            },
            status_code=202,
        )

    @api.get("/api/v1/jobs/{job_id}", dependencies=[Depends(require_api_key)])
    async def get_job(job_id: str, since: int = 0):
        if not job_id_re.match(job_id):
            raise HTTPException(status_code=400, detail="Invalid job identifier.")
        record = job_store.get(job_id)
        if not isinstance(record, dict):
            raise HTTPException(status_code=404, detail="Job not found or expired.")

        now = time.time()
        status = str(record.get("status") or "")
        created_at = float(record.get("created_at") or now)
        updated_at = float(record.get("updated_at") or created_at)

        if status in ("queued", "starting") and (now - created_at) > QUEUE_TIMEOUT_SECONDS:
            record = _mark_job_failed(
                job_id,
                record,
                "worker_start_timeout",
                "The GPU worker did not start in time. Please retry.",
            )
        elif status in ("generating", "sanitizing") and (now - updated_at) > GENERATION_STALL_SECONDS:
            record = _mark_job_failed(
                job_id,
                record,
                "inference_stalled",
                "Inference stopped responding mid-generation. Try a simpler image or a higher temperature preset.",
            )

        if (time.time() - float(record.get("updated_at", 0))) > JOB_TTL_SECONDS:
            for key in (job_id, f"partial:{job_id}"):
                try:
                    job_store.pop(key)
                except Exception:
                    pass
            raise HTTPException(status_code=404, detail="Job expired.")

        partial = ""
        try:
            stored_partial = job_store.get(f"partial:{job_id}")
            if isinstance(stored_partial, str):
                partial = stored_partial
        except Exception:
            partial = ""

        cursor = max(0, min(int(since or 0), len(partial)))
        payload = {k: v for k, v in record.items() if k != "modal_call_id"}
        payload["partial_delta"] = partial[cursor:]
        payload["partial_length"] = len(partial)
        return JSONResponse(payload)

    @api.delete("/api/v1/jobs/{job_id}", dependencies=[Depends(require_api_key)])
    async def delete_job(job_id: str):
        if not job_id_re.match(job_id):
            raise HTTPException(status_code=400, detail="Invalid job identifier.")
        record = job_store.get(job_id)
        if not isinstance(record, dict):
            raise HTTPException(status_code=404, detail="Job not found.")
        call_id = record.get("modal_call_id")
        if call_id:
            try:
                modal.FunctionCall.from_id(call_id).cancel()
            except Exception:
                pass
        record["status"] = "cancelled"
        record["phase_message"] = "Conversion cancelled."
        record["completed_at"] = time.time()
        record["updated_at"] = time.time()
        job_store[job_id] = record
        try:
            job_store.pop(f"partial:{job_id}")
        except Exception:
            pass
        return JSONResponse({"job_id": job_id, "cancelled": True})

    return api


@app.local_entrypoint()
def benchmark(image_path: str, out_path: str = "output.svg", temperature: float = 0.0):
    """Run a real single-image benchmark against baidu/Unlimited-SVG on Modal L4 GPU."""
    src = Path(image_path)
    if not src.is_file():
        raise FileNotFoundError(f"Image not found: {src}")

    sys.path.insert(0, str(BACKEND_APP_LOCAL_DIR.parent))
    from app.image_validation import validate_and_clean_image

    clean = validate_and_clean_image(src.read_bytes())
    print(f"Uploading {clean.format} {clean.width}x{clean.height} ({clean.original_byte_size} bytes) to Modal L4...")
    t0 = time.perf_counter()
    result = SvgInferenceWorker().convert_direct.remote(
        clean_png_bytes=clean.clean_bytes,
        temperature=temperature,
    )
    wall = time.perf_counter() - t0
    Path(out_path).write_text(result["svg"], encoding="utf-8")
    m = result["metrics"]
    print(
        f"SUCCESS -> {out_path} ({m['svg_byte_size']} bytes) | "
        f"gpu_duration={m['duration_ms']}ms wall={wall:.2f}s | "
        f"tokens={m['tokens_generated']} | peak_vram={m['peak_vram_mb']} MB ({m['gpu_name']})"
    )
