"use client";
import { useEffect, useState } from "react";

/** Light / dark switch. Default is light; the choice is remembered in this browser only. */
export default function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => { setDark(document.documentElement.dataset.theme === "dark"); }, []);
  const flip = () => {
    const next = !dark; setDark(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
    try { localStorage.setItem("theme", next ? "dark" : "light"); } catch {}
  };
  return (
    <button type="button" className="themebtn" onClick={flip} aria-pressed={dark} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} data-testid="theme-toggle">
      <span aria-hidden="true">{dark ? "☀" : "☾"}</span><span className="themelbl">{dark ? "Light" : "Dark"}</span>
    </button>
  );
}
