/**
 * Tells what a file added in the app is, from its contents. The app takes one kind: a list of
 * the site's known emitters (authorised devices), as JSON or CSV, which the live report then
 * counts as normal. This only labels the file; the Argus service does the real checks
 * (pipeline/uploads.py). Pure, tested in added-files.test.ts.
 */

export type FileRole = "emitters";

export type FileCheck =
  | { ok: true; role: FileRole; count: number }
  | { ok: false; reason: "empty" | "invalid" | "unknown" | "too_big"; message?: string };

// The proxy caps a request at 5 MB once the files are wrapped in JSON.
export const MAX_FILE_BYTES = 2 * 1024 * 1024;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const EMITTER_KEYS = ["low_mhz", "high_mhz", "frequency_mhz"];
const isEmitter = (value: unknown) =>
  isObject(value) && "name" in value && !("center_frequency_hz" in value) && EMITTER_KEYS.some((key) => key in value);

function rowsCheck(rows: unknown[]): FileCheck {
  if (rows.length > 0 && rows.every(isEmitter)) return { ok: true, role: "emitters", count: rows.length };
  return { ok: false, reason: "unknown" };
}

function csvCheck(text: string): FileCheck {
  const lines = text.trim().split(/\r?\n/).filter((line) => line.trim() && !line.trim().startsWith("#"));
  const header = lines[0]?.toLowerCase() ?? "";
  if (header.includes("name") && header.includes("mhz")) {
    return lines.length > 1 ? { ok: true, role: "emitters", count: lines.length - 1 } : { ok: false, reason: "empty" };
  }
  return { ok: false, reason: "unknown" };
}

/** What a file is, from its text. */
export function inspectFile(text: string): FileCheck {
  if (!text.trim()) return { ok: false, reason: "empty" };
  // Anything that does not start like JSON is read as CSV.
  if (!/^[[{]/.test(text.trimStart())) return csvCheck(text);

  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return { ok: false, reason: "invalid", message: error instanceof Error ? error.message : undefined };
  }

  if (Array.isArray(value)) return rowsCheck(value);
  if (isObject(value) && Array.isArray(value.emitters)) return rowsCheck(value.emitters);
  return { ok: false, reason: "unknown" };
}

/** A file added in the app, once read and checked. `text` has MAC addresses and network names hashed. */
export type AddedFile = {
  id: string;
  name: string;
  text: string | null;
  check: FileCheck | null;
  /** Bytes, as chosen. */
  size?: number;
  /** ISO time it was added. */
  addedAt?: string;
  /** How many MAC addresses and network names were replaced by their hash. */
  hashed?: number;
  /** The licence or source the file states, if any. */
  source?: string | null;
};

/** Columns or keys that hold a MAC address or a network name: kept only as a hash. */
export const PRIVATE_KEYS = ["mac", "mac_address", "bssid", "ssid", "network", "network_name"] as const;
const isPrivate = (key: string) => (PRIVATE_KEYS as readonly string[]).includes(key.trim().toLowerCase());
const HASHED = /^sha256:[0-9a-f]{16}$/;

/** "sha256:" and the first 16 hex digits of the value's SHA-256: the same device still matches, the value is gone. */
export async function hashValue(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value.trim().toLowerCase()));
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `sha256:${hex.slice(0, 16)}`;
}

/**
 * Replace every MAC address and network name in a known-device list (JSON or CSV) by its hash,
 * before the list is kept or sent. Already-hashed values stay as they are.
 */
export async function hashPrivate(text: string): Promise<{ text: string; hashed: number }> {
  let hashed = 0;
  const hash = async (value: unknown) => {
    if (typeof value !== "string" || !value.trim() || HASHED.test(value)) return value;
    hashed += 1;
    return hashValue(value);
  };
  if (/^[[{]/.test(text.trimStart())) {
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      return { text, hashed: 0 };
    }
    const rows: unknown[] = Array.isArray(value) ? value : isObject(value) && Array.isArray(value.emitters) ? value.emitters : [];
    for (const row of rows) {
      if (!isObject(row)) continue;
      for (const key of Object.keys(row)) if (isPrivate(key)) row[key] = await hash(row[key]);
    }
    return hashed ? { text: JSON.stringify(value, null, 2), hashed } : { text, hashed };
  }
  const lines = text.split(/\r?\n/);
  const headerAt = lines.findIndex((line) => line.trim() && !line.trim().startsWith("#"));
  if (headerAt < 0) return { text, hashed: 0 };
  const columns = lines[headerAt].split(",").map((cell, index) => (isPrivate(cell) ? index : -1)).filter((index) => index >= 0);
  if (columns.length === 0) return { text, hashed: 0 };
  const out = [...lines];
  for (let index = headerAt + 1; index < lines.length; index += 1) {
    if (!lines[index].trim() || lines[index].trim().startsWith("#")) continue;
    const cells = lines[index].split(",");
    for (const column of columns) if (column < cells.length) cells[column] = String(await hash(cells[column]));
    out[index] = cells.join(",");
  }
  return { text: out.join("\n"), hashed };
}

/** The licence or source a list states: "source"/"licence"/"license" in JSON, or a "# source: ..." line in CSV. */
export function fileSource(text: string): string | null {
  if (/^[[{]/.test(text.trimStart())) {
    try {
      const value: unknown = JSON.parse(text);
      if (!isObject(value)) return null;
      const found = ["licence", "license", "source"].map((key) => value[key]).filter((item) => typeof item === "string" && item.trim());
      return found.length ? found.join(" · ") : null;
    } catch {
      return null;
    }
  }
  const found = text
    .split(/\r?\n/)
    .map((line) => /^#\s*(?:source|licen[cs]e)\s*:\s*(.+)$/i.exec(line.trim())?.[1]?.trim())
    .filter((item): item is string => Boolean(item));
  return found.length ? found.join(" · ") : null;
}

export type DataCheck = { id: "format" | "privacy" | "cellular" | "licence"; ok: boolean | null; key: string; vars?: Record<string, string | number> };

/** The "Your added data" checks for a known-device list (i18n keys under data.check.*). */
export function listChecks(file: AddedFile): DataCheck[] {
  const check = file.check;
  return [
    check === null
      ? { id: "format", ok: null, key: "data.check.checking" }
      : check.ok
        ? { id: "format", ok: true, key: "data.check.formatOk", vars: { n: check.count } }
        : { id: "format", ok: false, key: `files.bad.${check.reason}` },
    file.hashed
      ? { id: "privacy", ok: true, key: "data.check.hashed", vars: { n: file.hashed } }
      : { id: "privacy", ok: true, key: "data.check.noPrivate" },
    { id: "cellular", ok: true, key: "data.check.noIq" },
    file.source
      ? { id: "licence", ok: true, key: "data.check.source", vars: { source: file.source } }
      : { id: "licence", ok: null, key: "data.check.noSource" },
  ];
}

export type Upload = { name: string; text: string };

/** The usable known-emitter lists, as POST /live/start and /live/role take them. */
export function knownEmitters(files: readonly AddedFile[]): Upload[] {
  return files.flatMap((file) => (file.text !== null && file.check?.ok ? [{ name: file.name, text: file.text }] : []));
}

/** Read and check a file in the browser; too-large files are refused before reading. */
export async function readFile(
  file: File,
): Promise<{ text: string | null; check: FileCheck; hashed: number; source: string | null }> {
  if (file.size > MAX_FILE_BYTES) return { text: null, check: { ok: false, reason: "too_big" }, hashed: 0, source: null };
  const raw = await file.text();
  const check = inspectFile(raw);
  const { text, hashed } = check.ok ? await hashPrivate(raw) : { text: raw, hashed: 0 };
  return { text, check, hashed, source: fileSource(raw) };
}
