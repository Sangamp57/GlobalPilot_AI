import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppProviders } from "@/components/providers";

export const metadata: Metadata = {
  title: {
    default: "GlobalPilot AI — Cross-border decision intelligence",
    template: "%s · GlobalPilot AI",
  },
  description:
    "GlobalPilot AI turns open trade data into explainable market scores, ML demand forecasts, unit economics and complete business-intelligence reports for cross-border e-commerce.",
  applicationName: "GlobalPilot AI",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f5fa" },
    { media: "(prefers-color-scheme: dark)", color: "#060b15" },
  ],
};

const themeInit = `(function(){try{var t=localStorage.getItem('gp_theme');var d=t==='dark'||(!t&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d){document.documentElement.classList.add('dark');document.documentElement.style.colorScheme='dark';}var l=localStorage.getItem('gp_locale');if(l==='zh'||(!l&&navigator.language&&navigator.language.toLowerCase().indexOf('zh')===0)){document.documentElement.lang='zh-CN';}}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body className="min-h-screen antialiased">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
