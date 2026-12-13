import { metadataTitle } from "../constants/app";
import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { ServiceWorkerRegister } from "../components/ServiceWorkerRegister/ServiceWorkerRegister";
import "./globals.css";

export const metadata: Metadata = {
  title: metadataTitle,
  applicationName: metadataTitle,
  icons: { icon: "/icon.svg", shortcut: "/icon.png", apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: metadataTitle, statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#00789b",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" data-lt-installed="true" suppressHydrationWarning>
      <head>
        <Script id="theme-bootstrap" strategy="beforeInteractive">
          {`try {
            const savedTheme = localStorage.getItem("theme");
            const preferredTheme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
            const nextTheme = savedTheme === "dark" || savedTheme === "light" ? savedTheme : preferredTheme;
            document.documentElement.classList.add(nextTheme);
            document.documentElement.style.colorScheme = nextTheme;
          } catch {
            document.documentElement.classList.add("light");
            document.documentElement.style.colorScheme = "light";
          }`}
        </Script>
      </head>
      <body>
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
