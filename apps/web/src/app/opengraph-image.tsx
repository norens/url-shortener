import { ImageResponse } from "next/og";

export const alt = "Qurl: make a long link short";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OgImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: 96,
        backgroundColor: "#ffffff",
        color: "#1d2433",
      }}
    >
      <span style={{ fontSize: 88 }}>Make a long link short</span>
      <span style={{ fontSize: 48, marginTop: 24, color: "#1f57d6" }}>
        qurl.nazarf.dev
      </span>
    </div>,
    size,
  );
}
