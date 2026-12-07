import { ImageResponse } from "next/og";

export function GET() {
  return new ImageResponse(
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: "100%", height: "100%", background: "#111827", color: "#fff", padding: 96 }}>
      <div style={{ color: "#f08857", fontSize: 30 }}>PUNE COMMERCIAL REAL ESTATE</div>
      <div style={{ fontSize: 78, fontWeight: 700, marginTop: 24 }}>The Leasing Company</div>
      <div style={{ fontSize: 36, marginTop: 20 }}>Offices, shops and showrooms</div>
    </div>,
    { width: 1200, height: 630 }
  );
}
