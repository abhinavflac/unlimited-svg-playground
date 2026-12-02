# Unlimited SVG Playground

Public AI experiment converting raster images (PNG, JPEG, WebP) into structured, editable SVG using [`baidu/Unlimited-SVG`](https://huggingface.co/baidu/Unlimited-SVG).

## Architecture

```
Public Users
   |
   v
Next.js Frontend + Server API (unlimited-svg-playground/ on Vercel)
   |  • Upstash Redis per-IP rate limiting & global daily quota
   |  • Magic-byte MIME + binary header dimension validation (<= 10 MB)
   |  • Defense-in-depth SVG XML sanitization
   |  • X-Backend-API-Key authentication (server-only)
   v
FastAPI Async Backend (unlimited-svg-backend/ on Render / Railway / Fly.io)
   |  • Pillow verification, decompression bomb guard, EXIF stripping
   |  • Async job queue (202 Accepted + polling) for multi-minute SVGs
   |  • Automatic temp file purge & Upstash Redis job persistence
   |  • defusedxml SVG parsing + strict allowlist sanitization
   |  • Authorization: Bearer <HF_TOKEN> + optional X-Space-Secret
   v
Private Hugging Face ZeroGPU Space (unlimited-svg-inference/)
   |  • Gradio 6.13.0 gr.Server + @spaces.GPU(size="xlarge")
   |  • baidu/Unlimited-SVG (BF16, eager attention, 2048x2048 global view)
   |  • Multi-take continuation streaming until </svg>
   v
Sanitized SVG -> Isolated <img src="blob:..."> preview, comparison & source viewer
```

## Repositories in This Workspace

1. **`unlimited-svg-inference/`** — Separate Private Hugging Face ZeroGPU Space repository (`app.py`, `preprocessing.py`, `requirements.txt`, `README.md`, `test_inference.py`, `tests/`).
2. **`unlimited-svg-backend/`** — Dedicated FastAPI async job orchestration and security backend (`app/`, `Dockerfile`, `requirements.txt`, `tests/`).
3. **`unlimited-svg-modal/`** — Zero-subscription **Modal** serverless NVIDIA L4 (24 GB BF16) + FastAPI gateway (`modal_app.py`), running on Modal's $0/mo Starter plan ($30/mo free compute credits) with the exact same Next.js API contract.
4. **`unlimited-svg-playground/`** — Separate Next.js App Router frontend & server API repository (`app/`, `tests/`, `next.config.ts`).

## Model Integration Findings (Phase 1 Verification)

Verified directly against [`baidu/Unlimited-SVG`](https://huggingface.co/baidu/Unlimited-SVG) (`README.md`, `config.json`, `modeling_unlimitedsvg.py`) and Hugging Face's official ZeroGPU Space (`akhaliq/Unlimited-SVG-ZeroGPU` / `baidu/Unlimited-SVG`):

- **Memory footprint vs active parameters:** Only ~0.5B parameters activate per decoded token (DeepSeek-V2 MoE: 6 of 64 routed experts + 2 shared experts), **not** total weight memory. The checkpoint is **~3B total parameters** (`model-00001-of-000001.safetensors` is **6.67 GB** in BF16). Together with DeepEncoder (SAM ViT-B + CLIP-L at 2048x2048) and KV cache up to 32,768 tokens, BF16 inference requires **~10–16 GB VRAM** (cannot fit on a 4 GB consumer GPU; requires ZeroGPU H200/A100 or >= 16–24 GB BF16 GPU).
- **Exact preprocessing contract:** `ImageOps.exif_transpose` -> composite alpha onto white `(255, 255, 255)` -> `ImageOps.pad` onto **2048 x 2048** gray `(127, 127, 127)` using BICUBIC resampling -> global view (`crop_mode=False`, 1,057 vision tokens) with prompt `<image> SVG:`.
- **Single-shard safetensors workaround:** If the single `.safetensors` shard has `metadata() is None`, pass `low_cpu_mem_usage=False, state_dict=load_file(...)` with fallback to `low_cpu_mem_usage=True`.
- **Transformers & Gradio ZeroGPU compatibility:** Baidu's vendored remote code targets `transformers==4.46.3` + `huggingface-hub==0.36.0`. Pinning `sdk_version: 6.13.0` in Space frontmatter keeps Gradio compatible with `huggingface-hub==0.36.0` (Gradio `6.17+` requires `huggingface-hub>=1.2`, conflicting with `transformers==4.46.3`). Defensive `hasattr`-guarded 5.x shims are included in `app.py`.
- **Long-horizon generation:** Complex SVGs frequently exceed 10,000 tokens and take 30–180+ seconds. The ZeroGPU Space streams tokens within a 120s `size="xlarge"` window and supports continuation takes (`partial_svg` appended to the open assistant turn), orchestrated asynchronously by the FastAPI backend so Vercel serverless functions never time out.

## End-to-End Deployment Sequence

### Step 1: Deploy Private Hugging Face ZeroGPU Space (`unlimited-svg-inference/`)

```bash
hf auth login
hf repo create unlimited-svg-inference --repo-type space --space-sdk gradio --private

cd unlimited-svg-inference
git init
git remote add origin https://huggingface.co/spaces/<YOUR_HF_USERNAME>/unlimited-svg-inference
git add .
git commit -m "Deploy private ZeroGPU Space for baidu/Unlimited-SVG"
git push -u origin main
```

In Hugging Face Space Settings:
1. Keep visibility **Private**.
2. Set Hardware to **ZeroGPU**.
3. Optionally add a `SPACE_SHARED_SECRET` repository secret.

Benchmark real inference, latency, and peak VRAM (Phase 3):

```bash
HF_SPACE_URL="https://<YOUR_HF_USERNAME>-unlimited-svg-inference.hf.space" \
HF_TOKEN="hf_..." \
python unlimited-svg-inference/test_inference.py --image sample.png --out output.svg
```

### Step 2: Deploy FastAPI Backend (`unlimited-svg-backend/`)

Deploy the Docker container to Render, Railway, or Fly.io with environment variables from `unlimited-svg-backend/.env.example`:
- `HF_SPACE_URL`
- `HF_TOKEN` (fine-grained Read token with access to the private Space)
- `HF_SPACE_SHARED_SECRET` (if set in Step 1)
- `BACKEND_API_KEY` (strong random secret shared only with Next.js server)
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (optional for multi-worker persistence)

### Step 3: Deploy Next.js Frontend (`unlimited-svg-playground/`) on Vercel

1. Create an Upstash Redis database for distributed rate limiting and daily global quotas.
2. Deploy `unlimited-svg-playground/` on Vercel (`npx vercel --prod` or Git import).
3. Configure server-only env vars from `unlimited-svg-playground/.env.example` (`FASTAPI_BACKEND_URL`, `BACKEND_API_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `RATE_LIMIT_SALT`, `TRUSTED_PROXY_PLATFORM=vercel`).

## Running All Automated Tests

```bash
# 1. Inference preprocessing & contract tests
cd unlimited-svg-inference && python -m pytest -v tests/

# 2. FastAPI image validation, SVG sanitization, and async job tests
cd ../unlimited-svg-backend && python -m pytest -v tests/

# 3. Next.js image validation, SVG sanitization, API routes, typecheck, and build
cd ../unlimited-svg-playground && npm test && npm run typecheck && npm run build
```

## Troubleshooting

- **`Backend Unconfigured` indicator in Navbar:** Set `FASTAPI_BACKEND_URL` and `BACKEND_API_KEY` on the Next.js server, and `HF_SPACE_URL` + `HF_TOKEN` on the FastAPI backend.
- **`ZeroGPUQuotaExceeded` errors:** Ensure `HF_TOKEN` belongs to an account with available ZeroGPU quota (Hugging Face PRO is recommended for public playgrounds) and tune `GLOBAL_DAILY_QUOTA` / `RATE_LIMIT_IP_MAX_REQUESTS`.
- **Cold-start timeouts on first request:** ZeroGPU Spaces load 6.67 GB of weights into a fresh worker on first invocation after sleep. Keep `startup_duration_timeout: 1h` and `preload_from_hub: [baidu/Unlimited-SVG]` in the Space `README.md`.
- **Incomplete SVG on very complex photos:** Try switching decoding temperature from `Accurate (0.0)` to `Natural (0.6)` per Baidu's model card, or crop the subject to reduce stroke complexity.

## Attribution & License

- Model: [`baidu/Unlimited-SVG`](https://huggingface.co/baidu/Unlimited-SVG) — Baidu ERNIE Multimodal Team, MIT License (2026).
- Application & Infrastructure Code: MIT License.
