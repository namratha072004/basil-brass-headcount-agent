# Evals

Table (Input | Expected output | Assertion | Severity) lives in `evals/cases.ts` (stage 6). Harness: `evals/run.ts` (deterministic, runs in CI) and `evals/run-llm.ts` (Reply Reader, needs keys, maker-checker with a second provider). A critical failure is an automatic stop.
