import { LogoMark, PixelArrow } from "@/app/components/BrandIcons";

const HOME_URL = "https://abhinavflac.dev";
const MODEL_URL = "https://huggingface.co/baidu/Unlimited-SVG";
const GITHUB_URL =
  process.env.NEXT_PUBLIC_GITHUB_URL || "https://github.com/abhinavflac/unlimited-svg-playground";

export function Footer() {
  return (
    <footer
      className="mt-20 border-t"
      style={{ borderColor: "var(--pk-line)", backgroundColor: "var(--pk-card)" }}
    >
      <div
        className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 py-8"
        style={{ paddingInline: "var(--page-x)" }}
      >
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <a
              href={HOME_URL}
              className="inline-flex items-center gap-2 text-xs transition-opacity hover:opacity-80"
              style={{ color: "var(--pk-text)" }}
            >
              <LogoMark className="h-4 w-4" />
              <span className="folio-mono uppercase tracking-[0.06em]">abhinavflac.dev</span>
            </a>

            <span className="folio-mono text-[11px]" style={{ color: "var(--pk-muted)" }}>
              /
            </span>

            <span className="folio-mono text-[11px] uppercase tracking-[0.06em]" style={{ color: "var(--pk-soft)" }}>
              Powered by Baidu Unlimited-SVG
            </span>

            <a
              href={MODEL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="folio-mono inline-flex items-center gap-1 text-[11px] uppercase tracking-[0.06em] underline-offset-4 hover:underline"
              style={{ color: "var(--pk-text)" }}
            >
              <span>Hugging Face Model</span>
              <PixelArrow size={12} />
            </a>

            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="folio-mono inline-flex items-center gap-1 text-[11px] uppercase tracking-[0.06em] underline-offset-4 hover:underline"
              style={{ color: "var(--pk-text)" }}
            >
              <span>GitHub</span>
              <PixelArrow size={12} />
            </a>
          </div>

          <span
            className="folio-mono text-[11px] uppercase tracking-[0.06em]"
            style={{ color: "var(--pk-muted)" }}
          >
            Baidu ERNIE Multimodal Team · MIT License (2026)
          </span>
        </div>

        <p
          className="folio-mono max-w-3xl text-[11px] leading-relaxed"
          style={{ color: "var(--pk-muted)" }}
        >
          Experimental community lab at unlimited-svg-playground.abhinavflac.dev — not a commercial
          service. Uploaded images are validated server-side, processed ephemerally for SVG
          reconstruction, and deleted automatically. Generated SVG markup is parsed and sanitized
          before display in an isolated image context.
        </p>
      </div>
    </footer>
  );
}
