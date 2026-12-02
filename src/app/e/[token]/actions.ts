"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { getAdapter } from "@/lib/email";
import { approveHeadcount, issueApprovalToken, setHold } from "@/lib/engine/approve";
import { advanceClock } from "@/lib/engine/clock";
import { assignUnmatchedReply, closeWindowNow, decideVipExtra, markExtraHandled, eventByToken, resolveEscalation, resolveReview, setActualAttendance, simulateReply, stopEvent } from "@/lib/engine/host";
import { addGuest, removeGuest, setVip } from "@/lib/engine/guestlist";
import { flushOutbox } from "@/lib/engine/outbox";
import { dryRunAdapter } from "@/lib/email/adapter";
import { parseSettings, updateSettings } from "@/lib/engine/settings";
import { tick } from "@/lib/engine/tick";
import { getReader } from "@/lib/reader";

const need = async (token: string) => {
  const sql = await getDb();
  const ev = await eventByToken(sql, token);
  if (!ev) throw new Error("Unknown event link");
  return { sql, ev };
};
const back = (token: string, q = "") => { revalidatePath(`/e/${token}`); };

export async function simulateAction(fd: FormData) {
  const token = String(fd.get("token")); const { sql, ev } = await need(token);
  const text = String(fd.get("text") ?? "").slice(0, 4000);
  if (text.trim()) await simulateReply(sql, getReader(sql), ev, String(fd.get("guest")), text, new Date());
  back(token);
}
export async function tickAction(fd: FormData) {
  const token = String(fd.get("token")); const { sql, ev } = await need(token);
  const mode = String(fd.get("advance") ?? "");
  if (ev.email_mode === "dry_run") {
    if (mode === "next") await advanceClock(sql, ev.id, new Date(), { toNextDue: true });
    else if (mode) await advanceClock(sql, ev.id, new Date(), { minutes: Number(mode) });
  }
  await tick({ sql, reader: getReader(sql), now: new Date(), live: () => getAdapter("live") });
  back(token);
}
export async function resolveReviewAction(fd: FormData) {
  const token = String(fd.get("token")); const { sql, ev } = await need(token);
  await resolveReview(sql, ev.id, String(fd.get("id")), String(fd.get("resolution") ?? ""));
  back(token);
}
export async function resolveEscalationAction(fd: FormData) {
  const token = String(fd.get("token")); const { sql, ev } = await need(token);
  await resolveEscalation(sql, ev.id, String(fd.get("guest")), String(fd.get("note") ?? ""));
  back(token);
}
export async function actualAction(fd: FormData) {
  const token = String(fd.get("token")); const { sql, ev } = await need(token);
  const v = String(fd.get("actual") ?? "").trim();
  await setActualAttendance(sql, ev.id, /^\d+$/.test(v) ? Number(v) : null);
  back(token);
}
export async function stopAction(fd: FormData) {
  const token = String(fd.get("token")); const { sql, ev } = await need(token);
  await stopEvent(sql, ev.id); back(token);
}
export async function holdAction(fd: FormData) {
  const token = String(fd.get("token")); const { sql, ev } = await need(token);
  await setHold(sql, ev.id, fd.get("held") === "1", String(fd.get("note") ?? "")); back(token);
}
export async function approveAction(fd: FormData) {
  const token = String(fd.get("token")); const t = String(fd.get("t"));
  const sql = await getDb();
  const r = await approveHeadcount(sql, token, t, { ackEscalations: fd.get("ack") === "on", catererEmail: String(fd.get("caterer") ?? ""), now: new Date(), live: () => getAdapter("live") });
  redirect(`/e/${token}/approve?t=${encodeURIComponent(t)}&r=${r.status}`);
}

/** Host edits venue capacity / reminder gap / RSVP window while the window is open. Result is shown on the Settings tab. */
export async function settingsAction(fd: FormData) {
  const token = String(fd.get("token")); const { sql, ev } = await need(token);
  const p = parseSettings(fd);
  const res = p.ok ? await updateSettings(sql, ev.id, p.value, new Date()) : p;
  if (res.ok) await tick({ sql, reader: getReader(sql), now: new Date(), live: () => getAdapter("live") });
  const q = res.ok ? `saved=${encodeURIComponent(res.changed.join("; ") || "nothing changed")}` : `err=${encodeURIComponent(res.errors.join(" "))}`;
  revalidatePath(`/e/${token}`); redirect(`/e/${token}?tab=settings&${q}`);
}

export async function vipExtraAction(fd: FormData) {
  const token = String(fd.get("token")); const { sql, ev } = await need(token);
  const choice = fd.get("choice") === "allow" ? "allow" : "keep";
  const res = await decideVipExtra(sql, ev, String(fd.get("guest")), choice);
  revalidatePath(`/e/${token}`); redirect(`/e/${token}?tab=alerts&${res.ok ? "saved" : "err"}=${encodeURIComponent(res.message)}`);
}

/** The dashboard Approve button: opens the approve page with a fresh single-use token. */
export async function startApprovalAction(fd: FormData) {
  const token = String(fd.get("token")); const { sql } = await need(token);
  const t = await issueApprovalToken(sql, token);
  redirect(t ? `/e/${token}/approve?t=${encodeURIComponent(t)}` : `/e/${token}?tab=guests`);
}

export async function closeNowAction(fd: FormData) {
  const token = String(fd.get("token")); const { sql, ev } = await need(token);
  const res = fd.get("confirm") === "yes" ? await closeWindowNow({ sql, reader: getReader(sql), now: new Date(), live: () => getAdapter("live") }, ev.id) : { ok: false, message: "Tick the box to confirm." };
  revalidatePath(`/e/${token}`); redirect(`/e/${token}?tab=${res.ok ? "guests" : "settings"}&${res.ok ? "saved" : "err"}=${encodeURIComponent(res.message)}`);
}

export async function assignReplyAction(fd: FormData) {
  const token = String(fd.get("token")); const { sql, ev } = await need(token);
  const choice = fd.get("do") === "ignore" ? "ignore" as const : { guestPk: String(fd.get("guest") ?? "") };
  const res = await assignUnmatchedReply({ sql, reader: getReader(sql) }, ev, String(fd.get("reply")), choice);
  revalidatePath(`/e/${token}`); redirect(`/e/${token}?tab=alerts&${res.ok ? "saved" : "err"}=${encodeURIComponent(res.message)}`);
}

export async function handleExtraAction(fd: FormData) {
  const token = String(fd.get("token")); const { sql, ev } = await need(token);
  await markExtraHandled(sql, ev.id, String(fd.get("guest")));
  revalidatePath(`/e/${token}`); redirect(`/e/${token}?tab=alerts&saved=${encodeURIComponent("Marked as handled.")}`);
}

/** Edit guest list tab. Never sends the final list or anything to the caterer; the host still approves as usual. */
async function finishEdit(token: string, sql: any, res: { ok: boolean; message: string }) {
  if (res.ok) await flushOutbox(sql, { dry_run: dryRunAdapter, live: () => getAdapter("live") }, 50);
  revalidatePath(`/e/${token}`); redirect(`/e/${token}?tab=edit&${res.ok ? "saved" : "err"}=${encodeURIComponent(res.message)}`);
}
export async function removeGuestAction(fd: FormData) {
  const token = String(fd.get("token")); const { sql, ev } = await need(token);
  await finishEdit(token, sql, await removeGuest(sql, ev, String(fd.get("guest"))));
}
export async function addGuestAction(fd: FormData) {
  const token = String(fd.get("token")); const { sql, ev } = await need(token);
  await finishEdit(token, sql, await addGuest(sql, ev, { name: String(fd.get("name") ?? ""), email: String(fd.get("email") ?? ""), vip: fd.get("vip") === "yes" }, new Date()));
}
export async function setVipAction(fd: FormData) {
  const token = String(fd.get("token")); const { sql, ev } = await need(token);
  await finishEdit(token, sql, await setVip(sql, ev, String(fd.get("guest")), fd.get("vip") === "yes"));
}
