import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ThemeObserver } from "@/features/room/components/preferences";
import { PwaSetup } from "@/features/room/components/install";

export const metadata: Metadata = {
  icons: { icon: "/favicon.svg", apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Words Game" },
  title: "Words Game",
  description:
    "Мобильная party-игра: загадывайте слова по кругу, объясняйте вживую, отмечайте угадывание на телефоне.",
};

export const viewport: Viewport = {
  themeColor: "#6539e8",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(()=>{let theme;try{theme=JSON.parse(localStorage.getItem('wg.preferences'))?.theme}catch{}document.documentElement.classList.toggle('dark',theme==='dark'||(theme!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches))})()`,
          }}
        />
      </head>
      <body className="min-h-dvh antialiased">
        <PwaSetup />
        <ThemeObserver />
        {children}
      </body>
    </html>
  );
}
