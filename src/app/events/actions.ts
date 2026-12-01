"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { eventByToken, stopEvent } from "@/lib/engine/host";
import { myTokens } from "@/lib/engine/myEvents";

/** Cancel one of THIS browser's events straight from the All events list (running or waiting for approval). Sends nothing. */
export async function cancelEventAction(fd: FormData) {
  const token = String(fd.get("token") ?? "");
  if (!(await myTokens()).includes(token)) return;
  const sql = await getDb(); const ev: any = await eventByToken(sql, token);
  if (ev && ["running", "closed"].includes(ev.status)) await stopEvent(sql, ev.id);
  revalidatePath("/events");
}
