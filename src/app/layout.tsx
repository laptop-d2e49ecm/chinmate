import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ChinMate | Explore China with a Vetted Local Buddy",
  description:
    "Connect with manually reviewed local Hosts across China's top cities, powered by AI trip & host matching.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#FAF7F2] text-[#13224A] antialiased">
        {children}
      </body>
    </html>
  );
}
