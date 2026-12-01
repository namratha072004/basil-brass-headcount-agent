// CSV with spreadsheet-formula protection: a cell that starts with = + - @ (or a tab/CR) would be run as a formula by Excel.
export const csvSafe = (v: unknown): string => {
  let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
