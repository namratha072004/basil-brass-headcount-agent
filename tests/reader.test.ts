import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "../src/lib/db";
import { createGeminiReader, readerPrompt } from "../src/lib/reader/gemini";
import { cleanReplyText } from "../src/lib/engine/replies";
import { guardAllowsCall, spend } from "../src/lib/cost";

const okBodyI = (obj: unknown) => JSON.stringify({ steps: [{ type: "user_input" }, { type: "model_output", content: [{ text: JSON.stringify(obj) }] }], usage: { total_input_tokens: 700, total_output_tokens: 80 } });
const okBody = (obj: unknown, inT = 700, outT = 80) => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }], usageMetadata: { promptTokenCount: inT, candidatesTokenCount: outT } });
const good = { attendance: "coming", plus_ones: 1, people: [{ diet: "jain", allergy: null }], allergy_unclear: false, speaks_for_others: false };
const fakeFetch = (responses: Array<{ status: number; body: string }>, seen: any[] = []) => (async (_u: any, init: any) => { seen.push(JSON.parse(init.body)); const r = responses.shift() ?? { status: 500, body: "x" }; return { ok: r.status < 300, status: r.status, text: async () => r.body } as any; }) as typeof fetch;

describe("Reply Reader (Gemini wrapper, fake HTTP: the real API was NOT called)", () => {
  beforeEach(() => { process.env.GEMINI_API = "generate"; });
  afterEach(() => { delete process.env.GEMINI_API; });
  it("sends only the reply text (no names/emails), temperature 0, the versioned prompt; logs tokens and cost", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const sql = await createTestDb(); const seen: any[] = [];
    const out = await createGeminiReader(sql, fakeFetch([{ status: 200, body: okBody(good) }], seen)).read("will bring my wife, both Jain");
    expect(out.status).toBe("ok");
    expect(seen[0].generationConfig.temperature).toBe(0);
    expect(JSON.stringify(seen[0])).toContain("will bring my wife");
    expect(seen[0].systemInstruction.parts[0].text).toBe(readerPrompt());
    const s = await spend(sql);
    expect(s.calls).toBe(1);
    expect(s.today).toBeGreaterThan(0);
  });
  it("retries transient errors at most 3 times, then reports unavailable (never decides)", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const sql = await createTestDb();
    const out = await createGeminiReader(sql, fakeFetch([{ status: 503, body: "busy" }, { status: 503, body: "busy" }, { status: 503, body: "busy" }, { status: 200, body: okBody(good) }])).read("yes");
    expect(out).toMatchObject({ status: "unavailable" });
    expect((await spend(sql)).calls).toBe(3);
  }, 20000);
  it("permanent error (bad key) aborts at once", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const sql = await createTestDb();
    const out = await createGeminiReader(sql, fakeFetch([{ status: 403, body: "bad key" }])).read("yes");
    expect(out.status).toBe("unavailable");
    expect((await spend(sql)).calls).toBe(1);
  });
  it("invalid JSON from the model is retried then unavailable, never guessed", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const sql = await createTestDb();
    const bad = { status: 200, body: okBody({ attendance: "definitely" }) };
    const out = await createGeminiReader(sql, fakeFetch([bad, bad, bad])).read("yes");
    expect(out.status).toBe("unavailable");
  }, 20000);
  it("missing key => unavailable with a clear reason; cost kill switch stops calls", async () => {
    delete process.env.GEMINI_API_KEY;
    const sql = await createTestDb();
    expect(await createGeminiReader(sql).read("yes")).toMatchObject({ status: "unavailable", reason: expect.stringContaining("GEMINI_API_KEY") });
    process.env.GEMINI_API_KEY = "k"; process.env.COST_KILL_INR_PER_DAY = "1";
    await sql.query("insert into llm_calls (model, cost_inr) values ('m', 5)");
    expect((await guardAllowsCall(sql)).ok).toBe(false);
    expect(await createGeminiReader(sql).read("yes")).toMatchObject({ status: "unavailable", reason: expect.stringContaining("kill switch") });
    delete process.env.COST_KILL_INR_PER_DAY;
  });
});

describe("Reply Reader, Interactions API shape (default; fake HTTP)", () => {
  it("sends the key header + Api-Revision, system_instruction, reply-only input; reads steps/model_output and usage", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const sql = await createTestDb(); const seen: any[] = []; const heads: any[] = [];
    const f = (async (_u: any, init: any) => { seen.push(JSON.parse(init.body)); heads.push(init.headers); return { ok: true, status: 200, text: async () => okBodyI(good) } as any; }) as typeof fetch;
    const out = await createGeminiReader(sql, f).read("will bring my wife");
    expect(out.status).toBe("ok");
    expect(heads[0]["x-goog-api-key"]).toBe("test-key");
    expect(heads[0]["Api-Revision"]).toBe("2026-05-20");
    expect(seen[0].input).toContain("will bring my wife");
    expect(seen[0].system_instruction).toBe(readerPrompt());
    expect((await spend(sql)).in_tokens).toBe(700);
  });
  it("if Interactions rejects temperature (400), it retries without it instead of failing", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const sql = await createTestDb(); const seen: any[] = [];
    const out = await createGeminiReader(sql, fakeFetch([{ status: 400, body: '{"error":{"message":"Unknown field generation_config.temperature"}}' }, { status: 200, body: okBodyI(good) }], seen)).read("yes");
    expect(out.status).toBe("ok");
    expect(seen[0].generation_config).toBeTruthy();
    expect(seen[1].generation_config).toBeUndefined();
  });
});

describe("pre-processing before the LLM", () => {
  it("drops quoted history and caps length", () => {
    const t = cleanReplyText("Yes I will come\n\nOn Tue, 1 Dec 2026 at 10:00, Host wrote:\n> Are you coming?\n> Reply please");
    expect(t).toBe("Yes I will come");
    expect(cleanReplyText("x".repeat(5000)).length).toBe(2000);
  });
});

describe("Reply Reader never hangs the page", () => {
  beforeEach(() => { process.env.GEMINI_API = "generate"; process.env.GEMINI_API_KEY = "test-key"; process.env.READER_TIMEOUT_MS = "60"; process.env.READER_DEADLINE_MS = "400"; });
  afterEach(() => { delete process.env.GEMINI_API; delete process.env.READER_TIMEOUT_MS; delete process.env.READER_DEADLINE_MS; });
  it("a Gemini call that never answers is cut off and the reply is handed back as unavailable (host review), quickly", async () => {
    const sql = await createTestDb();
    const hang = (async (_u: any, init: any) => new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(new Error("aborted"))))) as any;
    const t = Date.now();
    const out = await createGeminiReader(sql, hang).read("yes, will come");
    expect(out.status).toBe("unavailable");
    expect(Date.now() - t).toBeLessThan(3000);
  });
});
