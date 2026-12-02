import { FlaskConical } from "lucide-react";

export function Hero() {
  return (
    <section className="mx-auto max-w-7xl px-4 pb-8 pt-10 sm:px-6 lg:px-8 lg:pt-14">
      <div className="max-w-2xl">
        <div className="mb-4 inline-flex items-center gap-2 rounded-md border border-blue-500/30 bg-blue-500/10 px-2.5 py-1 text-xs font-medium text-blue-300">
          <FlaskConical className="h-3.5 w-3.5" />
          <span>Experimental</span>
          <span className="text-zinc-600">/</span>
          <span className="font-mono text-[11px] text-zinc-400">baidu/Unlimited-SVG</span>
        </div>

        <h1 className="text-3xl font-semibold tracking-tight text-zinc-100 sm:text-4xl">
          Turn images into editable vectors.
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-zinc-400 sm:text-base">
          Experiment with AI-powered image-to-SVG reconstruction using Baidu Unlimited-SVG.
        </p>
      </div>
    </section>
  );
}
