import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Amrita CCE Sem 4 | Attendance, Timetable & AI Assistant",
  description:
    "Mobile-first PWA for II Year B.Tech CCE (Sem IV), Amrita Vishwa Vidyapeetham Chennai (ECE / CCE / CSE) — AY 2026-27.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "CCE Sem 4",
  },
};

export const viewport: Viewport = {
  themeColor: "#a4123f",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
