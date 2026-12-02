"use client";

import { useEffect, useState } from "react";
import { ExternalLink, Github } from "lucide-react";
import type { ExperimentStatusResponse } from "@/app/types/conversion";

const MODEL_URL = "https://huggingface.co/baidu/Unlimited-SVG";
const GITHUB_URL =
  process.env.NEXT_PUBLIC_GITHUB_URL || "https://github.com/abhinavflac/unlimited-svg-playground";

export function Navbar() {
  const [status, setStatus] = useState<ExperimentStatusResponse | null>(null);

  useEffect(() => {
    let active = true;

    async function fetchStatus() {
      try {
        const resp = await fetch("/api/status", { cache: "no-store" });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = (await resp.json()) as ExperimentStatusResponse;
        if (active) setStatus(data);
      } catch {
        if (active) {
          setStatus({
            status: "unreachable",
            inferenceReady: false,
            model: "baidu/Unlimited-SVG",
            message: "Status probe failed",
          });
        }
      }
    }

    void fetchStatus();
    const timer = setInterval(() => void fetchStatus(), 30_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const indicatorStyle = (() => {
    if (!status) {
      return { dot: "bg-zinc-500", text: "Checking inference" };
    }
    if (status.status === "operational" && status.inferenceReady) {
      return { dot: "bg-emerald-500", text: "Inference Ready" };
    }
    if (status.status === "unconfigured") {
      return { dot: "bg-amber-500", text: "Backend Unconfigured" };
    }
    if (status.status === "degraded") {
      return { dot: "bg-amber-500", text: "Worker Warming" };
    }
    return { dot: "bg-red-500", text: "Backend Offline" };
  })();

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-4">
          <a
            href="#"
            className="flex items-center gap-2.5 text-zinc-100 transition-colors hover:text-white"
          >
            <span
              aria-hidden="true"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 font-mono text-xs font-semibold text-blue-400"
            >
              {"<>"}
            </span>
            <span className="text-sm font-semibold tracking-tight">UnlimitedSVG</span>
          </a>

          <div
            title={status?.message ?? "Checking experiment inference status"}
            className="hidden items-center gap-2 rounded-md border border-zinc-800/90 bg-zinc-900/60 px-2.5 py-1 text-xs text-zinc-400 sm:flex"
          >
            <span className={`h-1.5 w-1.5 rounded-full ${indicatorStyle.dot}`} />
            <span className="font-mono text-[11px]">{indicatorStyle.text}</span>
          </div>
        </div>

        <nav className="flex items-center gap-2 sm:gap-4" aria-label="Primary navigation">
          <a
            href={MODEL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-zinc-100"
          >
            <span>Model Info</span>
            <ExternalLink className="h-3.5 w-3.5 text-zinc-500" />
          </a>

          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-zinc-900"
          >
            <Github className="h-3.5 w-3.5" />
            <span>GitHub</span>
          </a>
        </nav>
      </div>
    </header>
  );
}
