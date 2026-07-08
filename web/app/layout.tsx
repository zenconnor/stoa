import type { Metadata } from "next";

import NavTabs from "@/components/NavTabs";
import "./globals.css";

export const metadata: Metadata = {
  title: "Stoa — Architecture Visualizer",
  description: "Visualize the architecture and configuration of an application.",
};

// Set the theme before first paint so there's no light→dark flash on reload.
const themeInit = `(function(){try{var t=localStorage.getItem('stoa-theme');if(t==='dark')document.documentElement.dataset.theme='dark';}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body>
        <NavTabs />
        {children}
      </body>
    </html>
  );
}
