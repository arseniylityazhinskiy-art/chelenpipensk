import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { TelegramAuthProvider } from "@/app/components/telegram-auth-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "НАШИ ЛЮДИ",
  description: "Коллекционная карточная игра вашей компании",
  applicationName: "НАШИ ЛЮДИ",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#10131c",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <body>
        <Script
          src="https://telegram.org/js/telegram-web-app.js?65"
          strategy="beforeInteractive"
        />
        <TelegramAuthProvider>{children}</TelegramAuthProvider>
      </body>
    </html>
  );
}
