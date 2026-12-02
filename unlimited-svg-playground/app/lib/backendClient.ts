import { getServerConfig } from "@/app/lib/env";

export class BackendRequestError extends Error {
  readonly statusCode: number;
  readonly publicMessage: string;

  constructor(publicMessage: string, statusCode: number, internalDetail?: string) {
    super(internalDetail ?? publicMessage);
    this.name = "BackendRequestError";
    this.statusCode = statusCode;
    this.publicMessage = publicMessage;
  }
}

export function isBackendConfigured(): boolean {
  const cfg = getServerConfig();
  return Boolean(cfg.fastapiBackendUrl && cfg.backendApiKey);
}

export async function callBackend(
  path: string,
  init: Omit<RequestInit, "headers"> & { headers?: Record<string, string> } = {}
): Promise<Response> {
  const cfg = getServerConfig();
  if (!cfg.fastapiBackendUrl || !cfg.backendApiKey) {
    throw new BackendRequestError(
      "The SVG conversion service is not configured on this server.",
      503,
      "Missing FASTAPI_BACKEND_URL or BACKEND_API_KEY"
    );
  }

  const url = `${cfg.fastapiBackendUrl}${path}`;
  try {
    return await fetch(url, {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        "X-Backend-API-Key": cfg.backendApiKey,
      },
      signal: AbortSignal.timeout(cfg.backendRequestTimeoutMs),
      cache: "no-store",
    });
  } catch (err) {
    if (err instanceof Error && err.name === "TimeoutError") {
      throw new BackendRequestError(
        "The backend service took too long to respond. Please retry.",
        504,
        err.message
      );
    }
    throw new BackendRequestError(
      "The conversion backend is temporarily unreachable.",
      502,
      err instanceof Error ? err.message : String(err)
    );
  }
}
