import crypto from "crypto";
import type { NextRequest } from "next/server";
import { getServerConfig, type ServerConfig } from "@/app/lib/env";

export interface RateLimitResult {
  allowed: boolean;
  reason?: "ip_burst_limit" | "ip_daily_limit" | "global_daily_quota";
  retryAfterSeconds?: number;
  remainingIpWindow?: number;
}

interface CounterRecord {
  count: number;
  expiresAtMs: number;
}

const memoryCounters = new Map<string, CounterRecord>();

function hashIdentifier(value: string, salt: string): string {
  return crypto.createHash("sha256").update(`${salt}:${value}`).digest("hex").slice(0, 32);
}

function isValidIpLiteral(candidate: string): boolean {
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.length > 64) return false;
  // IPv4 or IPv6 hex/colon/dot characters only
  return /^[0-9a-fA-F:.]+$/.test(trimmed);
}

/**
 * Extract client IP only from headers guaranteed by the configured trusted proxy.
 * Never blindly trust raw X-Forwarded-For without explicit proxy configuration.
 */
export function extractClientIp(request: NextRequest, config: ServerConfig): string {
  const headers = request.headers;

  if (config.trustedProxyPlatform === "vercel") {
    const vercelForwarded = headers.get("x-vercel-forwarded-for");
    if (vercelForwarded) {
      const ip = vercelForwarded.split(",")[0]?.trim() ?? "";
      if (isValidIpLiteral(ip)) return ip;
    }
    const realIp = headers.get("x-real-ip")?.trim() ?? "";
    if (isValidIpLiteral(realIp)) return realIp;
  } else if (config.trustedProxyPlatform === "cloudflare") {
    const cfIp = headers.get("cf-connecting-ip")?.trim() ?? "";
    if (isValidIpLiteral(cfIp)) return cfIp;
  } else if (config.trustedProxyPlatform === "custom") {
    const forwarded = headers.get("x-forwarded-for");
    if (forwarded) {
      // Take the rightmost entry added by the trusted reverse proxy hop
      const parts = forwarded.split(",").map((p) => p.trim()).filter(Boolean);
      const last = parts[parts.length - 1] ?? "";
      if (isValidIpLiteral(last)) return last;
    }
  }

  return "local-unproxied";
}

function incrementMemoryCounter(key: string, ttlSeconds: number): { count: number; ttlSeconds: number } {
  const now = Date.now();
  const existing = memoryCounters.get(key);
  if (!existing || existing.expiresAtMs <= now) {
    const expiresAtMs = now + ttlSeconds * 1000;
    memoryCounters.set(key, { count: 1, expiresAtMs });
    return { count: 1, ttlSeconds };
  }
  existing.count += 1;
  return {
    count: existing.count,
    ttlSeconds: Math.max(1, Math.ceil((existing.expiresAtMs - now) / 1000)),
  };
}

async function incrementUpstashCounter(
  key: string,
  ttlSeconds: number,
  config: ServerConfig
): Promise<{ count: number; ttlSeconds: number }> {
  const ttlMs = ttlSeconds * 1000;
  const response = await fetch(`${config.upstashRedisRestUrl}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.upstashRedisRestToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([
      ["INCR", key],
      ["PEXPIRE", key, String(ttlMs), "NX"],
      ["PTTL", key],
    ]),
    signal: AbortSignal.timeout(4000),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Upstash Redis pipeline failed with HTTP ${response.status}`);
  }

  const results = (await response.json()) as Array<{ result?: number }>;
  const count = Number(results[0]?.result ?? 1);
  const pttlMs = Number(results[2]?.result ?? ttlMs);

  return {
    count,
    ttlSeconds: pttlMs > 0 ? Math.max(1, Math.ceil(pttlMs / 1000)) : ttlSeconds,
  };
}

async function incrementCounter(
  key: string,
  ttlSeconds: number,
  config: ServerConfig
): Promise<{ count: number; ttlSeconds: number }> {
  if (config.upstashRedisRestUrl && config.upstashRedisRestToken) {
    try {
      return await incrementUpstashCounter(key, ttlSeconds, config);
    } catch (err) {
      console.error("[rateLimit] Upstash Redis error; falling back to local counter:", err);
    }
  }
  return incrementMemoryCounter(key, ttlSeconds);
}

function utcDayStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function enforceGenerationRateLimits(
  request: NextRequest,
  overrideConfig?: ServerConfig
): Promise<RateLimitResult> {
  const config = overrideConfig ?? getServerConfig();
  const rawIp = extractClientIp(request, config);
  const ipHash = hashIdentifier(rawIp, config.rateLimitSalt);
  const day = utcDayStamp();

  // 1. Per-IP burst window
  const burstKey = `usvg:rl:burst:${ipHash}`;
  const burst = await incrementCounter(burstKey, config.rateLimitIpWindowSeconds, config);
  if (burst.count > config.rateLimitIpMaxRequests) {
    return {
      allowed: false,
      reason: "ip_burst_limit",
      retryAfterSeconds: burst.ttlSeconds,
      remainingIpWindow: 0,
    };
  }

  // 2. Per-IP daily cap
  const ipDailyKey = `usvg:rl:day:${day}:${ipHash}`;
  const ipDaily = await incrementCounter(ipDailyKey, 86_400, config);
  if (ipDaily.count > config.rateLimitIpDailyMax) {
    return {
      allowed: false,
      reason: "ip_daily_limit",
      retryAfterSeconds: ipDaily.ttlSeconds,
      remainingIpWindow: 0,
    };
  }

  // 3. Global daily generation quota across all public users
  const globalKey = `usvg:rl:global:${day}`;
  const globalDaily = await incrementCounter(globalKey, 86_400, config);
  if (globalDaily.count > config.globalDailyQuota) {
    return {
      allowed: false,
      reason: "global_daily_quota",
      retryAfterSeconds: globalDaily.ttlSeconds,
      remainingIpWindow: 0,
    };
  }

  return {
    allowed: true,
    remainingIpWindow: Math.max(0, config.rateLimitIpMaxRequests - burst.count),
  };
}

export function resetMemoryRateLimitsForTesting(): void {
  memoryCounters.clear();
}
