// Timer & Router (matching, suppression) + the reply state machine. Code only; the Reader is injected.
import { MAX_PLAUSIBLE_PLUS_ONES, MAX_CLARIFY, MAX_REPLY_CHARS_TO_LLM } from "../config";
import type { Sql } from "../db/sql";
import type { Person } from "../logic/types";
import type { ParsedReply, Reader, ReaderOutcome } from "../reader/types";
import * as T from "../templates";
import { audit } from "./audit";
import { queueMail } from "./outbox";
import { applyAllocation, getEvent } from "./state";

export const extractAddress = (from: string) => (/<([^>]+)>/.exec(from)?.[1] ?? from).trim().toLowerCase();
export const extractEventId = (subject: string) => /^\s*(?:(?:re|fw|fwd)\s*:\s*)*\[([^\]]{1,40})\]/i.exec(subject)?.[1]?.trim() ?? null;

const BOUNCE_SUBJECT = /(delivery status notification|undeliverable|undelivered mail|mail delivery (failed|subsystem)|returned mail|delivery failure)/i;
const AUTO_SUBJECT = /(out of office|automatic reply|auto[- ]?reply|autoreply|away from (the )?office|vacation reply)/i;

export function classifyMail(from: string, subject: string, body: string): "bounce" | "auto" | "normal" {
  if (/^(mailer-daemon|postmaster)@/i.test(extractAddress(from)) || BOUNCE_SUBJECT.test(subject)) return "bounce";
  if (AUTO_SUBJECT.test(subject) || /^\s*(i am|i'm) (currently )?(out of (the )?office|away)/i.test(body)) return "auto";
  return "normal";
}

/** Pre-process before the LLM: drop quoted history and our own invite text; cap length. Saves tokens, avoids confusing the reader. */
export function cleanReplyText(body: string): string {
  const lines = body.replace(/\r/g, "").split("\n");
  const keep: string[] = [];
  for (const l of lines) {
    if (/^\s*>/.test(l)) continue;
    if (/^\s*on .{5,120} wrote:\s*$/i.test(l) || /^-{2,}\s*(original message|forwarded)/i.test(l) || /^from:\s.+@/i.test(l)) break;
    keep.push(l);
  }
  return keep.join("\n").trim().slice(0, MAX_REPLY_CHARS_TO_LLM);
}

async function review(sql: Sql, eventPk: string, guestPk: string | null, replyId: string | null, reason: string, detail = "") {
  await sql.query("insert into host_review_queue (event_pk, guest_pk, reply_id, reason, detail) values ($1,$2,$3,$4,$5)", [eventPk, guestPk, replyId, reason, detail]);
}

async function finish(sql: Sql, replyId: string, kind: string | null, outcome: string, parsed?: ParsedReply) {
  await sql.query("update inbound_replies set processed = true, outcome = $2, kind = coalesce($3, kind), parsed = $4::jsonb where id = $1", [replyId, outcome, kind, parsed ? JSON.stringify(parsed) : null]);
}

export interface InboundInput { from: string; subject: string; body: string; receivedAt: Date; messageId?: string | null; threadId?: string | null; inReplyTo?: string | null }

/** Store a raw inbound mail (dedupe by message id). Matching and reading happen in processInbound. */
export async function storeInbound(sql: Sql, m: InboundInput): Promise<string | null> {
  const r = await sql.query<{ id: string }>(
    `insert into inbound_replies (from_address, subject, body, received_at, message_id, thread_id, in_reply_to) values ($1,$2,$3,$4,$5,$6,$7)
     on conflict (message_id) do nothing returning id`, [extractAddress(m.from), m.subject, m.body, m.receivedAt, m.messageId ?? null, m.threadId ?? null, m.inReplyTo ?? null]);
  return r[0]?.id ?? null;
}

type Match = { kind: "ok"; guest: any; event: any } | { kind: "none"; eventPk: string | null; reason: string; replyKind: "unmatched" | "ambiguous"; candidates?: { eventPk: string; guestPk: string }[] };

export const extractRef = (subject: string) => /\(ref ([a-z0-9]{5})\)/i.exec(subject)?.[1]?.toLowerCase() ?? null;

export async function matchReply(sql: Sql, fromAddr: string, subject: string, threadId: string | null = null): Promise<Match> {
  // 1) The conversation the reply belongs to: the invitation/reminder WE sent in that thread names exactly one guest, even when the reply comes from another address.
  if (threadId) {
    const t = await sql.query<any>(
      `select distinct g.id as gid, e.id as e_pk from outbox o join guests g on g.id = o.guest_pk join events e on e.id = o.event_pk
        where o.thread_id = $1 and o.guest_pk is not null and e.status in ('running','closed','approved')`, [threadId]);
    if (t.length === 1) {
      const [guest] = await sql.query<any>("select * from guests where id = $1", [t[0].gid]);
      return { kind: "ok", guest, event: await getEvent(sql, t[0].e_pk) };
    }
  }
  const prefix = extractEventId(subject);
  const ref = extractRef(subject);
  if (ref) {
    // the reference we put in every guest email: it identifies ONE event, even if the same file was uploaded twice
    const one = await sql.query<any>(
      `select g.*, e.id as e_pk from guests g join guest_contacts c on c.guest_pk = g.id join events e on e.id = g.event_pk
        where lower(c.email) = $1 and e.ref_code = $2 and e.status in ('running','closed','approved')`, [fromAddr, ref]);
    if (one.length === 1) return { kind: "ok", guest: one[0], event: await getEvent(sql, one[0].e_pk) };
  }
  const rows = await sql.query<any>(
    `select g.*, e.id as e_pk, e.status as e_status, e.event_id as e_event_id from guests g
       join guest_contacts c on c.guest_pk = g.id join events e on e.id = g.event_pk
      where lower(c.email) = $1 and e.status in ('running','closed','approved') and ($2::text is null or lower(e.event_id) = lower($2))`, [fromAddr, prefix]);
  let cand = rows;
  if (cand.length > 1) {
    const running = cand.filter((r) => r.e_status === "running");
    if (running.length >= 1) cand = running;
  }
  if (cand.length === 1) return { kind: "ok", guest: cand[0], event: await getEvent(sql, cand[0].e_pk) };
  if (cand.length > 1) return { kind: "none", eventPk: null, reason: `ambiguous: this address matches ${cand.length} guest records in running or finished events (O16)`, replyKind: "ambiguous", candidates: cand.map((c: any) => ({ eventPk: c.e_pk, guestPk: c.id })) };
  let eventPk: string | null = null;
  if (prefix) {
    const e = await sql.query<any>("select id from events where lower(event_id) = lower($1) and status in ('running','closed','approved') order by created_at desc limit 1", [prefix]);
    eventPk = e[0]?.id ?? null;
  }
  return { kind: "none", eventPk, reason: "reply from an address that is not in the guest list of the matching event (O12)", replyKind: "unmatched" };
}

const sameDiet = (a: Person[], b: Person[]) => JSON.stringify(a.map((p) => [p.diet, (p.allergy ?? "").toLowerCase()])) === JSON.stringify(b.map((p) => [p.diet, (p.allergy ?? "").toLowerCase()]));

export interface ProcessDeps { sql: Sql; reader: Reader }

/** Process ONE stored inbound reply. Safe to call twice (second call does nothing). */
export async function processInbound(deps: ProcessDeps, replyId: string, opts: { guestPk?: string } = {}): Promise<string> {
  const { sql, reader } = deps;
  const [rep] = await sql.query<any>("select * from inbound_replies where id = $1", [replyId]);
  if (!rep || rep.processed) return "already_processed";

  // ---- rules first (no AI): bounce / auto-reply / matching
  const mailKind = classifyMail(rep.from_address, rep.subject, rep.body);
  let m: Match;
  if (opts.guestPk) {
    // dry_run Simulate: the form already names the exact guest, so no address matching is needed (and none can be ambiguous)
    const [g] = await sql.query<any>("select * from guests where id = $1", [opts.guestPk]);
    m = g ? { kind: "ok", guest: g, event: await getEvent(sql, g.event_pk) } : { kind: "none", eventPk: null, reason: "unknown guest", replyKind: "unmatched" };
  } else m = await matchReply(sql, rep.from_address, rep.subject, rep.thread_id ?? null);
  if (mailKind !== "normal") {
    let evPk: string | null = m.kind === "ok" ? m.event.id : m.eventPk;
    let guestPk: string | null = m.kind === "ok" ? m.guest.id : null;
    if (!evPk) {
      const pre = extractEventId(rep.subject) ?? /\[([^\]]{1,40})\]/.exec(`${rep.subject}\n${rep.body}`)?.[1]?.trim() ?? null; // bounces carry the tag mid-subject or in the quoted original
      if (pre) evPk = (await sql.query<any>("select id from events where lower(event_id) = lower($1) order by created_at desc limit 1", [pre]))[0]?.id ?? null;
    }
    if (evPk && !guestPk && mailKind === "bounce") {
      const hit = await sql.query<any>("select g.id from guests g join guest_contacts c on c.guest_pk = g.id where g.event_pk = $1 and position(lower(c.email) in lower($2)) > 0 limit 1", [evPk, rep.body]);
      guestPk = hit[0]?.id ?? null;
    }
    await sql.query("update inbound_replies set event_pk = $2, guest_pk = $3 where id = $1", [replyId, evPk, guestPk]);
    if (evPk) await review(sql, evPk, guestPk, replyId, mailKind === "bounce" ? "bounced email" : "auto-reply (not counted)", rep.subject);
    await audit(sql, evPk, "warn", mailKind, `${mailKind} mail logged, never counted (O12).`, { from: rep.from_address });
    await finish(sql, replyId, mailKind, "needs_review");
    return mailKind;
  }
  if (m.kind === "none") {
    await sql.query("update inbound_replies set event_pk = $2 where id = $1", [replyId, m.eventPk]);
    if (m.eventPk) await review(sql, m.eventPk, null, replyId, m.replyKind === "ambiguous" ? "ambiguous reply" : "unknown sender", m.reason);
    // an ambiguous reply could belong to several events: every one of them gets the review item, nothing is guessed
    for (const c of m.candidates ?? []) await review(sql, c.eventPk, c.guestPk, replyId, "ambiguous reply", m.reason);
    await audit(sql, m.eventPk, "warn", m.replyKind, m.reason, { from: rep.from_address, subject: rep.subject });
    await finish(sql, replyId, m.replyKind, "needs_review");
    return m.replyKind;
  }
  const { guest, event } = m;
  await sql.query("update inbound_replies set event_pk = $2, guest_pk = $3 where id = $1", [replyId, event.id, guest.id]);

  // ---- O14: late replies are never counted
  if (event.status !== "running" || new Date(rep.received_at) >= new Date(event.closes_at)) {
    await audit(sql, event.id, "warn", "late_reply", "Reply arrived after the window closed: not counted (O14).", { guest: guest.guest_id });
    await finish(sql, replyId, "late", "late_not_counted");
    return "late";
  }
  // ---- O9: a guest who declined or opted out is never emailed again; the reply is logged and shown
  const dnc = await sql.query("select reason from do_not_contact where guest_pk = $1", [guest.id]);
  if (dnc.length) {
    await review(sql, event.id, guest.id, replyId, "reply after decline/opt-out", "Not read by the AI and not answered. Read it yourself.");
    await audit(sql, event.id, "warn", "after_decline", "Reply from a guest on the do-not-contact list: logged, no email sent (O9).", { guest: guest.guest_id });
    await finish(sql, replyId, "after_decline", "needs_review");
    return "after_decline";
  }

  // ---- AI step (reply text only; no names, no emails)
  const text = cleanReplyText(rep.body);
  const empty: ReaderOutcome = { status: "ok", parsed: { attendance: "unclear", plus_ones: null, people: [], allergy_unclear: false, speaks_for_others: false } };
  const out: ReaderOutcome = text.length === 0 ? empty : await reader.read(text, { eventPk: event.id, replyId });
  if (out.status === "unavailable") {
    await review(sql, event.id, guest.id, replyId, "reader unavailable", out.reason);
    await audit(sql, event.id, "error", "reader_unavailable", out.reason, { guest: guest.guest_id });
    await finish(sql, replyId, null, "needs_review");
    await queueMail(sql, { eventPk: event.id, guestPk: null, kind: "host_notice", to: event.host_email, dryRun: event.email_mode === "dry_run", keySuffix: "reader_unavailable",
      ...T.hostNotice({ eventId: event.event_id, eventName: event.event_name, text: `One or more guest replies could not be read by the AI (${out.reason}). They are in your "needs review" list. Nothing was decided for those guests.` }) });
    return "reader_unavailable";
  }
  return applyParsed(sql, event, guest, rep, out.parsed);
}

async function applyParsed(sql: Sql, event: any, guest: any, rep: any, p: ParsedReply): Promise<string> {
  return sql.tx(async (tx) => {
    const [fresh] = await tx.query<any>("select processed from inbound_replies where id = $1 for update", [rep.id]);
    if (fresh.processed) return "already_processed";
    const [g] = await tx.query<any>("select * from guests where id = $1 for update", [guest.id]);
    const dry = event.email_mode === "dry_run";
    const [contact] = await tx.query<any>("select name, email from guest_contacts where guest_pk = $1", [guest.id]);
    const flag = (reason: string, detail = "") => review(tx, event.id, guest.id, rep.id, reason, detail);

    if (p.speaks_for_others) {
      await flag("reply may cover several guests", "The reply seems to speak for other people. Nothing was counted (O12).");
      await finish(tx, rep.id, "multi", "needs_review", p);
      return "multi";
    }
    const plus = p.plus_ones ?? 0;
    if (p.attendance === "coming" && p.people.length > plus + 1) {
      await flag("inconsistent reading", `Diet details for ${p.people.length} people but ${plus} plus-one(s). Nothing was changed.`);
      await finish(tx, rep.id, null, "needs_review", p);
      return "inconsistent";
    }
    const people: Person[] = Array.from({ length: plus + 1 }, (_, i) => p.people[i] ?? { diet: "not_stated" as const, allergy: null });
    const stopReminders = () => tx.query("update scheduled_actions set done = true, done_at = now() where guest_pk = $1 and type = 'reminder' and not done", [guest.id]);
    if (p.attendance === "coming" && (p.plus_ones ?? 0) > MAX_PLAUSIBLE_PLUS_ONES) {
      await stopReminders(); // they did reply: no reminders any more
      await flag("implausible number of plus-ones", `The reply names ${p.plus_ones} plus-ones (more than ${MAX_PLAUSIBLE_PLUS_ONES}). Nothing was changed and no seat was given. Please check with the guest.`);
      await finish(tx, rep.id, null, "needs_review", p);
      return "implausible";
    }
    const addDnc = (reason: "declined" | "opted_out") => tx.query("insert into do_not_contact (event_pk, guest_pk, reason) values ($1,$2,$3) on conflict do nothing", [event.id, guest.id, reason]);
    let outcome = "no_change";

    if (g.reply_status === "no_reply" || g.reply_status === "unclear") {
      if (p.attendance === "coming") {
        await tx.query("update guests set reply_status='coming', plus_ones=$2, plus_ones_stated=$3, people=$4::jsonb, reply_time=$5 where id=$1", [guest.id, plus, p.plus_ones !== null, JSON.stringify(people), rep.received_at]);
        await stopReminders();
        // Health safety net (code, not AI): an allergy or intolerance must never vanish silently.
        const text = cleanReplyText(rep.body);
        const mentions = /\b(allerg\w*|intoleran\w*|lactose|gluten|dairy|nuts?|peanuts?|shellfish|celiac|coeliac)\b/i.test(text);
        const excerpt = text.replace(/\s+/g, " ").slice(0, 240);
        if (p.allergy_unclear) await flag("allergy unclear", `An allergy was mentioned but not clearly. The guest wrote: "${excerpt}". Please check with the guest. Not guessed.`);
        else if (mentions && !people.some((x) => x.allergy)) await flag("allergy mentioned, not matched", `The guest wrote: "${excerpt}". We could not tell who it applies to. Please check with the guest. Not guessed.`);
        outcome = "coming";
      } else if (p.attendance === "declined" || p.attendance === "opted_out") {
        await tx.query("update guests set reply_status=$2 where id=$1", [guest.id, p.attendance]);
        await addDnc(p.attendance);
        await stopReminders();
        outcome = p.attendance;
      } else {
        await stopReminders(); // they did reply: no reminders any more
        if (g.clarify_sent < MAX_CLARIFY) {
          await tx.query("update guests set reply_status='unclear', clarify_sent = clarify_sent + 1 where id=$1", [guest.id]);
          const mail = T.clarify({ eventId: event.event_id, eventName: event.event_name, guestName: contact.name });
          await queueMail(tx, { eventPk: event.id, guestPk: guest.id, kind: "clarify", to: contact.email, subject: T.withRef(mail.subject, event.ref_code), body: mail.body, dryRun: dry });
          outcome = "clarify_sent";
        } else {
          await tx.query("update guests set reply_status='unclear' where id=$1", [guest.id]);
          outcome = "still_unclear"; // O7: counts as not attending, no second clarification
        }
      }
    } else if (g.reply_status === "coming") {
      // O6: a changed answer is NEVER auto-resolved
      if (p.attendance === "opted_out") { await addDnc("opted_out"); await flag("guest asked to be left alone after confirming", "No more emails will be sent. Their seat is kept until you decide."); outcome = "opt_out_after_coming"; }
      else if (p.attendance === "declined") { await flag("changed answer: now declined", "Earlier recorded state kept until you decide."); outcome = "changed"; }
      else if (p.attendance === "coming" && (p.plus_ones !== null && p.plus_ones !== g.plus_ones || (p.people.length > 0 && !sameDiet(people, g.people)))) { await flag("changed answer: plus-ones or diet", `Recorded: ${g.plus_ones} plus-one(s). New reply says ${plus}. Earlier state kept.`); outcome = "changed"; }
    }
    await finish(tx, rep.id, null, outcome, p);
    await audit(tx, event.id, "info", "reply_applied", `${guest.guest_id}: ${outcome}`, { replyId: rep.id });
    await applyAllocation(tx, event, false);
    return outcome;
  });
}
