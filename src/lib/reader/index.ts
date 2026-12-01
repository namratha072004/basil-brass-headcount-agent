import type { Sql } from "../db/sql";
import { createGeminiReader } from "./gemini";
import { mockReader } from "./mock";
import type { Reader } from "./types";

export const readerProvider = () => (process.env.READER_PROVIDER || "gemini").toLowerCase();
export function getReader(sql: Sql): Reader {
  if (readerProvider() === "mock") return mockReader; // TEST ONLY; dashboard shows a banner
  return createGeminiReader(sql);
}
