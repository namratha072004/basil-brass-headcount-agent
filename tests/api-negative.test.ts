import { describe, expect, it } from "vitest";
import { POST as events } from "../src/app/api/events/route";
import { POST as validate } from "../src/app/api/events/validate/route";

const post = (url: string, body: BodyInit | null, headers: Record<string, string>) => new Request(url, { method: "POST", body, headers });

describe("API: a malformed request is a clean 4xx with a reason, never a 500 (an automated tester will try)", () => {
  for (const [name, body, headers] of [
    ["JSON body", "{}", { "content-type": "application/json" }],
    ["empty body with a multipart header", "", { "content-type": "multipart/form-data; boundary=x" }],
    ["no content type", "hello", {}],
  ] as [string, string, Record<string, string>][]) {
    it(`POST /api/events with ${name}`, async () => {
      const res = await events(post("http://x/api/events", body, headers)); const j = await res.json();
      expect(res.status).toBe(415); expect(j.status).toBe("rejected"); expect(j.problems.join(" ")).toMatch(/multipart\/form-data/);
    });
    it(`POST /api/events/validate with ${name}`, async () => {
      const res = await validate(post("http://x/api/events/validate", body, headers)); const j = await res.json();
      expect(res.status).toBe(415); expect(j.valid).toBe(false);
    });
  }
});
