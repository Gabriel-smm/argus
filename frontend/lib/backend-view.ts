/**
 * Types and plain helpers for the reliability assessment on the Reliability page
 * (components/data-page.tsx). The data comes from GET /model-health:
 * data/context/model_reliability.json and radios.json (built by
 * scripts/build_classifier_reliability.py from Gabriel's classifier files) and
 * data/context/known_issues.json. Tested in backend-view.test.ts.
 */
import type { RadioStatus, ReliabilityTier } from "./report-types";

export type LabScore = {
  clean_windows: number;
  clean_accuracy: number;
  stress_windows: number;
  stress_accuracy: number;
};

/** One class at one place the model never trained on. */
export type PlaceResult = {
  place: string;
  class: string;
  label: string;
  detections: number;
  lab_only: number;
  with_other_places: number;
};

export type ClassEntry = {
  name: string;
  tier: ReliabilityTier;
  note: string;
  lab: LabScore | null;
  most_confused_with: { label: string; count: number; of: number } | null;
  places: PlaceResult[];
  training_rate_hz: { min: number; max: number };
  datasets: string[];
};

export type Source = {
  id: string;
  name: string;
  what: string;
  real_or_simulated: "real" | "simulated" | "both";
  recorded_by: string;
  licence: string;
  open_licence: boolean;
  note?: string;
};

export type IssueStatus = "open" | "in_progress" | "fixed";
export type KnownIssue = { id: string; title: string; detail: string; fix: string; status: IssueStatus };
export type Radio = { id: string; name: string; sample_rate_hz: number };

export type ModelHealth = {
  reliability: {
    model: { name: string; path: string; trained_on: string; threshold: number; classes: string[]; radio: Radio };
    headline: {
      lab_clean_accuracy: number;
      lab_stress_accuracy: number;
      room_detections: number;
      places: string;
      date: string;
    };
    tier_rule: string;
    classes: Record<string, ClassEntry>;
    unknown: string;
    datasets: Source[];
    previous_model: {
      name: string;
      model: string | null;
      window_accuracy: number | null;
      test_windows: number | null;
      created: string | null;
      note: string;
    } | null;
  };
  radios: {
    radios: Radio[];
    rule: string;
    compatibility: Record<string, Record<string, { status: RadioStatus; reason: string }>>;
  };
  known_issues: { source: string; issues: KnownIssue[] } | null;
};

/** "98.4%", "100%"; a dash for a missing value. */
export function percent(value: number | null | undefined): string {
  if (typeof value !== "number") return "–";
  const text = (value * 100).toFixed(1);
  return `${text.endsWith(".0") ? text.slice(0, -2) : text}%`;
}

/** Results under this are marked on the charts. */
export const WEAK_BELOW = 0.6;

export type LabBar = { id: string; name: string; score: number; clean: number; samples: number };
/** Per class, in the lab with noise added: weakest first. Classes without a test are left out. */
export function labBars(classes: Record<string, ClassEntry>): LabBar[] {
  return Object.entries(classes)
    .flatMap(([id, { name, lab }]) =>
      lab ? [{ id, name, score: lab.stress_accuracy, clean: lab.clean_accuracy, samples: lab.stress_windows }] : [],
    )
    .sort((a, b) => a.score - b.score || a.name.localeCompare(b.name));
}

export type PlaceGroup = { id: string; name: string; places: PlaceResult[] };
/** Results at places the model never trained on, by class: the class with the weakest place first. */
export function placeGroups(classes: Record<string, ClassEntry>): { tested: PlaceGroup[]; untested: { id: string; name: string }[] } {
  const groups = Object.entries(classes).map(([id, entry]) => ({
    id,
    name: entry.name,
    places: [...entry.places].sort((a, b) => a.with_other_places - b.with_other_places),
  }));
  return {
    tested: groups
      .filter((group) => group.places.length > 0)
      .sort((a, b) => a.places[0].with_other_places - b.places[0].with_other_places),
    untested: groups.filter((group) => group.places.length === 0).map(({ id, name }) => ({ id, name })),
  };
}

export type MixUp = { id: string; name: string; takenFor: { id: string; name: string }; count: number; of: number; share: number };
/** What each class is most often taken for, in the lab with noise added: most often first. */
export function mixUps(classes: Record<string, ClassEntry>): MixUp[] {
  return Object.entries(classes)
    .flatMap(([id, { name, most_confused_with: other }]) =>
      other && other.of > 0
        ? [{
            id,
            name,
            takenFor: { id: other.label, name: classes[other.label]?.name ?? other.label },
            count: other.count,
            of: other.of,
            share: other.count / other.of,
          }]
        : [],
    )
    .sort((a, b) => b.share - a.share);
}

const csvCell = (value: string | number) => {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** The per-class table as CSV, one row per class, for the "Download table" button. */
export function reliabilityCsv(data: ModelHealth): string {
  const header = [
    "class",
    "name",
    "tier",
    "lab_clean_accuracy",
    "lab_clean_windows",
    "lab_stress_accuracy",
    "lab_stress_windows",
    "new_places",
    "most_confused_with",
  ];
  const rows = Object.entries(data.reliability.classes).map(([id, entry]) => [
    id,
    entry.name,
    entry.tier,
    entry.lab ? entry.lab.clean_accuracy : "",
    entry.lab ? entry.lab.clean_windows : "",
    entry.lab ? entry.lab.stress_accuracy : "",
    entry.lab ? entry.lab.stress_windows : "",
    entry.places.map((place) => `${place.place} ${percent(place.with_other_places)} (${place.detections})`).join("; "),
    entry.most_confused_with ? `${entry.most_confused_with.label} (${entry.most_confused_with.count} of ${entry.most_confused_with.of})` : "",
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n") + "\n";
}
