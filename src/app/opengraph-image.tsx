import { ImageResponse } from "next/og";

import { OG_IMAGE_ALT, OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH } from "@/data/metadata";
import { siteOrigin } from "@/lib/site";

export const alt = OG_IMAGE_ALT;
export const size = {
  width: OG_IMAGE_WIDTH,
  height: OG_IMAGE_HEIGHT,
};
export const contentType = "image/png";

const siteHost = new URL(siteOrigin).host;

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          background:
            "linear-gradient(135deg, #040a26 0%, #071340 46%, #1638a8 100%)",
          color: "#ffffff",
          fontFamily: "Arial, Helvetica, sans-serif",
          position: "relative",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: -180,
            right: -140,
            width: 520,
            height: 520,
            borderRadius: 520,
            background:
              "radial-gradient(circle, rgba(53,199,244,0.38) 0%, rgba(53,199,244,0) 68%)",
            display: "flex",
          }}
        />
        <div
          style={{
            position: "absolute",
            bottom: -220,
            left: -120,
            width: 560,
            height: 560,
            borderRadius: 560,
            background:
              "radial-gradient(circle, rgba(124,134,232,0.34) 0%, rgba(124,134,232,0) 70%)",
            display: "flex",
          }}
        />

        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 64,
              height: 64,
              borderRadius: 18,
              background: "linear-gradient(135deg, #2254e8, #35c7f4)",
              fontSize: 30,
              fontWeight: 800,
              letterSpacing: -1,
            }}
          >
            IN
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              lineHeight: 1.1,
            }}
          >
            <span style={{ fontSize: 24, fontWeight: 700, letterSpacing: 6 }}>
              INNTECH
            </span>
            <span
              style={{
                fontSize: 15,
                fontWeight: 500,
                letterSpacing: 8,
                color: "#7fe0ff",
              }}
            >
              CLUB
            </span>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div
            style={{
              display: "flex",
              fontSize: 62,
              fontWeight: 800,
              lineHeight: 1.12,
              letterSpacing: -1.5,
              maxWidth: 940,
            }}
          >
            Nơi sinh viên biến ý tưởng công nghệ thành dự án thật.
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 24,
              fontWeight: 500,
              color: "#c7d6ff",
              maxWidth: 860,
            }}
          >
            Câu lạc bộ Công nghệ và Sáng tạo · Trường Đại học Nguyễn Tất Thành
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 19,
            fontWeight: 600,
            letterSpacing: 3,
            color: "#7fe0ff",
          }}
        >
          <span>INNOVATE • CONNECT • INSPIRE</span>
          <span style={{ color: "#c7d6ff", letterSpacing: 1 }}>
            {siteHost}
          </span>
        </div>
      </div>
    ),
    { ...size },
  );
}
