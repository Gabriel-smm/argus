/**
 * "How Argus is thinking" on live data: the seven stages with running counts, a log that only
 * grows, and the signals heard so far, folded from successive GET /live snapshots. Pure, tested
 * in live-thinking.test.ts. No scan or scene: every count and line comes from a live pass.
 *
 * Stages, as running totals since listening started:
 *   listen      band captures (one per stop per pass)
 *   detect      signals found in them
 *   measure     signals whose width was measured
 *   classify    signals the classifier named
 *   check_site  signals checked against the site's known bands
 *   decide      of those, the ones that were not simply expected here
 *   act         alerts raised
 */
import type { LogEvent } from "./risk";
import type { Snapshot } from "./signals";
import { STAGES } from "./pipeline-trace";

/** One line of the log: a translated key with its values (lib/i18n.ts "think.*" or "log.*"). */
export type ThinkingLine = { id: string; key: string; vars: Record<string, string | number>; pass: number };

export type HeardType = { label: string; first_hz: number; count: number };

export type Thinking = {
  /** Running counts, in STAGES order. */
  counts: number[];
  lines: ThinkingLine[];
  /** Signal types heard so far, newest first. */
  heard: HeardType[];
  /** stop name -> updated_at already counted. */
  seen: Record<string, string>;
  alerts: string[];
  startedAt: string | null;
};

export const EMPTY_THINKING: Thinking = {
  counts: STAGES.map(() => 0),
  lines: [],
  heard: [],
  seen: {},
  alerts: [],
  startedAt: null,
};

/** Labels that are not a signal type worth a "first heard" line. */
const NOT_A_TYPE = new Set(["", "unknown", "noise"]);
/** Risk log lines that are re-written every pass, so they never go in a log that only grows. */
const CHANGING = new Set(["log.done", "log.unplaced.one", "log.unplaced.other", "log.start", "log.bursts.one", "log.bursts.other", "log.most"]);
/** Keep the log readable during a long session. */
export const MAX_LINES = 200;

/** "2.437 GHz", "433.9 MHz". */
export function hzText(hz: number): string {
  return hz >= 1e9 ? `${Number((hz / 1e9).toFixed(3))} GHz` : `${Number((hz / 1e6).toFixed(1))} MHz`;
}

const eventId = (event: Pick<LogEvent, "key" | "vars">) => `${event.key}|${JSON.stringify(event.vars)}`;

/**
 * Fold one live snapshot into the picture so far. Only stops with a new `updated_at` count, so
 * polling the same pass twice changes nothing, and lines are only ever added.
 */
export function absorbSnapshot(state: Thinking, snapshot: Pick<Snapshot, "listening" | "started_at" | "passes" | "stops" | "alerts" | "report">): Thinking {
  // A new listening session starts from zero.
  const base = snapshot.started_at && snapshot.started_at !== state.startedAt ? { ...EMPTY_THINKING, startedAt: snapshot.started_at } : state;
  const counts = [...base.counts];
  const lines = [...base.lines];
  const known = new Set(lines.map((line) => line.id));
  const heard = base.heard.map((entry) => ({ ...entry }));
  const seen = { ...base.seen };
  const pass = snapshot.passes;
  const add = (id: string, key: string, vars: Record<string, string | number>) => {
    if (known.has(id)) return;
    known.add(id);
    lines.push({ id, key, vars, pass });
  };

  for (const stop of snapshot.stops) {
    if (!stop.updated_at || seen[stop.name] === stop.updated_at) continue;
    seen[stop.name] = stop.updated_at;
    counts[0] += 1;
    for (const signal of stop.signals) {
      counts[1] += 1;
      if (signal.bandwidth_hz !== null && signal.bandwidth_hz !== undefined) counts[2] += 1;
      const named = !NOT_A_TYPE.has(signal.class);
      if (named) counts[3] += 1;
      if (signal.triage) {
        counts[4] += 1;
        if (signal.triage !== "expected") counts[5] += 1;
      }
      if (named) {
        const entry = heard.find((item) => item.label === signal.class);
        if (entry) entry.count += 1;
        else {
          heard.unshift({ label: signal.class, first_hz: signal.frequency_hz, count: 1 });
          add(`type|${signal.class}`, "think.newType", { label: signal.class, freq: hzText(signal.frequency_hz), stop: stop.name });
        }
      }
    }
  }

  const alerts = [...base.alerts];
  for (const alert of snapshot.alerts) {
    if (alerts.includes(alert.id)) continue;
    alerts.push(alert.id);
    counts[6] += 1;
    add(`alert|${alert.id}`, "think.flagged", { title: alert.title, freq: hzText(alert.frequency_hz) });
  }

  // The risk report's own lines (drone, GPS, jamming, the cautious rule...), once each.
  for (const event of snapshot.report?.risk?.log ?? []) {
    if (CHANGING.has(event.key)) continue;
    add(eventId(event), event.key, event.vars);
  }

  return {
    counts,
    lines: lines.slice(-MAX_LINES),
    heard,
    seen,
    alerts,
    startedAt: base.startedAt ?? snapshot.started_at ?? null,
  };
}
