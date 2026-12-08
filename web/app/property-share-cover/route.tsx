import { ImageResponse } from "next/og";

export function GET() {
  return new ImageResponse(
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: "100%", height: "100%", background: "#0F233C", color: "#fff", padding: 96 }}>
      <div style={{ color: "#E8C48D", fontSize: 30 }}>PUNE COMMERCIAL REAL ESTATE</div>
      <div style={{ fontSize: 78, fontWeight: 700, marginTop: 24 }}>The Leasing Company</div>
      <div style={{ fontSize: 36, marginTop: 20 }}>Offices, shops and showrooms</div>
    </div>,
    { width: 1200, height: 630 }
  );
}
