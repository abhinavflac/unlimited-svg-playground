# Unlimited SVG Playground (Next.js Frontend & Server API)

Public web application for **Unlimited SVG Playground**, converting raster images (PNG, JPEG, WebP) into structured, editable SVG powered by [`baidu/Unlimited-SVG`](https://huggingface.co/baidu/Unlimited-SVG).

## Architecture

```
Browser -> Next.js Frontend -> Next.js Server API (/api/*) -> FastAPI Backend -> Private HF ZeroGPU Space
```

- The browser never talks directly to the private Hugging Face Space.
- All credentials (`FASTAPI_BACKEND_URL`, `BACKEND_API_KEY`, `UPSTASH_REDIS_REST_TOKEN`, `RATE_LIMIT_SALT`) stay exclusively in server-only environment variables.
- Generated SVG markup is parsed and allowlist-sanitized on both the FastAPI backend and the Next.js server boundary, and rendered in the browser exclusively inside an isolated `<img src="blob:...">` context (never `dangerouslySetInnerHTML`).

## Project Structure

```
app/
  api/
    status/route.ts         # Experiment readiness check via FastAPI backend
    convert/route.ts        # Rate-limited, magic-byte validated job creation
    jobs/[jobId]/route.ts   # Async job polling (with defense-in-depth SVG sanitization) & cancel
  components/
    Navbar.tsx
    Hero.tsx
    UploadZone.tsx
    ImagePreview.tsx
    GenerationButton.tsx
    SVGPreview.tsx
    ComparisonViewer.tsx
    SVGCodeViewer.tsx
    DownloadButton.tsx
    Footer.tsx
  hooks/
    useSvgConversion.ts
  lib/
    env.ts
    imageValidation.ts
    svgSanitizer.ts
    rateLimit.ts
    backendClient.ts
    format.ts
  types/
    conversion.ts
  globals.css
  layout.tsx
  page.tsx
```

## Environment Variables

Copy `.env.example` to `.env.local` for local development, or configure these in Vercel Project Settings:

| Variable | Scope | Description |
|---|---|---|
| `FASTAPI_BACKEND_URL` | Server | Base URL of your deployed `unlimited-svg-backend` service |
| `BACKEND_API_KEY` | Server | Shared secret sent in `X-Backend-API-Key` header |
| `UPSTASH_REDIS_REST_URL` | Server | Upstash Redis REST URL for distributed rate limiting & global quotas |
| `UPSTASH_REDIS_REST_TOKEN` | Server | Upstash Redis REST bearer token |
| `RATE_LIMIT_SALT` | Server | Random secret salt used to SHA-256 hash client IPs before storage |
| `TRUSTED_PROXY_PLATFORM` | Server | `vercel`, `cloudflare`, `custom`, or `none` (controls trusted IP extraction) |
| `RATE_LIMIT_IP_WINDOW_SECONDS` | Server | Sliding/burst window duration in seconds (default `600`) |
| `RATE_LIMIT_IP_MAX_REQUESTS` | Server | Max conversions per IP per window (default `5`) |
| `RATE_LIMIT_IP_DAILY_MAX` | Server | Max conversions per IP per UTC day (default `25`) |
| `GLOBAL_DAILY_QUOTA` | Server | Hard global conversions cap per UTC day (default `500`) |
| `BACKEND_REQUEST_TIMEOUT_MS` | Server | Per-request timeout to FastAPI backend in ms (default `25000`) |
| `NEXT_PUBLIC_GITHUB_URL` | Public | Repository link shown in Navbar and Footer |

## Local Development

```bash
cd unlimited-svg-playground
npm install
cp .env.example .env.local
npm run dev
```

## Testing & Verification

```bash
npm run test       # Vitest suites for image validation, SVG sanitization, and API routes
npm run typecheck  # Strict TypeScript check
npm run build      # Production Next.js build
```

## Deploying to Vercel

1. Push `unlimited-svg-playground/` to a Git repository (or run `npx vercel` from inside `unlimited-svg-playground/`).
2. Add all server-only environment variables listed above in **Vercel -> Project Settings -> Environment Variables**.
3. Set `TRUSTED_PROXY_PLATFORM=vercel` so rate limiting extracts visitor IPs from `x-vercel-forwarded-for`.
4. Deploy and verify `GET /api/status` returns `status: "operational"` once `unlimited-svg-backend` and `unlimited-svg-inference` are live.
