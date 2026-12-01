// One-time Gmail OAuth: gets a refresh token for the sender mailbox and appends it to .env (git-ignored).
// Usage: put GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env, then: npx tsx scripts/gmail-token.ts
// STATUS: written from Google's standard installed-app (loopback) OAuth flow; NOT yet run (no OAuth client existed).
import { createServer } from "node:http";
import { appendFileSync, readFileSync } from "node:fs";
import { exec } from "node:child_process";

const env = Object.fromEntries(readFileSync(".env", "utf8").split("\n").filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const id = env.GOOGLE_CLIENT_ID || env.GMAIL_CLIENT_ID, secret = env.GOOGLE_CLIENT_SECRET || env.GMAIL_CLIENT_SECRET;
if (!id || !secret) { console.error("Put GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env first."); process.exit(1); }
const PORT = 53682, redirect = `http://127.0.0.1:${PORT}/callback`;
// gmail.send = send mail; gmail.modify = read replies and mark them read (no delete)
const scope = ["https://www.googleapis.com/auth/gmail.send", "https://www.googleapis.com/auth/gmail.modify"].join(" ");
const url = "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({ client_id: id, redirect_uri: redirect, response_type: "code", scope, access_type: "offline", prompt: "consent" });

const server = createServer(async (req, res) => {
  const u = new URL(req.url!, redirect);
  if (u.pathname !== "/callback") { res.end("waiting"); return; }
  const code = u.searchParams.get("code");
  if (!code) { res.end("No code: " + (u.searchParams.get("error") ?? "unknown")); return; }
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: id, client_secret: secret, redirect_uri: redirect, grant_type: "authorization_code" }) });
  const j: any = await r.json();
  if (!j.refresh_token) { res.end("Google did not return a refresh token: " + JSON.stringify(j).slice(0, 200)); console.error("No refresh token.", j.error ?? ""); process.exit(1); }
  appendFileSync(".env", `\nGMAIL_REFRESH_TOKEN=${j.refresh_token}\n`);
  res.end("Done. You can close this tab. The refresh token was saved to .env (not printed).");
  console.log("Saved GMAIL_REFRESH_TOKEN to .env. Also set GMAIL_SENDER_ADDRESS to the Gmail address you just approved.");
  server.close(); process.exit(0);
});
server.listen(PORT, () => { console.log("Opening the Google consent page. Approve with the Gmail account that should SEND the emails."); exec(`open "${url}"`); });
