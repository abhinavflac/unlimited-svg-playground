"use client";

import { useCallback } from "react";
import { PixelReveal } from "@/app/components/PixelReveal";

export function Hero() {
  const getHeroFontSize = useCallback(() => {
    const vw = window.innerWidth;
    if (vw <= 640) return Math.max(34, vw * 0.094);
    if (vw <= 1024) return Math.max(46, vw * 0.062);
    return Math.min(82, Math.max(52, vw * 0.048));
  }, []);

  return (
    <section
      className="mx-auto w-full max-w-[1440px] pb-12 pt-28 sm:pb-16 sm:pt-36"
      style={{ paddingInline: "var(--page-x)" }}
    >
      <div className="flex flex-col items-start">
        <p
          className="folio-ibm mb-5 flex flex-col text-[12px] font-semibold uppercase leading-[1.15] tracking-[0.05em] sm:text-[13px]"
          style={{ color: "var(--pk-text)" }}
        >
          <span>EXPERIMENTAL</span>
          <span style={{ color: "var(--pk-soft)" }}>BAIDU UNLIMITED-SVG</span>
        </p>

        <h1
          className="w-full max-w-[980px]"
          aria-label="Turn images into editable vectors."
        >
          <span className="sr-only">Turn images into editable vectors.</span>
          <PixelReveal
            text="Turn images into editable vectors."
            fontFamily="'GT Standard Trial', 'Lay Grotesk', sans-serif"
            lineHeight={0.92}
            letterSpacingEm={-0.04}
            getFontSize={getHeroFontSize}
            immediate
          />
        </h1>

        <p
          className="folio-ibm mt-6 max-w-[540px] text-[13px] uppercase leading-[1.6] sm:text-[14px]"
          style={{ color: "var(--pk-soft)" }}
        >
          Experiment with AI-powered image-to-SVG reconstruction using Baidu Unlimited-SVG.
        </p>
      </div>
    </section>
  );
}
