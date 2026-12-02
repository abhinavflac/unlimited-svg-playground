import { LogoMark, PixelArrow } from "@/app/components/BrandIcons";

const HOME_URL = "https://abhinavflac.dev";
const MODEL_URL = "https://huggingface.co/baidu/Unlimited-SVG";
const GITHUB_URL =
  process.env.NEXT_PUBLIC_GITHUB_URL || "https://github.com/abhinavflac/unlimited-svg-playground";

export function Footer() {
  return (
    <footer className="mt-24 pb-12 pt-10">
      <div
        className="mx-auto flex w-full max-w-[1440px] flex-col gap-5"
        style={{ paddingInline: "var(--page-x)" }}
      >
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <a
              href={HOME_URL}
              className="inline-flex items-center gap-2 transition-opacity hover:opacity-75"
              style={{ color: "var(--pk-text)" }}
            >
              <LogoMark className="h-4 w-4" />
              <span className="folio-mono text-xs uppercase tracking-[0.06em]">
                abhinavflac.dev
              </span>
            </a>

            <a
              href={MODEL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="folio-mono inline-flex items-center gap-1 text-[11px] uppercase tracking-[0.06em] underline-offset-4 hover:underline"
              style={{ color: "var(--pk-soft)" }}
            >
              <span>Baidu Unlimited-SVG</span>
              <PixelArrow size={12} />
            </a>

            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="folio-mono inline-flex items-center gap-1 text-[11px] uppercase tracking-[0.06em] underline-offset-4 hover:underline"
              style={{ color: "var(--pk-soft)" }}
            >
              <span>GitHub</span>
              <PixelArrow size={12} />
            </a>
          </div>

          <span
            className="folio-mono text-[11px] uppercase tracking-[0.05em]"
            style={{ color: "var(--pk-muted)" }}
          >
            Powered by Baidu Unlimited-SVG · MIT License (2026)
          </span>
        </div>

        <p
          className="folio-mono max-w-2xl text-[11px] leading-relaxed"
          style={{ color: "var(--pk-muted)" }}
        >
          Experimental community project on playground.abhinavflac.dev/unlimited-svg-playground. Uploaded
          images are validated server-side, processed ephemerally, and automatically purged; output
          SVGs are parsed and sanitized before isolated rendering.
        </p>
      </div>
    </footer>
  );
}
