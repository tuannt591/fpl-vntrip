import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { Navbar } from "@/components/layout/navbar";
import { ThemeProvider } from "@/components/layout/theme-provider";
import { JsonLd } from "@/components/json-ld";
import { CURRENT_PHASE, VNTRIP_LEAGUE_ID } from "@/lib/fpl-config";
import { getFantasyLeaderboardUrl } from "@/lib/tab-data";

const inter = Inter({ subsets: ["latin"] });

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  minimumScale: 1,
  maximumScale: 1,
  userScalable: false,
  interactiveWidget: "resizes-content",
};

export const metadata: Metadata = {
  title: "Fantasy Premier League Leaderboard - FPL Vntrip",
  description: "View and track Fantasy Premier League leaderboards with detailed team statistics and player information. Real-time points, team formations, and live scoring data.",
  keywords: ["Fantasy Premier League", "FPL", "leaderboard", "football", "soccer", "vntrip"],
  authors: [{ name: "Nguyen Tuan" }],
  creator: "Nguyen Tuan",
  publisher: "Vntrip",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "FPL Vntrip - Bảng Xếp Hạng Fantasy Premier League",
    description:
      "Theo dõi bảng xếp hạng Fantasy Premier League của nhóm Vntrip. Cập nhật điểm số, đội hình và thống kê chi tiết.",
    type: "website",
    locale: "vi_VN",
    siteName: "FPL Vntrip",
  },
  twitter: {
    card: "summary_large_image",
    title: "FPL Vntrip - Bảng Xếp Hạng Fantasy Premier League",
    description:
      "Theo dõi bảng xếp hạng Fantasy Premier League của nhóm Vntrip. Cập nhật điểm số, đội hình và thống kê chi tiết.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <head>
        <link
          rel="preload"
          as="fetch"
          href={getFantasyLeaderboardUrl(VNTRIP_LEAGUE_ID, CURRENT_PHASE)}
          crossOrigin="anonymous"
        />
      </head>
      <body
        className={cn("bg-background", inter.className)}
        suppressHydrationWarning
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <JsonLd />
          <Navbar />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
