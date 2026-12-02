"""Private Hugging Face ZeroGPU Inference Space for baidu/Unlimited-SVG.

Follows the official baidu/Unlimited-SVG model card and Hugging Face's verified
ZeroGPU gr.Server streaming architecture:
  - `import spaces` precedes torch/transformers CUDA initialization.
  - Loads `baidu/Unlimited-SVG` in BF16 with eager attention and the official
    single-shard safetensors metadata workaround.
  - Preprocesses all uploads onto a 2048x2048 gray (127, 127, 127) canvas after
    EXIF orientation correction and white alpha compositing.
  - Streams tokens from `@spaces.GPU(size="xlarge", duration=gpu_duration)` over
    Gradio's `/gradio_api/call/v2/generate` SSE endpoint and supports
    continuation takes (`partial_svg`) so long SVGs finish cleanly within
    ZeroGPU per-call duration caps.
  - Reports real GPU peak VRAM and wall-clock latency per take.
  - Enforces optional shared-secret header (`SPACE_SHARED_SECRET`) on top of
    Hugging Face Private Space Bearer token authentication.
  - Cleans up temporary uploaded images automatically after expiry or request.
"""

import spaces  # Must be imported before torch/transformers touch CUDA

import os

os.environ.setdefault("GRADIO_SSR_MODE", "false")
os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

import hmac
import json
import math
import sys
import tempfile
import threading
import time
import traceback
import uuid
from pathlib import Path
from typing import Iterator

import torch
from fastapi import HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse
from PIL import Image, ImageOps
from safetensors import safe_open
from safetensors.torch import load_file
from transformers import AutoModel, AutoTokenizer, TextIteratorStreamer

# --- Defensive transformers 5.x compatibility shims ---
# baidu/Unlimited-SVG's vendored remote code targets transformers==4.46.3.
# These hasattr-guarded shims are no-ops on 4.46.3 and prevent import failures
# if the Space base image ever ships transformers 5.x.
import types as _types
import transformers.utils as _t_utils
import transformers.utils.import_utils as _t_imports

if not hasattr(_t_imports, "is_torch_fx_available"):
    _t_imports.is_torch_fx_available = lambda: False
if not hasattr(_t_utils, "is_torch_fx_available"):
    _t_utils.is_torch_fx_available = _t_imports.is_torch_fx_available
for _fa in ("is_flash_attn_2_available", "is_flash_attn_greater_or_equal_2_10"):
    if not hasattr(_t_utils, _fa):
        setattr(_t_utils, _fa, lambda: False)
    if not hasattr(_t_imports, _fa):
        setattr(_t_imports, _fa, getattr(_t_utils, _fa))

try:
    import transformers.pytorch_utils as _t_ptu
except ImportError:
    _t_ptu = _types.ModuleType("transformers.pytorch_utils")
    sys.modules["transformers.pytorch_utils"] = _t_ptu
if not hasattr(_t_ptu, "ALL_LAYERNORM_LAYERS"):
    _t_ptu.ALL_LAYERNORM_LAYERS = []
if not hasattr(_t_ptu, "is_torch_greater_or_equal_than_1_13"):
    _t_ptu.is_torch_greater_or_equal_than_1_13 = True

if not hasattr(_t_utils, "add_start_docstrings"):
    def _doc_stub(*_args, **_kwargs):
        def _decorator(fn):
            return fn
        return _decorator

    _t_utils.add_start_docstrings = _doc_stub
    _t_utils.add_start_docstrings_to_model_forward = _doc_stub
    _t_utils.replace_return_docstrings = _doc_stub
# --- End compatibility shims ---

import gradio as gr
import transformers
from huggingface_hub import snapshot_download

from preprocessing import (
    INPUT_RESOLUTION,
    MAX_UPLOAD_BYTES,
    ImageValidationError,
    extract_complete_svg,
    validate_and_prepare_image,
)

MODEL_ID = "baidu/Unlimited-SVG"
PROMPT = "<image> SVG:"
CONTEXT_LIMIT = 32768
DEFAULT_MAX_NEW_TOKENS = 8192
MAX_NEW_TOKENS = 30000

# ZeroGPU duration budgeting:
# size="xlarge" requests duration as-is without the half-card 1.5x multiplier.
# 120s stays safely under the 300s hard cap while minimizing continuation handoffs.
GPU_WINDOW_SECONDS = int(os.environ.get("ZEROGPU_WINDOW_SECONDS", "120"))
PREFILL_MARGIN_SECONDS = 30.0
RATE_SAFETY_FACTOR = 0.85
_TOK_RATE_SEED = 40.0
_TOK_RATE_HISTORY: list[float] = []
_RATE_LOCK = threading.Lock()

IMAGE_TOKEN_ID = 128815
PATCH_SIZE = 16
DOWNSAMPLE_RATIO = 4

# Optional shared secret configured via HF Space Repository Secrets for
# defense-in-depth alongside HF Private Space Bearer token authentication.
SPACE_SHARED_SECRET = os.environ.get("SPACE_SHARED_SECRET", "").strip()

UPLOAD_TTL_SECONDS = int(os.environ.get("UPLOAD_TTL_SECONDS", "900"))  # 15 minutes
UPLOAD_DIR = Path(tempfile.gettempdir()) / "unlimited_svg_uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

_UPLOAD_ID_RE = None


def _verify_shared_secret(provided: str | None) -> None:
    if not SPACE_SHARED_SECRET:
        return
    if not provided or not hmac.compare_digest(provided, SPACE_SHARED_SECRET):
        raise HTTPException(status_code=403, detail="Unauthorized caller.")


def _cleanup_expired_uploads() -> None:
    now = time.time()
    for entry in UPLOAD_DIR.iterdir():
        try:
            if entry.is_file() and (now - entry.stat().st_mtime) > UPLOAD_TTL_SECONDS:
                entry.unlink(missing_ok=True)
        except OSError:
            pass


def _cleanup_loop() -> None:
    while True:
        time.sleep(120)
        _cleanup_expired_uploads()


threading.Thread(target=_cleanup_loop, daemon=True).start()


# --- Load baidu/Unlimited-SVG following the official model card ---
print(f"[startup] downloading/loading {MODEL_ID}", flush=True)
tokenizer = AutoTokenizer.from_pretrained(MODEL_ID, trust_remote_code=True)
model_path = snapshot_download(MODEL_ID)

_weights = sorted(Path(model_path).glob("model*.safetensors"))
_load_options: dict = {"low_cpu_mem_usage": True}
if len(_weights) == 1:
    with safe_open(_weights[0], framework="pt", device="cpu") as _shard:
        _metadata = _shard.metadata()
    if _metadata is None:
        _load_options = {"low_cpu_mem_usage": False, "state_dict": load_file(_weights[0])}

print(f"[startup] load options: {sorted(_load_options)}", flush=True)
try:
    model = AutoModel.from_pretrained(
        model_path,
        trust_remote_code=True,
        use_safetensors=True,
        torch_dtype=torch.bfloat16,
        attn_implementation="eager",
        **_load_options,
    ).eval()
except Exception as _exc:
    print(f"[startup] primary load failed ({_exc!r}); retrying low_cpu_mem_usage=True", flush=True)
    model = AutoModel.from_pretrained(
        model_path,
        trust_remote_code=True,
        use_safetensors=True,
        torch_dtype=torch.bfloat16,
        attn_implementation="eager",
        low_cpu_mem_usage=True,
    ).eval()

if torch.cuda.is_available():
    model = model.cuda()

# Graft GenerationMixin if running under transformers 5.x
from transformers import GenerationMixin as _GenerationMixin

if int(transformers.__version__.split(".")[0]) >= 5 and not issubclass(type(model), _GenerationMixin):
    type(model).__bases__ = (_GenerationMixin,) + type(model).__bases__
    print("[startup] grafted GenerationMixin onto dynamic model class", flush=True)

_MODULE = sys.modules[type(model).__module__]
format_messages = _MODULE.format_messages
text_encode = _MODULE.text_encode
load_pil_images = _MODULE.load_pil_images
BasicImageTransform = _MODULE.BasicImageTransform
print("[startup] baidu/Unlimited-SVG ready", flush=True)


def build_inputs(image_path: str, partial_svg: str = ""):
    """Construct exact global-view (2048x2048, crop_mode=False) model inputs.

    When `partial_svg` is non-empty, appends it to the open assistant turn
    (stripping any trailing EOS token) so generation continues seamlessly
    across multiple ZeroGPU takes.
    """
    conversation = [
        {"role": "<|User|>", "content": PROMPT, "images": [image_path]},
        {"role": "<|Assistant|>", "content": partial_svg},
    ]
    prompt = format_messages(conversations=conversation, sft_format="plain", system_prompt="")
    images = load_pil_images(conversation)
    transform = BasicImageTransform(mean=(0.5, 0.5, 0.5), std=(0.5, 0.5, 0.5), normalize=True)
    num_queries = math.ceil((INPUT_RESOLUTION // PATCH_SIZE) / DOWNSAMPLE_RATIO)  # 32
    text_splits = prompt.split("<image>")

    tokenized_str: list[int] = []
    seq_mask: list[bool] = []
    image_tensors = []
    spatial: list[list[int]] = []

    for text_sep, image in zip(text_splits, images):
        sep_tokens = text_encode(tokenizer, text_sep, bos=False, eos=False)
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

    tail_tokens = text_encode(tokenizer, text_splits[-1], bos=False, eos=False)
    while len(tail_tokens) > 1 and tail_tokens[-1] == tokenizer.eos_token_id:
        tail_tokens.pop()
    tokenized_str += tail_tokens
    seq_mask += [False] * len(tail_tokens)

    tokenized_str = [0] + tokenized_str  # BOS token ID = 0
    seq_mask = [False] + seq_mask

    return (
        torch.LongTensor(tokenized_str),
        torch.tensor(seq_mask, dtype=torch.bool),
        torch.stack(image_tensors, dim=0),
        torch.tensor(spatial, dtype=torch.long),
        len(tokenized_str),
    )


def current_decode_rate() -> float:
    with _RATE_LOCK:
        if _TOK_RATE_HISTORY:
            recent = sorted(_TOK_RATE_HISTORY[-5:])
            rate = recent[len(recent) // 2]
            return max(5.0, min(rate, 150.0))
    return _TOK_RATE_SEED


def gpu_duration(
    image_path: str,
    temperature: float,
    max_tokens: int,
    partial_svg: str = "",
) -> int:
    requested = max_tokens if max_tokens and max_tokens > 0 else DEFAULT_MAX_NEW_TOKENS
    seconds = PREFILL_MARGIN_SECONDS + min(requested, MAX_NEW_TOKENS) / max(current_decode_rate(), 1.0) / RATE_SAFETY_FACTOR
    return int(max(50, min(seconds, GPU_WINDOW_SECONDS)))


@spaces.GPU(size="xlarge", duration=gpu_duration)
def _generate_on_gpu(
    image_path: str,
    temperature: float,
    max_tokens: int,
    partial_svg: str = "",
) -> Iterator[dict]:
    """Run one ZeroGPU streaming take and yield token deltas plus real telemetry."""
    if torch.cuda.is_available():
        model.cuda()
        torch.cuda.reset_peak_memory_stats()

    input_ids, images_seq_mask, images_ori, images_spatial_crop, prompt_tokens = build_inputs(
        image_path, partial_svg
    )

    remaining_ctx = CONTEXT_LIMIT - prompt_tokens
    if remaining_ctx <= 1:
        yield {
            "done": True,
            "tokens": 0,
            "limit": 0,
            "prompt_tokens": prompt_tokens,
            "duration_s": 0.0,
            "peak_vram_mb": 0.0,
            "gpu_name": torch.cuda.get_device_name(0) if torch.cuda.is_available() else "cpu",
            "reason": "context_exhausted",
        }
        return

    requested = max_tokens if max_tokens and max_tokens > 0 else DEFAULT_MAX_NEW_TOKENS
    clamped = max(1, min(requested, MAX_NEW_TOKENS, remaining_ctx))
    time_budget_tokens = int((GPU_WINDOW_SECONDS - PREFILL_MARGIN_SECONDS) * current_decode_rate() * RATE_SAFETY_FACTOR)
    budget = max(1, min(clamped, max(512, time_budget_tokens)))

    print(
        f"[gpu] prompt_tokens={prompt_tokens} requested={requested} budget={budget} "
        f"temperature={temperature:.2f} est_rate={current_decode_rate():.1f}",
        flush=True,
    )

    images_crop = torch.zeros((1, 3, INPUT_RESOLUTION, INPUT_RESOLUTION))
    streamer = TextIteratorStreamer(
        tokenizer,
        skip_prompt=True,
        skip_special_tokens=False,
        timeout=GPU_WINDOW_SECONDS + 120.0,
    )

    gen_kwargs: dict = dict(
        input_ids=input_ids.unsqueeze(0).cuda(),
        images=[(images_crop.cuda(), images_ori.cuda())],
        images_seq_mask=images_seq_mask.unsqueeze(0).cuda(),
        images_spatial_crop=images_spatial_crop,  # stays on CPU, per modeling_unlimitedsvg.py
        eos_token_id=tokenizer.eos_token_id,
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

    worker_error: list[BaseException] = []

    def _worker() -> None:
        try:
            with torch.autocast("cuda", dtype=torch.bfloat16), torch.no_grad():
                model.generate(**gen_kwargs)
        except BaseException as exc:
            worker_error.append(exc)
            traceback.print_exc()

    thread = threading.Thread(target=_worker, daemon=True)
    thread.start()

    eos_text = tokenizer.decode([tokenizer.eos_token_id], skip_special_tokens=False)
    produced = 0
    accumulated = partial_svg
    started = time.perf_counter()

    try:
        for chunk in streamer:
            chunk = chunk.replace(eos_text, "")
            if chunk:
                produced += 1
                accumulated += chunk
                yield {"add": chunk, "tokens": produced}
    finally:
        thread.join(timeout=60.0)
        elapsed = max(time.perf_counter() - started, 1e-6)
        peak_vram_mb = (
            round(torch.cuda.max_memory_allocated() / (1024 * 1024), 1)
            if torch.cuda.is_available()
            else 0.0
        )
        gpu_name = torch.cuda.get_device_name(0) if torch.cuda.is_available() else "cpu"
        if produced > 0:
            with _RATE_LOCK:
                _TOK_RATE_HISTORY.append(produced / elapsed)
        print(
            f"[perf] prompt_tokens={prompt_tokens} generated={produced} "
            f"elapsed={elapsed:.2f}s rate={produced / elapsed:.1f}tok/s "
            f"peak_vram={peak_vram_mb}MB gpu={gpu_name}",
            flush=True,
        )

    if worker_error:
        raise worker_error[0]

    complete = extract_complete_svg(accumulated) is not None
    yield {
        "done": True,
        "tokens": produced,
        "limit": budget,
        "prompt_tokens": prompt_tokens,
        "duration_s": round(elapsed, 3),
        "peak_vram_mb": peak_vram_mb,
        "gpu_name": gpu_name,
        "complete_svg": complete,
    }


def _resolve_upload_path(upload_id: str) -> Path:
    if not upload_id or not isinstance(upload_id, str):
        raise ValueError("Missing upload_id.")
    clean = upload_id.strip()
    if not clean.isalnum() or len(clean) != 32:
        raise ValueError("Invalid upload_id format.")
    candidate = (UPLOAD_DIR / f"{clean}.png").resolve()
    if not str(candidate).startswith(str(UPLOAD_DIR.resolve())) or not candidate.is_file():
        raise FileNotFoundError("Uploaded image not found or expired.")
    return candidate


app = gr.Server(title="Unlimited SVG Inference (Private)")


@app.post("/api/upload")
async def upload_image(request: Request):
    """Validate and preprocess an uploaded image onto the 2048x2048 gray canvas."""
    _verify_shared_secret(request.headers.get("x-space-secret"))
    _cleanup_expired_uploads()

    content = await request.body()
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Image exceeds 10 MB limit.")

    upload_id = uuid.uuid4().hex
    dest = UPLOAD_DIR / f"{upload_id}.png"
    try:
        info = validate_and_prepare_image(content, dest)
    except ImageValidationError as exc:
        dest.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return JSONResponse(
        {
            "upload_id": upload_id,
            "format": info.format,
            "width": info.width,
            "height": info.height,
            "bytes": info.byte_size,
            "canvas": INPUT_RESOLUTION,
        }
    )


@app.delete("/api/upload/{upload_id}")
async def delete_upload(upload_id: str, request: Request):
    """Explicitly purge a temporary uploaded image once all continuation takes finish."""
    _verify_shared_secret(request.headers.get("x-space-secret"))
    try:
        path = _resolve_upload_path(upload_id)
    except (ValueError, FileNotFoundError):
        return JSONResponse({"deleted": False})
    path.unlink(missing_ok=True)
    return JSONResponse({"deleted": True})


@app.api(name="generate", stream_every=0, concurrency_limit=None)
def generate(
    upload_id: str = "",
    temperature: float = 0.0,
    max_tokens: int = DEFAULT_MAX_NEW_TOKENS,
    partial_svg: str = "",
    shared_secret: str = "",
    data: dict | list | None = None,
) -> Iterator[str]:
    """Gradio streaming API endpoint invoking @spaces.GPU inline for ZeroGPU quota attribution."""
    if data is not None:
        if isinstance(data, dict):
            upload_id = str(data.get("upload_id", upload_id) or "")
            if "temperature" in data and data["temperature"] is not None:
                temperature = float(data["temperature"])
            if "max_tokens" in data and data["max_tokens"] is not None:
                max_tokens = int(data["max_tokens"])
            if "partial_svg" in data and data["partial_svg"] is not None:
                partial_svg = str(data["partial_svg"])
            if "shared_secret" in data and data["shared_secret"] is not None:
                shared_secret = str(data["shared_secret"])
        elif isinstance(data, list) and data:
            if data[0] is not None:
                upload_id = str(data[0])
            if len(data) > 1 and data[1] is not None:
                temperature = float(data[1])
            if len(data) > 2 and data[2] is not None:
                max_tokens = int(data[2])
            if len(data) > 3 and data[3] is not None:
                partial_svg = str(data[3])
            if len(data) > 4 and data[4] is not None:
                shared_secret = str(data[4])

    if SPACE_SHARED_SECRET:
        if not shared_secret or not hmac.compare_digest(shared_secret, SPACE_SHARED_SECRET):
            yield json.dumps({"error": "Unauthorized inference call."})
            return

    try:
        clamped_temp = max(0.0, min(float(temperature or 0.0), 1.0))
        clamped_tokens = max(1, min(int(max_tokens or DEFAULT_MAX_NEW_TOKENS), MAX_NEW_TOKENS))
        image_path = _resolve_upload_path(upload_id)
    except Exception as exc:
        yield json.dumps({"error": f"Invalid inference input: {exc}"})
        return

    try:
        for payload in _generate_on_gpu(
            str(image_path),
            clamped_temp,
            clamped_tokens,
            partial_svg or "",
        ):
            yield json.dumps(payload)
    except Exception as exc:
        err_name = type(exc).__name__
        print(f"[generate] error ({err_name}): {exc}", flush=True)
        traceback.print_exc()
        if err_name == "ZeroGPUQuotaExceeded":
            yield json.dumps({"error": "ZeroGPU quota temporarily exhausted.", "code": "quota_exceeded"})
        elif err_name == "ZeroGPUTaskAborted":
            yield json.dumps({"error": "GPU execution interrupted.", "code": "gpu_aborted"})
        else:
            yield json.dumps({"error": f"Inference failed ({err_name}).", "code": "inference_failed"})


@app.get("/api/status")
async def status(request: Request):
    _verify_shared_secret(request.headers.get("x-space-secret"))
    return JSONResponse(
        {
            "online": True,
            "model": MODEL_ID,
            "prompt": PROMPT,
            "input_resolution": INPUT_RESOLUTION,
            "context_limit": CONTEXT_LIMIT,
            "default_max_new_tokens": DEFAULT_MAX_NEW_TOKENS,
            "max_new_tokens": MAX_NEW_TOKENS,
            "gpu_window_seconds": GPU_WINDOW_SECONDS,
            "transformers_version": transformers.__version__,
        }
    )


@app.get("/", response_class=HTMLResponse)
async def root():
    return HTMLResponse(
        """<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Unlimited SVG Private Inference</title></head>
<body style="background:#09090b;color:#e4e4e7;font-family:ui-monospace,monospace;padding:32px">
  <h1 style="font-size:16px;margin:0 0 8px">Unlimited SVG Private ZeroGPU Inference Space</h1>
  <p style="color:#a1a1aa;font-size:13px;margin:0">
    Model: <code>baidu/Unlimited-SVG</code> · Backend-only API server.
    Use authenticated <code>POST /api/upload</code> and <code>POST /gradio_api/call/v2/generate</code>.
  </p>
</body>
</html>"""
    )


@spaces.GPU(size="xlarge", duration=60)
def _warmup_gpu() -> None:
    with tempfile.TemporaryDirectory() as directory:
        sample = Path(directory) / "warmup.png"
        Image.new("RGB", (256, 256), (127, 127, 127)).save(sample)
        input_ids, images_seq_mask, images_ori, images_spatial_crop, _ = build_inputs(str(sample))
        images_crop = torch.zeros((1, 3, INPUT_RESOLUTION, INPUT_RESOLUTION))
        if torch.cuda.is_available():
            model.cuda()
        with torch.autocast("cuda", dtype=torch.bfloat16), torch.no_grad():
            model.generate(
                input_ids=input_ids.unsqueeze(0).cuda(),
                images=[(images_crop.cuda(), images_ori.cuda())],
                images_seq_mask=images_seq_mask.unsqueeze(0).cuda(),
                images_spatial_crop=images_spatial_crop,
                eos_token_id=tokenizer.eos_token_id,
                max_new_tokens=8,
                do_sample=False,
                use_cache=True,
            )


def _warmup_background() -> None:
    for attempt in range(1, 4):
        try:
            _warmup_gpu()
            print(f"[startup] GPU warmup completed on attempt {attempt}", flush=True)
            return
        except Exception as exc:
            print(f"[startup] GPU warmup attempt {attempt} failed: {exc!r}", flush=True)
            time.sleep(8)
    print("[startup] GPU warmup skipped; first request will pay cold init", flush=True)


if os.environ.get("ENABLE_STARTUP_WARMUP", "true").lower() == "true":
    threading.Thread(target=_warmup_background, daemon=True).start()


if __name__ == "__main__":
    app.launch(show_error=False)
