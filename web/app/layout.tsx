import type { Metadata } from "next";

import NavTabs from "@/components/NavTabs";
import "./globals.css";

export const metadata: Metadata = {
  title: "Stoa — Architecture Visualizer",
  description: "Visualize the architecture and configuration of an application.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <NavTabs />
        {children}
      </body>
    </html>
  );
}
