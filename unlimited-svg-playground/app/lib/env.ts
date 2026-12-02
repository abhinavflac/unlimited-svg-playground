export type TrustedProxyPlatform = "vercel" | "cloudflare" | "custom" | "none";

export interface ServerConfig {
  fastapiBackendUrl: string;
  backendApiKey: string;
  upstashRedisRestUrl: string;
  upstashRedisRestToken: string;
  rateLimitSalt: string;
  trustedProxyPlatform: TrustedProxyPlatform;
  rateLimitIpWindowSeconds: number;
  rateLimitIpMaxRequests: number;
  rateLimitIpDailyMax: number;
  globalDailyQuota: number;
  backendRequestTimeoutMs: number;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseProxyPlatform(raw: string | undefined): TrustedProxyPlatform {
  const normalized = (raw ?? "none").trim().toLowerCase();
  if (normalized === "vercel" || normalized === "cloudflare" || normalized === "custom") {
    return normalized;
  }
  return "none";
}

export function getServerConfig(): ServerConfig {
  return {
    fastapiBackendUrl: (process.env.FASTAPI_BACKEND_URL ?? "").trim().replace(/\/+$/, ""),
    backendApiKey: (process.env.BACKEND_API_KEY ?? "").trim(),
    upstashRedisRestUrl: (process.env.UPSTASH_REDIS_REST_URL ?? "").trim().replace(/\/+$/, ""),
    upstashRedisRestToken: (process.env.UPSTASH_REDIS_REST_TOKEN ?? "").trim(),
    rateLimitSalt: (process.env.RATE_LIMIT_SALT ?? "unlimited-svg-local-dev-salt").trim(),
    trustedProxyPlatform: parseProxyPlatform(process.env.TRUSTED_PROXY_PLATFORM),
    rateLimitIpWindowSeconds: parsePositiveInt(process.env.RATE_LIMIT_IP_WINDOW_SECONDS, 600),
    rateLimitIpMaxRequests: parsePositiveInt(process.env.RATE_LIMIT_IP_MAX_REQUESTS, 5),
    rateLimitIpDailyMax: parsePositiveInt(process.env.RATE_LIMIT_IP_DAILY_MAX, 25),
    globalDailyQuota: parsePositiveInt(process.env.GLOBAL_DAILY_QUOTA, 500),
    backendRequestTimeoutMs: parsePositiveInt(process.env.BACKEND_REQUEST_TIMEOUT_MS, 25_000),
  };
}
