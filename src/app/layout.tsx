import "./globals.css";
import type { ReactNode } from "react";
import TzCookie from "./TzCookie";

export const metadata = { title: "Basil & Brass headcount agent", description: "RSVP to headcount, without chasing a single guest" };

export default function Root({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <TzCookie />
        <header className="top"><a href="/">Basil &amp; Brass · RSVP-to-Headcount Agent</a></header>
        <main>{children}</main>
      </body>
    </html>
  );
}
