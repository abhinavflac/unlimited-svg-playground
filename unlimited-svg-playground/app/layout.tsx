import type { Metadata } from "next";
import { GrainOverlay } from "@/app/components/GrainOverlay";
import { GridBackground } from "@/app/components/GridBackground";
import { withBasePath } from "@/app/lib/basePath";
import "./globals.css";

export const metadata: Metadata = {
  title: "Unlimited SVG Playground | abhinavflac",
  description:
    "Experiment with AI-powered image-to-SVG reconstruction using Baidu Unlimited-SVG — part of the abhinavflac.dev lab.",
  metadataBase: new URL("https://playground.abhinavflac.dev"),
  icons: {
    icon: [
      { url: withBasePath("/favicon.svg"), type: "image/svg+xml" },
      { url: withBasePath("/favicon.ico"), sizes: "any" },
    ],
    apple: [
      { url: withBasePath("/apple-touch-icon.png"), sizes: "180x180", type: "image/png" },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <GridBackground />
        <div className="relative z-10 flex min-h-screen flex-col">{children}</div>
        <GrainOverlay opacity={0.075} />
      </body>
    </html>
  );
}
