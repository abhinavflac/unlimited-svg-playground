"""Standalone Phase 1/3 inference test & benchmark client for Private HF Space.

Usage:
  HF_SPACE_URL="https://<owner>-unlimited-svg-inference.hf.space" \
  HF_TOKEN="hf_..." \
  python test_inference.py --image sample.png --out output.svg --temperature 0.0
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path
from xml.etree import ElementTree

import httpx

from preprocessing import extract_complete_svg


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Benchmark Private ZeroGPU Unlimited-SVG Space")
    parser.add_argument("--image", required=True, type=Path, help="Path to PNG/JPG/WebP image")
    parser.add_argument("--out", default=Path("output.svg"), type=Path, help="Output SVG file path")
    parser.add_argument("--temperature", type=float, default=0.0, help="0.0 (greedy) to 0.8 (natural)")
    parser.add_argument("--max-tokens", type=int, default=8192, help="Tokens per ZeroGPU take")
    parser.add_argument("--max-takes", type=int, default=4, help="Maximum continuation takes")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    space_url = os.environ.get("HF_SPACE_URL", "").rstrip("/")
    hf_token = os.environ.get("HF_TOKEN", "").strip()
    shared_secret = os.environ.get("HF_SPACE_SHARED_SECRET", "").strip()

    if not space_url or not hf_token:
        print("Error: set HF_SPACE_URL and HF_TOKEN environment variables.", file=sys.stderr)
        return 2

    if not args.image.is_file():
        print(f"Error: image not found: {args.image}", file=sys.stderr)
        return 2

    headers = {"Authorization": f"Bearer {hf_token}"}
    if shared_secret:
        headers["X-Space-Secret"] = shared_secret

    raw_bytes = args.image.read_bytes()
    t_total = time.perf_counter()

    with httpx.Client(timeout=httpx.Timeout(connect=30.0, read=240.0, write=60.0, pool=30.0)) as client:
        # 1. Check Space health
        status_resp = client.get(f"{space_url}/api/status", headers=headers)
        status_resp.raise_for_status()
        print("Space status:", json.dumps(status_resp.json()))

        # 2. Upload image
        upload_resp = client.post(f"{space_url}/api/upload", headers=headers, content=raw_bytes)
        upload_resp.raise_for_status()
        upload_data = upload_resp.json()
        upload_id = upload_data["upload_id"]
        print(f"Uploaded {upload_data['format']} {upload_data['width']}x{upload_data['height']} -> {upload_id}")

        accumulated = ""
        total_tokens = 0
        peak_vram_mb = 0.0
        gpu_name = "unknown"

        try:
            for take in range(1, args.max_takes + 1):
                payload = {
                    "upload_id": upload_id,
                    "temperature": args.temperature,
                    "max_tokens": args.max_tokens,
                    "partial_svg": accumulated,
                    "shared_secret": shared_secret,
                }
                call_resp = client.post(
                    f"{space_url}/gradio_api/call/v2/generate",
                    headers={**headers, "Content-Type": "application/json"},
                    json=payload,
                )
                call_resp.raise_for_status()
                event_id = call_resp.json()["event_id"]
                print(f"[take {take}] event_id={event_id}")

                event_name = ""
                with client.stream(
                    "GET",
                    f"{space_url}/gradio_api/call/v2/generate/{event_id}",
                    headers=headers,
                ) as stream:
                    stream.raise_for_status()
                    for line in stream.iter_lines():
                        if line.startswith("event:"):
                            event_name = line.split(":", 1)[1].strip()
                            continue
                        if not line.startswith("data:"):
                            continue
                        raw_data = line.split(":", 1)[1].strip()
                        if not raw_data or raw_data == "null":
                            continue
                        outer = json.loads(raw_data)
                        inner = json.loads(outer[0] if isinstance(outer, list) else outer)
                        if "error" in inner:
                            raise RuntimeError(f"Space returned error: {inner['error']}")
                        if "add" in inner:
                            accumulated += inner["add"]
                            total_tokens += 1
                        if inner.get("done"):
                            peak_vram_mb = max(peak_vram_mb, float(inner.get("peak_vram_mb") or 0.0))
                            gpu_name = str(inner.get("gpu_name") or gpu_name)
                            print(
                                f"[take {take}] done: +{inner.get('tokens', 0)} tokens in "
                                f"{inner.get('duration_s', 0)}s | peak_vram={peak_vram_mb} MB ({gpu_name})"
                            )
                        if event_name == "complete":
                            break

                svg = extract_complete_svg(accumulated)
                if svg is not None:
                    ElementTree.fromstring(svg)
                    args.out.write_text(svg, encoding="utf-8")
                    elapsed = time.perf_counter() - t_total
                    print(
                        f"SUCCESS: wrote {args.out} ({len(svg)} bytes) in {elapsed:.2f}s "
                        f"across {take} take(s), {total_tokens} chunks, peak VRAM {peak_vram_mb} MB ({gpu_name})"
                    )
                    return 0

            print("ERROR: SVG did not close within max-takes.", file=sys.stderr)
            return 1
        finally:
            try:
                client.delete(f"{space_url}/api/upload/{upload_id}", headers=headers)
            except Exception:
                pass


if __name__ == "__main__":
    raise SystemExit(main())
