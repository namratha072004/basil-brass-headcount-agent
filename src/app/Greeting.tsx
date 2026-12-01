"use client";
import { useEffect, useState } from "react";

/** "Good morning / afternoon / evening" from the visitor's own clock. Server render says "Welcome" so nothing mismatches. */
export default function Greeting() {
  const [g, setG] = useState("Welcome");
  useEffect(() => { const h = new Date().getHours(); setG(h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"); }, []);
  return <>{g}</>;
}
