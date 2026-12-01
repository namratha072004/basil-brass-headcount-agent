// Deterministic eval harness: feeds each input to the system, checks the assertion, logs pass/fail, prints a report card.
// Exit code 1 on ANY failure (a critical failure is an automatic stop). Runs in CI.
import { mkdirSync, writeFileSync } from "node:fs";
import { cases } from "./cases";

async function main() {
  const rows: string[] = []; let pass = 0; const failures: string[] = []; let criticalFail = 0;
  for (const c of cases) {
    const t0 = Date.now();
    try { await c.run(); pass++; rows.push(`| ${c.id} | ${c.severity} | PASS | ${c.input} | ${c.expected} | ${c.assertion} |`); console.log(`PASS ${String(c.id).padStart(2)} [${c.severity}] ${c.input} (${Date.now() - t0} ms)`); }
    catch (e: any) { failures.push(`#${c.id} [${c.severity}] ${c.input}: ${e.message}`); if (c.severity === "critical") criticalFail++; rows.push(`| ${c.id} | ${c.severity} | **FAIL** | ${c.input} | ${c.expected} | ${String(e.message).split("\n")[0]} |`); console.log(`FAIL ${String(c.id).padStart(2)} [${c.severity}] ${c.input}\n     ${e.message}`); }
  }
  const sev = (s: string) => `${cases.filter((c) => c.severity === s).length}`;
  const card = `\nREPORT CARD: ${pass}/${cases.length} passed (critical ${sev("critical")}, high ${sev("high")}, low ${sev("low")} cases). Critical failures: ${criticalFail}. Total failures: ${failures.length}.\n`;
  console.log(card); failures.forEach((f) => console.log("  - " + f));
  mkdirSync("evals/out", { recursive: true });
  writeFileSync("evals/out/report.md", `# Deterministic eval report\n${card}\n| # | Severity | Result | Input | Expected | Assertion |\n|---|---|---|---|---|---|\n${rows.join("\n")}\n`);
  process.exit(failures.length ? 1 : 0);
}
main();
