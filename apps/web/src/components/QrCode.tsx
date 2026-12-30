"use client";

import { buildUrlPayload, generateSvg } from "@nazarf/qrforge";
import { useRef, useState } from "react";
import { BUTTON_VARIANTS, Button, StatusLine } from "@/components/ui";
import { withoutScheme } from "@/lib/links";

const SIZE = 1024;

type QrCodeProps = { shortUrl: string; code: string };

export function QrCode({ shortUrl, code }: QrCodeProps) {
  const [failed, setFailed] = useState(false);
  const image = useRef<HTMLImageElement>(null);
  const svg = generateSvg({ payload: buildUrlPayload(shortUrl), size: SIZE });
  const src = `data:image/svg+xml,${encodeURIComponent(svg)}`;

  async function downloadPng() {
    const canvas = document.createElement("canvas");
    canvas.width = SIZE;
    canvas.height = SIZE;
    if (image.current) {
      canvas.getContext("2d")?.drawImage(image.current, 0, 0, SIZE, SIZE);
    }
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    setFailed(!blob);
    if (!blob) return;
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = `${code}-qr.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  return (
    <section
      aria-label="QR code"
      className="mt-6 flex flex-wrap items-center gap-6"
    >
      {/* biome-ignore lint/performance/noImgElement: next/image cannot optimise a data URL */}
      <img
        ref={image}
        src={src}
        alt={`QR code for ${withoutScheme(shortUrl)}`}
        className="size-48 rounded-lg"
      />
      <div>
        <div className="flex flex-col items-start gap-2">
          <Button variant="outline" onClick={downloadPng}>
            Download PNG
          </Button>
          <a
            href={src}
            download={`${code}-qr.svg`}
            className={`inline-flex items-center ${BUTTON_VARIANTS.outline}`}
          >
            Download SVG
          </a>
        </div>
        <StatusLine tone="danger">
          {failed && "Could not make the PNG. Download the SVG instead."}
        </StatusLine>
      </div>
    </section>
  );
}
