---
title: Unlimited SVG Inference
emoji: 📐
colorFrom: gray
colorTo: blue
sdk: gradio
sdk_version: 6.13.0
python_version: "3.12"
app_file: app.py
startup_duration_timeout: 1h
preload_from_hub:
  - baidu/Unlimited-SVG
license: mit
models:
  - baidu/Unlimited-SVG
short_description: Private ZeroGPU inference server for baidu/Unlimited-SVG
---

# Unlimited SVG Inference (Private ZeroGPU Space)

Private Hugging Face ZeroGPU inference repository powering **Unlimited SVG Playground**, running [`baidu/Unlimited-SVG`](https://huggingface.co/baidu/Unlimited-SVG) locally with `transformers` in BF16.

> **Visibility requirement:** Keep this Space **Private** in Hugging Face Space Settings. Never make this Space public merely to simplify authentication. Public users must only reach it through `Next.js server API -> FastAPI backend -> Private HF Space`.

## Model & Hardware Reality

- **Model:** [`baidu/Unlimited-SVG`](https://huggingface.co/baidu/Unlimited-SVG) (`UnlimitedSVGForCausalLM` / DeepSeek-V2 MoE + DeepEncoder SAM ViT-B + CLIP-L).
- **Parameters & VRAM:** Although only ~0.5B parameters are activated per decoded token (6 of 64 routed experts + 2 shared experts), the full checkpoint is **~3B total parameters** (`model-00001-of-000001.safetensors` is **6.67 GB** in BF16). Including 2048x2048 vision encoder activations and KV cache up to 32,768 tokens, inference requires **~10–16 GB BF16 VRAM** and a BF16-capable NVIDIA GPU (Hugging Face ZeroGPU H200 / A100).
- **Input contract:** Images are EXIF-transposed, alpha-composited onto pure white `(255, 255, 255)`, and aspect-ratio padded onto a **2048 x 2048** gray `(127, 127, 127)` canvas (`ImageOps.pad`, BICUBIC) with global view (`crop_mode=False`), producing 1,057 vision tokens for prompt `<image> SVG:`.
- **Verified ZeroGPU dependency pin:** `transformers==4.46.3` + `huggingface-hub==0.36.0` + `sdk_version: 6.13.0`. Gradio `6.17+` requires `huggingface-hub>=1.2`, which conflicts with `transformers==4.46.3` validated by Baidu's vendored remote code (`modeling_unlimitedsvg.py` / `modeling_deepseekv2.py`). Defensive `hasattr`-guarded 5.x compatibility shims are also included in `app.py`.

## Deployment to Hugging Face Spaces (Private + ZeroGPU)

1. Authenticate with Hugging Face CLI using a token with `write` scope (a Hugging Face PRO account is strongly recommended for ZeroGPU quota):

```bash
hf auth login
```

2. Create a **private** Gradio Space:

```bash
hf repo create unlimited-svg-inference --repo-type space --space-sdk gradio --private
```

3. Push this directory to the Space:

```bash
cd unlimited-svg-inference
git init
git remote add origin https://huggingface.co/spaces/<YOUR_HF_USERNAME>/unlimited-svg-inference
git add .
git commit -m "Initial private ZeroGPU inference Space for baidu/Unlimited-SVG"
git push -u origin main
```

4. In the Hugging Face Space **Settings**:
   - **Visibility:** Confirm it is set to **Private**.
   - **Hardware:** Select **ZeroGPU (Nvidia H200 / dynamic)**. (Frontmatter does not select hardware automatically.)
   - **Repository secrets (optional defense-in-depth):** Set `SPACE_SHARED_SECRET` to a random 32+ byte secret and set the same value in the FastAPI backend (`HF_SPACE_SHARED_SECRET`).

## How the Backend Authenticates with This Private Space

Public browsers **never** talk to this Space. Authentication uses two layers:

1. **Private Space Bearer Token (required):** Every server-to-Space HTTP call sends:
   ```http
   Authorization: Bearer <HF_TOKEN>
   ```
   where `HF_TOKEN` is a fine-grained Hugging Face token with Read access to `<YOUR_HF_USERNAME>/unlimited-svg-inference` stored exclusively on the FastAPI backend server. Hugging Face's edge proxy verifies Space read permissions and attributes ZeroGPU usage to that account.
2. **Optional Shared Secret Header (recommended):** If `SPACE_SHARED_SECRET` is configured in Space Secrets, every request to `/api/upload` and `/gradio_api/call/v2/generate` must also include:
   ```http
   X-Space-Secret: <SPACE_SHARED_SECRET>
   ```

## API Endpoints

- `GET /api/status` — Container status, loaded model ID, input resolution, context limit, and GPU take window.
- `POST /api/upload` — Accepts validated raw image bytes (`<= 10 MB`, PNG/JPEG/WebP verified by magic bytes and Pillow), normalizes to the 2048x2048 gray canvas, and returns an opaque temporary `upload_id`. Files are automatically deleted after inference and swept by a background TTL cleaner.
- `POST /gradio_api/call/v2/generate` — Gradio Server API endpoint backed by `@spaces.GPU(size="xlarge", duration=gpu_duration)`. Accepts `upload_id`, `temperature` (`0.0–0.8`), `max_tokens` (`<= 30000`), and optional `partial_svg` for multi-take continuation. Returns `{"event_id": "..."}`.
- `GET /gradio_api/call/v2/generate/{event_id}` — SSE stream emitting JSON chunks (`{"add": ..., "tokens": ...}`), heartbeats, final `{"done": true, "tokens": ..., "duration_s": ..., "peak_vram_mb": ..., "complete_svg": bool}`, or `{"error": ...}`.

## Verification & Benchmarking

Run local preprocessing and contract unit tests (no GPU required):

```bash
pytest tests/
```

Run a real end-to-end conversion and GPU memory/latency benchmark against your deployed Private Space:

```bash
HF_SPACE_URL="https://<owner>-unlimited-svg-inference.hf.space" \
HF_TOKEN="hf_..." \
python test_inference.py --image path/to/test.png --out output.svg
```

## License & Attribution

- Model: [`baidu/Unlimited-SVG`](https://huggingface.co/baidu/Unlimited-SVG) — MIT License, Copyright (c) 2026 Baidu.
- Code in this Space: MIT License.
