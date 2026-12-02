export function Hero() {
  return (
    <section
      className="mx-auto w-full max-w-[1440px] pb-10 pt-24 sm:pb-12 sm:pt-28"
      style={{ paddingInline: "var(--page-x)" }}
    >
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-3xl">
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 border px-2.5 py-1 text-[11px] uppercase tracking-[0.08em] folio-mono" style={{ borderColor: "var(--pk-line)", backgroundColor: "var(--pk-card)", color: "var(--pk-text)" }}>
              <span className="folio-square" />
              <span>Experimental</span>
            </span>
            <span
              className="folio-mono text-[11px] uppercase tracking-[0.08em]"
              style={{ color: "var(--pk-soft)" }}
            >
              BAIDU / UNLIMITED-SVG · 2048² GLOBAL VIEW
            </span>
          </div>

          <h1
            className="folio-display text-[clamp(2.25rem,5.4vw,4.5rem)] leading-[0.94] tracking-[-0.04em]"
            style={{ color: "var(--pk-text)" }}
          >
            Turn images into editable vectors.
          </h1>

          <p
            className="folio-mono mt-5 max-w-2xl text-[13px] uppercase leading-[1.65] tracking-[0.01em] sm:text-[14px]"
            style={{ color: "var(--pk-soft)" }}
          >
            Experiment with AI-powered image-to-SVG reconstruction using Baidu Unlimited-SVG.
          </p>
        </div>

        <div
          className="folio-mono hidden flex-col items-end gap-1 border-l pl-5 text-right text-[11px] uppercase tracking-[0.08em] lg:flex"
          style={{ borderColor: "var(--pk-line)", color: "var(--pk-muted)" }}
        >
          <span>ABHINAVFLAC.DEV / LAB</span>
          <span style={{ color: "var(--pk-soft)" }}>
            UNLIMITED-SVG-PLAYGROUND.ABHINAVFLAC.DEV
          </span>
        </div>
      </div>
    </section>
  );
}
