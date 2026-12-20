import type { Metadata, Viewport } from "next";
import { Nunito, Zen_Maru_Gothic } from "next/font/google";
import "./globals.css";

// 日本語は Zen Maru Gothic 700、英数字は Nunito 800（design/from-chatgpt/app-ui-a2/spec.md）
const zenMaru = Zen_Maru_Gothic({
  variable: "--font-ja",
  weight: "700",
  subsets: ["latin"],
  preload: false,
});
const nunito = Nunito({
  variable: "--font-latin",
  weight: "800",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "REMORI",
  description: "きみの旅を、結ぶお守り",
};

export const viewport: Viewport = {
  themeColor: "#fffefc",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className={`${zenMaru.variable} ${nunito.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
