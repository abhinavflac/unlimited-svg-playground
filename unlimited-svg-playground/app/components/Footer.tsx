import { ExternalLink } from "lucide-react";

const MODEL_URL = "https://huggingface.co/baidu/Unlimited-SVG";
const GITHUB_URL =
  process.env.NEXT_PUBLIC_GITHUB_URL || "https://github.com/abhinavflac/unlimited-svg-playground";

export function Footer() {
  return (
    <footer className="mt-16 border-t border-zinc-800/80 bg-zinc-950">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 text-xs text-zinc-500 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="font-medium text-zinc-300">Powered by Baidu Unlimited-SVG</span>
            <a
              href={MODEL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-zinc-400 transition-colors hover:text-zinc-200"
            >
              <span>Hugging Face Model</span>
              <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-zinc-400 transition-colors hover:text-zinc-200"
            >
              <span>GitHub Repository</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <span className="font-mono text-[11px] text-zinc-500">
            Model Attribution: Baidu ERNIE Multimodal Team · MIT License (2026)
          </span>
        </div>

        <p className="max-w-3xl leading-relaxed text-zinc-500">
          Experimental community research playground — not a commercial service. Uploaded images are
          validated server-side, processed ephemerally for SVG reconstruction, and purged
          automatically. Generated SVG markup is parsed and sanitized before display.
        </p>
      </div>
    </footer>
  );
}
