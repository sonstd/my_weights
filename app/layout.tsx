import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "체중 추세",
  description:
    "수분 노이즈를 걷어내고 체중이 정말 줄고 있는지 알려주는 체중 기록 서비스",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
