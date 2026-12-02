"use client";

import { useEffect, useState } from "react";
import { LogoMark, PixelArrow } from "@/app/components/BrandIcons";
import { ThemeToggle } from "@/app/components/ThemeToggle";
import { withBasePath } from "@/app/lib/basePath";
import type { ExperimentStatusResponse } from "@/app/types/conversion";

const HOME_URL = "https://abhinavflac.dev";
const MODEL_URL = "https://huggingface.co/baidu/Unlimited-SVG";
const GITHUB_URL =
  process.env.NEXT_PUBLIC_GITHUB_URL || "https://github.com/abhinavflac/unlimited-svg-playground";

export function Navbar() {
  const [status, setStatus] = useState<ExperimentStatusResponse | null>(null);

  useEffect(() => {
    let active = true;

    async function fetchStatus() {
      try {
        const resp = await fetch(withBasePath("/api/status"), { cache: "no-store" });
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

  const indicator = (() => {
    if (!status) return { color: "var(--pk-soft)", text: "Checking" };
    if (status.status === "operational" && status.inferenceReady) {
      return { color: "var(--pk-accent)", text: "GPU Ready" };
    }
    if (status.status === "unconfigured") return { color: "#f59e0b", text: "Unconfigured" };
    if (status.status === "degraded") return { color: "#f59e0b", text: "Warming" };
    return { color: "#ef4444", text: "Offline" };
  })();

  return (
    <header className="mn-header">
      <div className="mn-header__inner">
        <div className="flex min-w-0 items-stretch">
          <a
            href={HOME_URL}
            className="mn-logo-cell"
            aria-label="Back to abhinavflac.dev"
            title="abhinavflac.dev"
          >
            <LogoMark className="h-5 w-5" />
          </a>

          <a
            href="#"
            className="flex items-center px-4 text-[15px]"
            style={{ color: "var(--mn-text)", fontFamily: "var(--font-ui)" }}
          >
            UnlimitedSVG
          </a>

          <div
            title={status?.message ?? "Checking inference status"}
            className="hidden items-center gap-2 border-l px-4 md:flex"
            style={{ borderColor: "var(--mn-border)" }}
          >
            <span
              className="inline-block h-1.5 w-1.5 flex-none"
              style={{ backgroundColor: indicator.color }}
            />
            <span
              className="folio-mono text-[11px] uppercase tracking-[0.06em]"
              style={{ color: "var(--mn-muted)" }}
            >
              {indicator.text}
            </span>
          </div>
        </div>

        <div className="flex items-stretch">
          <nav className="flex items-stretch" aria-label="Primary navigation">
            <a href={HOME_URL} className="mn-item hidden sm:inline-flex">
              <span className="mn-item__fill" aria-hidden="true" />
              <span className="mn-item__label">abhinavflac.dev</span>
            </a>

            <a href={MODEL_URL} target="_blank" rel="noopener noreferrer" className="mn-item">
              <span className="mn-item__fill" aria-hidden="true" />
              <span className="mn-item__label">
                <span>Model</span>
                <PixelArrow size={13} />
              </span>
            </a>

            <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="mn-item">
              <span className="mn-item__fill" aria-hidden="true" />
              <span className="mn-item__label">
                <span>GitHub</span>
                <PixelArrow size={13} />
              </span>
            </a>
          </nav>

          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
