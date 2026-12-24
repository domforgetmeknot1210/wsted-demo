// One cell of the CSV export. Spreadsheets run text that starts with one of these as a formula, so text gets a leading
// apostrophe, which they show as plain text. Numbers stay numbers: every longitude here starts with a minus.
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (typeof v === 'number') return String(v);
  const text = FORMULA_START.test(String(v)) ? `'${String(v)}` : String(v);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
