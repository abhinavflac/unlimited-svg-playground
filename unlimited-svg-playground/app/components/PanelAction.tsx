"use client";

import type { ReactNode } from "react";

interface PanelActionProps {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  title?: string;
}

export function PanelAction({
  children,
  onClick,
  disabled = false,
  active = false,
  title,
}: PanelActionProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="folio-mono inline-flex items-center gap-1.5 px-2 py-1 text-[10px] uppercase tracking-[0.06em] transition-colors hover:opacity-100 disabled:cursor-not-allowed disabled:opacity-30"
      style={{
        color: active ? "var(--pk-text)" : "var(--pk-soft)",
      }}
    >
      {children}
    </button>
  );
}
