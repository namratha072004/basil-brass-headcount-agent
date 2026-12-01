import "./globals.css";
import type { ReactNode } from "react";
import { Fraunces, Inter } from "next/font/google";
import TzCookie from "./TzCookie";
import ModeBadge from "@/components/ModeBadge";
import { emailMode } from "@/lib/email";

const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata = { title: "Basil & Brass: RSVP to headcount", description: "Upload the guest list. Watch the replies. Approve the headcount." };

export default function Root({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${fraunces.variable} ${inter.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <TzCookie />
        <header className="top">
          <a href="/" className="brand">Basil &amp; Brass<small>RSVP to headcount</small></a>
          <ModeBadge mode={emailMode()} />
          <nav aria-label="Main"><a href="/">Events</a><a href="/design">Design</a><a href="/admin/cost">AI cost</a></nav>
        </header>
        <main id="main">{children}</main>
      </body>
    </html>
  );
}
