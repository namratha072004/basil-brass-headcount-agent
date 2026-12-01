import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getDb } from "@/lib/db";
import { eventByToken } from "@/lib/engine/host";

export const dynamic = "force-dynamic";
/** An unknown event link must answer HTTP 404 before anything streams (the loading screen would otherwise send 200 first). */
export default async function EventLayout({ children, params }: { children: ReactNode; params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await eventByToken(await getDb(), token))) notFound();
  return <>{children}</>;
}
