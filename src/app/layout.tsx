import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Momentune Prototype",
  description:
    "Taste-to-Composition OS prototype with source-aware interpretation and generation boundaries.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
