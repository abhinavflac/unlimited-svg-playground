"use client";

import { useEffect, useMemo, useRef } from "react";

interface SVGCodeViewerProps {
  svgSource: string | null;
  wrapLines?: boolean;
  streaming?: boolean;
  emptyMessage?: string;
}

export function SVGCodeViewer({
  svgSource,
  wrapLines = true,
  streaming = false,
  emptyMessage,
}: SVGCodeViewerProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lines = useMemo(
    () => (svgSource && !streaming ? svgSource.split("\n") : []),
    [svgSource, streaming]
  );

  useEffect(() => {
    if (!streaming) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [svgSource, streaming]);

  if (!svgSource) {
    return (
      <div className="workspace-frame">
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
          <p className="folio-display text-[15px]" style={{ color: "var(--pk-text)" }}>
            SVG source appears here
          </p>
          <p
            className="folio-mono mt-2 max-w-[240px] text-[10px] uppercase leading-relaxed tracking-[0.06em]"
            style={{ color: "var(--pk-muted)" }}
          >
            {emptyMessage ?? "Editable markup, generated token by token"}
          </p>
        </div>
      </div>
    );
  }

  // While tokens stream in, one text node per frame beats thousands of line nodes.
  if (streaming) {
    return (
      <div className="workspace-frame">
        <div className="workspace-code" ref={scrollRef}>
          <pre
            className="m-0 whitespace-pre-wrap break-words"
            style={{ font: "inherit", color: "inherit" }}
          >
            {svgSource}
          </pre>
        </div>
      </div>
    );
  }

  return (
    <div className="workspace-frame" ref={scrollRef}>
      <div className={`workspace-code ${wrapLines ? "" : "workspace-code--nowrap"}`}>
        <div>
          {lines.map((line, index) => (
            <div className="workspace-code__line" key={index}>
              <span className="workspace-code__num">{index + 1}</span>
              <span className="workspace-code__text">{line || " "}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
