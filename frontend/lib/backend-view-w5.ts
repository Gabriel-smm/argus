/**
 * The earlier model's reliability view ("Earlier model (public datasets)" on the Reliability
 * and data page, components/backend-view-w5.tsx), restored from before the signal classifier
 * replaced it. The data comes from GET /model-health?set=w5: data/context/model_reliability_w5.json
 * and radios_w5.json (built by scripts/build_reliability.py from the wave-5 runs) and
 * known_issues_w5.json (Gabriel's data audit). Tested in backend-view-w5.test.ts.
 */
import type { RadioStatus, ReliabilityTier } from "./report-types";
import type { Tone } from "./air-view";

export type RealOrSimulated = "real" | "simulated" | "both";

export type ReliabilityClass = {
  name: string;
  test_recordings: number;
  recall: Record<string, number | null>;
  best_recall: { model: string; recall: number } | null;
  routed_model: string;
  tier_recall: number | null;
  most_confused_with: { class: string; name: string; share: number } | null;
  datasets: string[];
  real_or_simulated: RealOrSimulated;
  recordings: { real: number; synthetic: number };
  training_windows: number;
  training_rate_hz: { min: number | null; max: number | null };
  licences: Record<string, string>;
  tier: ReliabilityTier;
  note: string;
  /** Set when a training dataset has no open licence. */
  licence_warning?: { text: string; datasets: string[]; issues?: Record<string, string> };
};

export type Dataset = {
  real_or_simulated: RealOrSimulated;
  licence: string;
  open_licence: boolean;
  classes: string[];
  issue?: string;
};

export type IssueStatus = "open" | "in_progress" | "fixed";
export type KnownIssue = { id: string; title: string; detail: string; fix: string; status: IssueStatus };

export type Radio = { id: string; name: string; sample_rate_hz: number };

export type ModelHealth = {
  reliability: {
    run: string;
    headline: { model: string; window_accuracy: number | null; test_windows: number | null; created: string | null };
    models: string[];
    classes: Record<string, ReliabilityClass>;
    datasets: Record<string, Dataset>;
  };
  radios: {
    radios: Radio[];
    signal_bandwidth_hz: Record<string, { min: number; max: number; text: string }>;
    compatibility: Record<string, Record<string, { status: RadioStatus; reason: string }>>;
  };
  known_issues: { source: string; issues: KnownIssue[] } | null;
};

export const TIER_TONE: Record<ReliabilityTier, Tone> = { well_tested: "ok", limited: "warn", not_tested: "idle" };
export const RADIO_TONE: Record<RadioStatus, Tone> = { supported: "ok", partial: "warn", not_supported: "bad" };
export const ISSUE_TONE: Record<IssueStatus, Tone> = { open: "warn", in_progress: "idle", fixed: "ok" };

/** Short model names for people: "CNN", "LightGBM", "kNN". */
export function modelShort(model: string): string {
  if (model.startsWith("cnn")) return "CNN";
  if (model.includes("lightgbm")) return "LightGBM";
  if (model.includes("knn")) return "kNN";
  return model;
}

/** 0.9144 → "91.4%"; null → "–". */
export function percent(share: number | null | undefined): string {
  if (typeof share !== "number" || !Number.isFinite(share)) return "–";
  return `${(share * 100).toFixed(1)}%`;
}

const ms = (hz: number) => String(Number((hz / 1e6).toPrecision(4)));

/** The training sample rates as "20 MS/s" or "2–40 MS/s"; "–" when unknown. */
export function msRange(rate: { min: number | null; max: number | null }): string {
  if (rate.min === null || rate.max === null) return "–";
  return rate.min === rate.max ? `${ms(rate.min)} MS/s` : `${ms(rate.min)}–${ms(rate.max)} MS/s`;
}

function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** The reliability table as CSV, one row per signal class, for the "Download table" button. */
export function reliabilityCsv(data: ModelHealth): string {
  const radios = data.radios.radios;
  const header = [
    "class",
    "name",
    "reliability",
    "test_recordings",
    "best_score",
    "best_model",
    "routed_model",
    "routed_model_score",
    "most_confused_with",
    "most_confused_share",
    "trained_rate_min_hz",
    "trained_rate_max_hz",
    ...radios.map((radio) => `works_on_${radio.id}`),
    "real_or_simulated",
    "training_windows",
    "datasets",
    "licence_warning",
  ];
  const rows = Object.entries(data.reliability.classes).map(([id, entry]) => [
    id,
    entry.name,
    entry.tier,
    entry.test_recordings,
    entry.best_recall?.recall ?? null,
    entry.best_recall?.model ?? null,
    entry.routed_model,
    entry.tier_recall,
    entry.most_confused_with?.class ?? null,
    entry.most_confused_with?.share ?? null,
    entry.training_rate_hz.min,
    entry.training_rate_hz.max,
    ...radios.map((radio) => data.radios.compatibility[id]?.[radio.id]?.status ?? null),
    entry.real_or_simulated,
    entry.training_windows,
    entry.datasets.join("; "),
    entry.licence_warning?.text ?? null,
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n") + "\n";
}
