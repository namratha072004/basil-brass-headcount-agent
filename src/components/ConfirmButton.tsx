"use client";
import type { ReactNode } from "react";

/** A submit button that asks "are you sure?" first. One click opens the question, so it never looks like plain text. */
export default function ConfirmButton({ message, className, testId, children }: { message: string; className?: string; testId?: string; children: ReactNode }) {
  return <button type="submit" className={className} data-testid={testId} onClick={(e) => { if (!window.confirm(message)) e.preventDefault(); }}>{children}</button>;
}
