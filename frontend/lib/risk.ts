/**
 * The scan as risk levels (pipeline/risk.py): what the report, its scan log and
 * Package for HQ show. Types and pure helpers, tested in risk.test.ts.
 */
import { translate, translateKind, type Language, type MessageKey } from "./i18n";
import { formatHz } from "./pipeline-trace";

export const LEVELS = ["urgent", "soon", "log", "normal"] as const;
export type Level = (typeof LEVELS)[number];

export type RiskItem = {
  id: string;
  title: string;
  kind: string;
  frequency_hz: number | null;
  range: string | null;
  /** A plain-English line: the playbook's "detected" sentence, or the site check's reason. */
  line: string;
  /** Rough distance from signal strength, "About 8 m" (live radio only; never a direction). */
  distance?: string | null;
};

export type RiskRow = {
  review_id: string;
  level: Level;
  title: string;
  line: string;
  first_step: string;
  /** The closest rough distance in the row, "About 3 m", when the radio measured one. */
  distance?: string | null;
  signals: string[];
  /** The signal whose full review card opens under "Next steps". */
  card_signal: string;
  priority: string;
};

export type LogEvent = { key: string; vars: Record<string, string | number>; signal: number };

export type RiskSummary = {
  levels: { level: Level; count: number }[];
  rows: { urgent: RiskRow[]; soon: RiskRow[] };
  log_group: { count: number; signals: RiskItem[] };
  normal: { count: number; kinds: { kind: string; count: number }[]; signals: RiskItem[] };
  signals: {
    id: string;
    kind: string;
    title: string;
    level: Level;
    frequency_hz: number | null;
    range: string | null;
    distance?: string | null;
  }[];
  tiles: { kind: string; count: number; level: Level; at_level: number }[];
  steps: { detected: number; named: number; cards: number };
  log: LogEvent[];
};

/** Labels for the levels, from the playbook's urgency labels plus "Normal here". */
export const LEVEL_LABEL: Record<Level, MessageKey> = {
  urgent: "review.urgent",
  soon: "review.soon",
  log: "review.log",
  normal: "group.expected",
};

export const countOf = (risk: RiskSummary, level: Level) =>
  risk.levels.find((entry) => entry.level === level)?.count ?? 0;

/** The report's three cards: "none" (no action) joins the levels to log and normal here. */
export const GROUPS = ["urgent", "soon", "none"] as const;
export type Group = (typeof GROUPS)[number];

export const groupCount = (risk: RiskSummary, group: Group) =>
  group === "none" ? countOf(risk, "log") + countOf(risk, "normal") : countOf(risk, group);

/** The card open at first: the most urgent one with a signal in it. */
export const firstGroup = (risk: RiskSummary): Group => GROUPS.find((group) => groupCount(risk, group) > 0) ?? "none";

/** One line of the report's table. */
export type SignalRow = {
  id: string;
  name: string;
  frequency: string;
  distance: string | null;
  /** How many alike signals the line stands for. */
  count: number;
  level: Level;
  /** The explanation, shown once the line is opened. */
  line: string;
  /** The Act now or Check soon entry behind it. */
  action?: RiskRow;
};

export const frequencyText = (item: { frequency_hz: number | null; range?: string | null }) =>
  item.range ?? (item.frequency_hz ? formatHz(item.frequency_hz) : "");

/** pipeline/risk.py puts the frequency in the title ("Possible jamming at 99.66 MHz"); it gets its own column. */
export function splitTitle(title: string): { name: string; frequency: string } {
  const match = /^(.+?) (?:at|across) (\d.*)$/.exec(title);
  return match ? { name: match[1], frequency: match[2] } : { name: title, frequency: "" };
}

export function signalRows(risk: RiskSummary, group: Group, language: Language): SignalRow[] {
  if (group !== "none") {
    return risk.rows[group].map((row) => ({
      id: row.card_signal,
      ...splitTitle(row.title),
      distance: row.distance ?? null,
      count: row.signals.length,
      level: row.level,
      line: row.line,
      action: row,
    }));
  }
  const rows = (items: RiskItem[], level: Level) =>
    items.map((item) => ({
      id: item.id,
      name: translateKind(item.kind, language),
      frequency: frequencyText(item),
      distance: item.distance ?? null,
      count: 1,
      level,
      line: item.line,
    }));
  return [...rows(risk.log_group.signals, "log"), ...rows(risk.normal.signals, "normal")];
}

/** One scan log sentence in the chosen language. Kinds and levels are translated too. */
export function logText(event: LogEvent, language: Language): string {
  const vars: Record<string, string | number> = { ...event.vars };
  if (typeof vars.kind === "string") vars.kind = translateKind(vars.kind, language);
  if (typeof vars.level === "string" && vars.level in LEVEL_LABEL) {
    vars.level = translate(language, LEVEL_LABEL[vars.level as Level]);
  }
  return translate(language, event.key as MessageKey, vars);
}

/** The report's headline, from the levels: what needs doing first. */
export function headline(risk: RiskSummary, language: Language, jammed = false): string {
  const act = countOf(risk, "urgent");
  const soon = countOf(risk, "soon");
  const logged = countOf(risk, "log");
  const form = (n: number) => (n === 1 ? "one" : "other");
  if (jammed) return translate(language, "verdict.jamming");
  if (act) return translate(language, `risk.head.act.${form(act)}`, { n: act });
  if (soon) return translate(language, `risk.head.soon.${form(soon)}`, { n: soon });
  if (logged) return translate(language, `risk.head.log.${form(logged)}`, { n: logged });
  return translate(language, "risk.head.normal");
}
