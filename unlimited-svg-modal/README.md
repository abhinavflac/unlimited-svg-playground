# Unlimited SVG Serverless GPU + FastAPI Backend (Modal)

Zero-subscription deployment option using **Modal Starter ($0/month + $30/month free GPU credits)**.

## Architecture

- **CPU FastAPI ASGI Gateway (`fastapi_gateway`):** Handles authentication (`X-Backend-API-Key`), magic-byte image validation, EXIF stripping, and async job status polling.
- **Scale-to-Zero NVIDIA L4 (24 GB BF16) Worker (`SvgInferenceWorker`):** Loads [`baidu/Unlimited-SVG`](https://huggingface.co/baidu/Unlimited-SVG) from a persistent Modal Volume (`unlimited-svg-hf-cache`), runs BF16 eager attention inference, sanitizes SVG with `defusedxml`, and scales down to zero after 60s of idle time.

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
