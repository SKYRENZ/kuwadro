import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { InterfaceModeProvider } from "@/components/InterfaceModeProvider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#EFE6D5",
};

export const metadata: Metadata = {
  title: "Kuwadro",
  description: "A digital photo booth experience — instant captures & retro-themed framing.",
  openGraph: {
    title: "Kuwadro",
    description: "A digital photo booth experience — instant captures & retro-themed framing.",
    url: "https://kuwadro.vercel.app",
    siteName: "Kuwadro",
    locale: "en_US",
    type: "website",
  },
};

const initInterfaceModeScript = `(function(){try{var k='kuwadro.interfaceMode';var v=localStorage.getItem(k);var p=(v==='mobile'||v==='desktop'||v==='auto')?v:'auto';var m=p;if(p==='auto'){var w=window.matchMedia('(min-width: 1024px)').matches;var t=window.matchMedia('(min-width: 768px)').matches;var c=window.matchMedia('(pointer: coarse)').matches;m=(w||(t&&!c))?'desktop':'mobile';}document.documentElement.dataset.interfacePreference=p;document.documentElement.dataset.interfaceMode=m;}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: initInterfaceModeScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        <InterfaceModeProvider>{children}</InterfaceModeProvider>
      </body>
    </html>
  );
}
