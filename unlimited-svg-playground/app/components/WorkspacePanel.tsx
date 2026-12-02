import type { ReactNode } from "react";

interface WorkspacePanelProps {
  index: string;
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}

export function WorkspacePanel({ index, title, actions, children }: WorkspacePanelProps) {
  return (
    <section className="workspace-panel" aria-label={title}>
      <header className="workspace-panel__head">
        <h2 className="workspace-panel__title">
          <span className="workspace-panel__index">{index}</span>
          <span>{title}</span>
        </h2>
        {actions ? (
          <div className="flex flex-none items-center gap-0.5">{actions}</div>
        ) : (
          <span aria-hidden="true" />
        )}
      </header>
      <div className="workspace-panel__body">{children}</div>
    </section>
  );
}
