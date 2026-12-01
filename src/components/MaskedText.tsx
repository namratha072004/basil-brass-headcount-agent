"use client";
import { useState } from "react";

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
export const maskEmail = (e: string) => { const [u, d] = e.split("@"); const dot = d!.lastIndexOf("."); return `${u![0]}***@${d![0]}***${d!.slice(dot)}`; };

/** Guest email addresses are hidden on screen until the host clicks. Links stay clickable. */
export default function MaskedText({ text, label = "Show email addresses" }: { text: string; label?: string }) {
  const [show, setShow] = useState(false);
  const has = new RegExp(EMAIL.source).test(text);
  const parts = text.split(/(https?:\/\/\S+)/).map((p, i) => (/^https?:\/\//.test(p) ? <a key={i} href={p}>{p}</a> : <span key={i}>{show ? p : p.replace(EMAIL, maskEmail)}</span>));
  return (<>{has && <button type="button" className="sec" style={{ padding: "2px 9px", fontSize: 13 }} aria-pressed={show} onClick={() => setShow(!show)}>{show ? "Hide email addresses" : label}</button>}<pre>{parts}</pre></>);
}

/** A single address, masked until clicked. */
export function MaskedEmail({ address }: { address: string }) {
  const [show, setShow] = useState(false);
  return <button type="button" onClick={() => setShow(!show)} title={show ? "Click to hide" : "Click to show"} aria-pressed={show} style={{ all: "unset", cursor: "pointer", textDecoration: "underline dotted", color: "inherit" }}>{show ? address : maskEmail(address)}</button>;
}
