import { describe, expect, it } from "vitest";
import { SvgSanitizationError, sanitizeSvgXml } from "@/app/lib/svgSanitizer";

describe("sanitizeSvgXml", () => {
  it("preserves clean vector geometry, gradients, and text", () => {
    const clean = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
        <defs>
          <linearGradient id="accent" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#09090b" />
            <stop offset="100%" stop-color="#3b82f6" />
          </linearGradient>
        </defs>
        <g id="icon">
          <path d="M10 10 L110 10 L60 110 Z" fill="url(#accent)" stroke="#e4e4e7" stroke-width="2" />
          <text x="16" y="30" font-size="12" fill="#fafafa">Vector</text>
        </g>
      </svg>
    `;

    const result = sanitizeSvgXml(clean);
    expect(result.removedItems).toBe(0);
    expect(result.svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(result.svg).toContain('fill="url(#accent)"');
    expect(result.svg).toContain("<text");
    expect(result.svg).toContain("Vector");
  });

  it("strips scripts, event handlers, foreignObject, and external references", () => {
    const hostile = `
      <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
           viewBox="0 0 100 100" onload="alert('root')">
        <script>fetch('https://evil.test')</script>
        <foreignObject width="100" height="100">
          <div xmlns="http://www.w3.org/1999/xhtml"><iframe src="https://evil.test"/></div>
        </foreignObject>
        <a xlink:href="javascript:alert(1)"><rect width="10" height="10"/></a>
        <image href="https://evil.test/pixel.png" width="10" height="10"/>
        <use xlink:href="https://evil.test/ext.svg#x"/>
        <use xlink:href="#ok"/>
        <rect id="ok" width="30" height="30" onclick="evil()"
              style="fill:#3b82f6;background:url(https://evil.test/bg);stroke:#fff"/>
      </svg>
    `;

    const result = sanitizeSvgXml(hostile);
    const lower = result.svg.toLowerCase();
    expect(lower).not.toContain("<script");
    expect(lower).not.toContain("foreignobject");
    expect(lower).not.toContain("onload");
    expect(lower).not.toContain("onclick");
    expect(lower).not.toContain("javascript:");
    expect(lower).not.toContain("evil.test");
    expect(lower).not.toContain("<image");
    expect(result.svg).toContain('href="#ok"');
    expect(result.svg).toContain('style="fill:#3b82f6;stroke:#fff"');
    expect(result.removedItems).toBeGreaterThanOrEqual(7);
  });

  it("blocks DOCTYPE / ENTITY XXE payloads and malformed XML", () => {
    const xxe = `<!DOCTYPE svg [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]><svg><text>&xxe;</text></svg>`;
    expect(() => sanitizeSvgXml(xxe)).toThrowError(SvgSanitizationError);

    expect(() => sanitizeSvgXml("<svg><path d='M0 0'")).toThrowError(SvgSanitizationError);
  });
});
