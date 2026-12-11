// Reply Reader: the ONLY AI step. Gemini via plain HTTP generateContent (docs/decisions/0002).
// STATUS: never run against the live API in this build (no key was available). Isolated in this file because Google's docs
// now call generateContent "legacy" next to the newer Interactions API; if the call breaks, only this file changes.
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Sql } from "../db/sql";
import { RETRY_CAPS } from "../config";
import { costOf, guardAllowsCall, logLlmCall } from "../cost";
import { ParsedReplySchema, type ReadContext, type Reader, type ReaderOutcome } from "./types";

export const PROMPT_VERSION = "reply-reader.v3";
let prompt: string | null = null;
export const readerPrompt = () => (prompt ??= readFileSync(path.join(process.cwd(), "prompts", `${PROMPT_VERSION}.md`), "utf8"));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// A slow or stalled Gemini must never freeze the host's page (found by an external test: one reply hung for over 170 s).
// Each call is cut off after READER_TIMEOUT_MS and the whole read gives up after READER_DEADLINE_MS; the reply then goes to the host review queue.
const num = (v: string | undefined, d: number) => (v && /^\d+$/.test(v) ? Number(v) : d);

export function createGeminiReader(sql: Sql, fetchImpl: typeof fetch = fetch): Reader {
  return {
    name: "gemini",
    async read(replyText: string, ctx: ReadContext = {}): Promise<ReaderOutcome> {
      const key = process.env.GEMINI_API_KEY;
      const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
      if (!key) return { status: "unavailable", reason: "GEMINI_API_KEY is not set" };
      const guard = await guardAllowsCall(sql);
      if (!guard.ok) return { status: "unavailable", reason: guard.reason };

      const perCall = num(process.env.READER_TIMEOUT_MS, 12_000), deadline = Date.now() + num(process.env.READER_DEADLINE_MS, 30_000);
      let lastErr = "unknown error";
      let skipTemperature = false;
      for (let attempt = 1; attempt <= RETRY_CAPS.llm; attempt++) { // every loop is capped
        if (attempt > 1 && Date.now() >= deadline) { lastErr = `${lastErr} (gave up after ${Math.round((num(process.env.READER_DEADLINE_MS, 30_000)) / 1000)} s)`; break; }
        let inTok = 0, outTok = 0;
        try {
          const useGenerate = (process.env.GEMINI_API || "interactions") === "generate";
          // Default: the Interactions API (what Google's docs show today; new "auth" keys are documented there).
          // GEMINI_API=generate switches to the older generateContent call (legacy per Google, still supported).
          const res = await fetchImpl(
            useGenerate ? `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent` : "https://generativelanguage.googleapis.com/v1beta/interactions",
            {
              method: "POST", signal: AbortSignal.timeout(Math.max(1, Math.min(perCall, deadline - Date.now()))),
              headers: { "x-goog-api-key": key, "content-type": "application/json", ...(useGenerate ? {} : { "Api-Revision": "2026-05-20" }) },
              body: JSON.stringify(
                useGenerate
                  ? { systemInstruction: { parts: [{ text: readerPrompt() }] }, contents: [{ role: "user", parts: [{ text: `<reply>\n${replyText}\n</reply>` }] }], generationConfig: { temperature: 0, responseMimeType: "application/json" } }
                  : { model, system_instruction: readerPrompt(), input: `<reply>\n${replyText}\n</reply>`, response_format: { type: "text", mime_type: "application/json" }, ...(skipTemperature ? {} : { generation_config: { temperature: 0 } }) },
              ),
            },
          );
          const raw = await res.text();
          if (!res.ok) {
            lastErr = `Gemini HTTP ${res.status}: ${raw.slice(0, 160)}`;
            await logLlmCall(sql, { eventPk: ctx.eventPk, replyId: ctx.replyId, model, inTok: 0, outTok: 0, ok: false, error: lastErr, attempt });
            // UNCONFIRMED in the docs: whether Interactions accepts temperature. If it is rejected, retry without it.
            if (res.status === 400 && /temperature|generation_config/i.test(raw) && !skipTemperature) { skipTemperature = true; continue; }
            if ([400, 401, 403, 404].includes(res.status)) return { status: "unavailable", reason: lastErr }; // permanent: abort and escalate
            await sleep(500 * 2 ** (attempt - 1));
            continue; // transient (429, 5xx): retry up to the cap
          }
          const j = JSON.parse(raw);
          // usage: generateContent -> usageMetadata; Interactions -> usage.total_*_tokens (field names from docs summary, defensive)
          inTok = j.usageMetadata?.promptTokenCount ?? j.usage?.total_input_tokens ?? 0;
          outTok = useGenerate ? (j.usageMetadata?.candidatesTokenCount ?? 0) + (j.usageMetadata?.thoughtsTokenCount ?? 0) : (j.usage?.total_output_tokens ?? 0) + (j.usage?.total_thought_tokens ?? 0);
          const text: string = useGenerate
            ? j.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? "").join("") ?? ""
            : (j.output_text ?? [...(j.steps ?? [])].reverse().find((st: any) => st?.type === "model_output")?.content?.map((c: any) => c.text ?? "").join("") ?? "");
          const parsed = ParsedReplySchema.safeParse(JSON.parse(text.replace(/^```json\s*|```\s*$/g, "").trim()));
          if (!parsed.success) throw new Error("reader JSON did not match the schema: " + parsed.error.issues[0]?.message);
          await logLlmCall(sql, { eventPk: ctx.eventPk, replyId: ctx.replyId, model, inTok, outTok, ok: true, attempt });
          return { status: "ok", parsed: parsed.data };
        } catch (e: any) {
          lastErr = String(e?.message ?? e);
          await logLlmCall(sql, { eventPk: ctx.eventPk, replyId: ctx.replyId, model, inTok, outTok, ok: false, error: lastErr, attempt });
          await sleep(300 * 2 ** (attempt - 1));
        }
      }
      return { status: "unavailable", reason: `Reply Reader failed after ${RETRY_CAPS.llm} tries: ${lastErr}` }; // goes to host review, never auto-decided
    },
  };
}
