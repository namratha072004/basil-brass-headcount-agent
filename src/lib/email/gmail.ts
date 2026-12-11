// LIVE adapter: Gmail API with OAuth (Mihir: OAuth for write access, not raw keys).
// STATUS: written from the public Gmail REST shape but NEVER run against a real mailbox (no OAuth keys exist yet).
// Quotas read on 2026-12-01: messages.send = 100 units; per-user limit 6,000 units/min (~60 sends/min).
// OAuth scopes needed (to verify in Google docs before enabling): gmail.send, and gmail.readonly or gmail.modify to read replies.
import type { EmailAdapter, InboundMail, OutboundMail, SendResult } from "./adapter";

// Every Google call is cut off after 15 s so a stalled connection can never freeze an upload or a tick; a send that times out is retried by the next tick.
const tfetch = (url: string, init: RequestInit = {}) => fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });

const clientId = () => process.env.GOOGLE_CLIENT_ID || process.env.GMAIL_CLIENT_ID;
const clientSecret = () => process.env.GOOGLE_CLIENT_SECRET || process.env.GMAIL_CLIENT_SECRET;
const need = ["GMAIL_REFRESH_TOKEN", "GMAIL_SENDER_ADDRESS"] as const;

export function liveConfigProblems(): string[] {
  const missing = need.filter((k) => !process.env[k]).map((k) => `${k} is not set`);
  if (!clientId()) missing.unshift("GOOGLE_CLIENT_ID is not set");
  if (!clientSecret()) missing.unshift("GOOGLE_CLIENT_SECRET is not set");
  return missing;
}

let cached: { token: string; exp: number } | null = null;
async function accessToken(): Promise<string> {
  if (cached && cached.exp > Date.now() + 30_000) return cached.token;
  const r = await tfetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId()!,
      client_secret: clientSecret()!,
      refresh_token: process.env.GMAIL_REFRESH_TOKEN!,
      grant_type: "refresh_token",
    }),
  });
  if (!r.ok) throw Object.assign(new Error(`Gmail OAuth refresh failed (${r.status}): re-authorise and update GMAIL_REFRESH_TOKEN`), { permanent: true });
  const j = (await r.json()) as { access_token: string; expires_in: number };
  cached = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return cached.token;
}

const b64url = (s: string) => Buffer.from(s, "utf8").toString("base64url");
const header = (s: string) => (/[^\x20-\x7e]/.test(s) ? `=?UTF-8?B?${Buffer.from(s, "utf8").toString("base64")}?=` : s);

export function createGmailAdapter(): EmailAdapter {
  const problems = liveConfigProblems();
  if (problems.length) throw new Error(`EMAIL_MODE=live but: ${problems.join("; ")}. Keep EMAIL_MODE=dry_run until the Gmail OAuth keys exist.`);
  return {
    mode: "live",
    async send(mail: OutboundMail): Promise<SendResult> {
      try {
        const raw = [
          `From: ${process.env.GMAIL_SENDER_ADDRESS}`,
          `To: ${mail.to}`,
          `Subject: ${header(mail.subject)}`,
          "MIME-Version: 1.0",
          "Content-Type: text/plain; charset=UTF-8",
          "",
          mail.body,
        ].join("\r\n");
        const r = await tfetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
          method: "POST",
          headers: { authorization: `Bearer ${await accessToken()}`, "content-type": "application/json" },
          body: JSON.stringify({ raw: b64url(raw) }),
        });
        if (r.ok) { const j = (await r.json()) as { id?: string; threadId?: string }; return { ok: true, providerId: j.id, threadId: j.threadId }; }
        const text = await r.text();
        // 401/403 (auth, not rate limit) and 400 are permanent; 429/5xx and "rate limit" 403 are transient
        const transient = r.status === 429 || r.status >= 500 || /rate limit/i.test(text);
        return { ok: false, error: `Gmail send ${r.status}: ${text.slice(0, 200)}`, permanent: !transient };
      } catch (e: any) {
        return { ok: false, error: String(e?.message ?? e), permanent: !!e?.permanent };
      }
    },
    async fetchInbound(): Promise<InboundMail[]> {
      const auth = { authorization: `Bearer ${await accessToken()}` };
      const list = await tfetch("https://gmail.googleapis.com/gmail/v1/users/me/messages?q=" + encodeURIComponent("in:inbox is:unread newer_than:2d") + "&maxResults=25", { headers: auth });
      if (!list.ok) throw new Error(`Gmail list failed (${list.status})`);
      const ids = ((await list.json()) as { messages?: { id: string }[] }).messages ?? [];
      const out: InboundMail[] = [];
      for (const { id } of ids) {
        // PRIVACY: look at the Subject first and touch ONLY mail carrying an [EV-xx] style tag. Everything else in the mailbox is left alone (not read, not stored, not marked read).
        const meta = await tfetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From`, { headers: auth });
        if (!meta.ok) continue;
        const mh = ((await meta.json()) as any).payload?.headers ?? [];
        const hv = (n: string) => mh.find((x: any) => x.name?.toLowerCase() === n)?.value ?? "";
        const subj = hv("subject");
        if (!/\[[^\]]{1,40}\]/.test(subj)) continue;
        // our own outgoing mail (host or a guest equal to the sender) also lands in this inbox: skip it unless it is a genuine reply (Re:)
        if (hv("from").toLowerCase().includes(String(process.env.GMAIL_SENDER_ADDRESS).toLowerCase()) && !/^\s*(re|fwd?)\s*:/i.test(subj)) continue;
        const m = await tfetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=full`, { headers: auth });
        if (!m.ok) continue;
        const j = (await m.json()) as any;
        const h = (n: string) => (j.payload?.headers ?? []).find((x: any) => x.name?.toLowerCase() === n)?.value ?? "";
        const parts: any[] = j.payload?.parts ? j.payload.parts : [j.payload];
        const textPart = parts.find((p) => p?.mimeType === "text/plain") ?? parts[0];
        const data = textPart?.body?.data ? Buffer.from(textPart.body.data, "base64url").toString("utf8") : "";
        out.push({ messageId: String(j.id), from: h("from"), subject: h("subject"), body: data, receivedAt: new Date(Number(j.internalDate) || Date.now()), threadId: j.threadId ? String(j.threadId) : null, inReplyTo: h("in-reply-to") || null });
        // mark as read so it is not fetched again (idempotency also enforced by inbound_replies.message_id unique)
        await tfetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}/modify`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ removeLabelIds: ["UNREAD"] }) });
      }
      return out;
    },
  };
}
