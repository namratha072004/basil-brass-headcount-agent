// Email adapter interface (O15, docs/decisions/0004). dry_run is the DEFAULT; live is disabled until keys exist.
export interface OutboundMail {
  to: string;
  subject: string;
  body: string;
}
export type SendResult = { ok: true; providerId?: string; threadId?: string } | { ok: false; error: string; permanent: boolean };

export interface InboundMail {
  messageId: string;
  from: string;
  subject: string;
  body: string;
  receivedAt: Date;
  /** the conversation this mail belongs to (Gmail thread id) and the Message-ID it answers: used to match a reply to the invitation it answers */
  threadId?: string | null;
  inReplyTo?: string | null;
}

export interface EmailAdapter {
  mode: "dry_run" | "live";
  send(mail: OutboundMail): Promise<SendResult>;
  /** live only: new mail from the inbox. dry_run has none (replies are typed into the Simulate form). */
  fetchInbound?(): Promise<InboundMail[]>;
}

/** dry_run: nothing leaves the system. The outbox row IS the mail; the Mailbox view shows it. NOT part of the case. */
export const dryRunAdapter: EmailAdapter = {
  mode: "dry_run",
  async send() {
    return { ok: true, providerId: "dry_run" };
  },
};
