# Unlimited SVG Backend (FastAPI)

Production FastAPI orchestration service sitting between the Next.js server API and the Private Hugging Face ZeroGPU Space:

```
Next.js Server API (Vercel) -> FastAPI Backend -> Private HF ZeroGPU Space (baidu/Unlimited-SVG)
```

## Responsibilities

- Authenticates callers using constant-time `X-Backend-API-Key` validation.
- Verifies uploaded images strictly from file magic bytes (PNG/JPEG/WebP), enforces the 10 MB size cap, rejects dimension/decompression bombs, and strips EXIF/metadata via clean re-encoding.
- Runs asynchronous background jobs (`POST /api/v1/jobs` -> `202 Accepted` -> `GET /api/v1/jobs/{job_id}`) so long-running SVG reconstructions (tens of seconds to minutes) never hit serverless HTTP request timeouts.
- Authenticates with the Private HF Space via `Authorization: Bearer <HF_TOKEN>` (+ optional `X-Space-Secret`), automatically chains ZeroGPU continuation takes when an SVG exceeds one GPU window, and deletes temporary uploads immediately after completion.
- Parses and sanitizes every generated SVG with `defusedxml` and a strict element/attribute/URI allowlist.

## Local Development

```bash
cd unlimited-svg-backend
python -m pip install -r requirements.txt
cp .env.example .env
# Populate HF_SPACE_URL, HF_TOKEN, BACKEND_API_KEY
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

## Running Tests

```bash
pytest -v tests/
```

## Deployment (Render / Railway / Fly.io / Docker)

Build and run the container with your production secrets injected as environment variables:

```bash
docker build -t unlimited-svg-backend .
docker run -p 8000:8000 --env-file .env unlimited-svg-backend
```
