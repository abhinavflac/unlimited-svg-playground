# Unlimited SVG Serverless GPU + FastAPI Backend (Modal)

Zero-subscription deployment option using **Modal Starter ($0/month + $30/month free GPU credits)**.

## Architecture

- **CPU FastAPI ASGI Gateway (`fastapi_gateway`):** Handles authentication (`X-Backend-API-Key`), magic-byte image validation, EXIF stripping, and async job status polling.
- **Scale-to-Zero NVIDIA L4 (24 GB BF16) Worker (`SvgInferenceWorker`):** Loads [`baidu/Unlimited-SVG`](https://huggingface.co/baidu/Unlimited-SVG) from a persistent Modal Volume (`unlimited-svg-hf-cache`), runs BF16 eager attention inference, sanitizes SVG with `defusedxml`, and scales down to zero after 5 minutes of idle time.

## Live Drawing

The worker republishes the in-progress SVG to the job store every second while it decodes. `GET /api/v1/jobs/{job_id}?since=<chars>` returns only the new tail, so the browser can keep appending without re-downloading the whole document. The playground cuts the buffer at the last complete tag, auto-closes whatever is still open, and renders it as an isolated `<img>` — so paths appear on screen as the model emits them instead of after the job finishes.

## Timeouts
| Setting | Value | Why |
|---|---|---|
| `GPU_JOB_TIMEOUT_SECONDS` | 1800 (30 min) | A full 2048² SVG can emit 12k+ tokens; 6 min was cutting real jobs off mid-generation. |
| `GPU_SCALEDOWN_SECONDS` | 300 (5 min) | Keeps the L4 warm between repeated uploads instead of paying a ~34s cold start every time. Still scales to zero when idle. |
| `GENERATION_STALL_SECONDS` | 240 | If the worker stops pushing token progress for 4 min, the job is marked failed and the container is cancelled instead of hanging forever. |
| `QUEUE_TIMEOUT_SECONDS` | 600 | A job that never gets a GPU slot fails with a clear message rather than sitting in `queued`. |

If jobs still run long, lower `max_tokens` (the playground accepts `max_tokens` on `POST /api/v1/jobs`) or move to an `A10G`/`A100` GPU in `modal_app.py`.

## Deploy Commands

1. Authenticate Modal CLI (opens browser once):

```powershell
modal token new
```

2. Create the shared backend API key secret in Modal:

```powershell
$key = python -c "import secrets; print(secrets.token_hex(32))"
Write-Host "Save this BACKEND_API_KEY for Next.js / Vercel:" $key
modal secret create unlimited-svg-secrets BACKEND_API_KEY=$key
```

3. Deploy the app:

```powershell
cd unlimited-svg-modal
modal deploy modal_app.py
```

Copy the deployed endpoint URL printed by Modal (`https://<workspace>--unlimited-svg-api.modal.run`) and set `FASTAPI_BACKEND_URL` and `BACKEND_API_KEY` in `unlimited-svg-playground/.env.local` (or Vercel Environment Variables).

## Real GPU Benchmark

```powershell
modal run modal_app.py --image-path path/to/test.png --out-path output.svg
```
