/** Spreadsheet-safe CSV serialization for user-visible exports. */
export function csvCell(value: unknown): string {
  const raw = String(value ?? "");
  // Prefix spreadsheet formula triggers (including whitespace/control prefixes)
  // so untrusted supporter names and offer titles remain inert text in Excel/Sheets.
  const safe = /^[\t\r\n]/.test(raw) || /^[\s]*[=+\-@]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function toCsv(rows: readonly (readonly unknown[])[]): string {
  return "\uFEFF" + rows.map(row => row.map(csvCell).join(",")).join("\r\n");
}
