// Tiny SQL interface. Two drivers: pg (Supabase, production) and PGlite (local dev, tests, evals).
// Plain SQL only, so the same queries run on both.
export interface Sql {
  query<T = Record<string, any>>(text: string, params?: unknown[]): Promise<T[]>;
  /** Run several statements without parameters (schema setup). */
  exec(text: string): Promise<void>;
  /** Run fn inside one transaction. Nested calls reuse the same transaction. */
  tx<T>(fn: (tx: Sql) => Promise<T>): Promise<T>;
}
