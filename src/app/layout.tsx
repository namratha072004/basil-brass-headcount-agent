import "./globals.css";
import type { ReactNode } from "react";
import { Fraunces, Inter } from "next/font/google";
import TzCookie from "./TzCookie";
import HeaderMode from "@/components/HeaderMode";
import { myTokens } from "@/lib/engine/myEvents";
import ThemeToggle from "@/components/ThemeToggle";
import StatusStrip from "@/components/StatusStrip";
import { emailMode } from "@/lib/email";

const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata = { title: "Basil & Brass: RSVP to headcount", description: "Upload the guest list. Watch the replies. Approve the headcount." };

export default async function Root({ children }: { children: ReactNode }) {
  const mine = await myTokens(); // this browser's newest event, so Settings in the top bar opens it directly
  const settingsHref = mine[0] ? `/e/${mine[0]}?tab=settings` : "/events";
  return (
    <html lang="en" className={`${fraunces.variable} ${inter.variable}`} data-theme="light" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: "try{var t=localStorage.getItem('theme');if(t==='dark')document.documentElement.dataset.theme='dark'}catch(e){}" }} /></head>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <TzCookie />
        <header className="top">
          <a href="/" className="brand">Basil &amp; Brass<small>RSVP to headcount</small></a>
          <HeaderMode mode={emailMode()} />
          <StatusStrip />
          <nav aria-label="Main"><a href="/#start">New event</a><a href="/events">All events</a><a href="/attention">Needs attention</a><a href={settingsHref} data-testid="top-settings">Settings</a><a href="/health">System health</a><ThemeToggle /></nav>
        </header>
        <main id="main">{children}</main>
      </body>
    </html>
  );
}
