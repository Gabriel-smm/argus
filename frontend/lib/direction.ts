/**
 * Direction to a drone, from Juan Maddela's squad simulation (GET /direction,
 * pipeline/direction.py). Simulated squad gear with assumed performance, never live data.
 * Types and pure helpers, tested in direction.test.ts.
 */

export type DirectionThreat = {
  band: string;
  protocol: string;
  direction: string;
  direction_short: string | null;
  bearing_deg: number | null;
  distance_text: string;
  distance_band: "near" | "medium" | "far" | "unknown";
  trend: "closer" | "away" | "steady" | "unknown";
  trend_text: string;
  uncertainty_m: number | null;
  how_located: string;
  method: string;
  precision_note?: string;
  position?: { east_m: number; north_m: number };
  actions: { kind: string; text: string; detail?: string }[];
  /** The first step the playbook's distance-band and trend rules pick; null when none applies. */
  first_step: string | null;
  /** The band as a frequency range, for matching an Argus drone row. */
  band_hz: [number, number] | null;
  /** Uncertainty ellipse, metres (2 sigma); `rot` in radians, for north-up drawing. */
  ellipse?: { a: number; b: number; rot: number } | null;
  /** Where the pilot is, when the EW backpack decoded it. */
  pilot?: { east_m: number; north_m: number; distance_text?: string; direction?: string } | null;
  /** Each soldier's latest line of bearing to the drone. */
  bearings?: { callsign: string; from: { east_m: number; north_m: number }; bearing_deg: number; sigma_deg?: number }[];
  /** Who heard it and how, in the simulation's words. */
  sources?: string[];
};

/** A squad member: kit, and position (metres from you) and heading when the simulation gives them. */
export type SquadMember = {
  callsign: string;
  kit: string;
  east_m?: number;
  north_m?: number;
  heading_deg?: number;
};

/** One row of the Direction tab's "Sensors connected" list (direction-sim's per-sensor status). */
export type SensorRow = {
  callsign: string;
  /** backpack | wearable | handheld | array (an Argus 4-antenna backpack) */
  kit: string;
  kit_label?: string | null;
  /** "bearing" | "presence only" | "decoded drone and pilot" */
  provides: string;
  you: boolean;
  status: "connected" | "stale" | "offline";
  last_heard_s: number | null;
  /** Its latest drone report's signal strength, when it heard one in the last 10 s. */
  drone_rssi_dbm: number | null;
  battery_pct: number | null;
  /** Always true in the simulation. */
  emulated: boolean;
};

export type DirectionSummary =
  | { available: false }
  | {
      available: true;
      simulated: true;
      source: string;
      you: SquadMember;
      squad?: SquadMember[];
      threats: DirectionThreat[];
      sensors?: SensorRow[];
    };

/** The simulated threat in the band of any of these frequencies, closest first (the simulation's order). */
export function threatFor(frequencies: readonly (number | null)[], summary: DirectionSummary | null): DirectionThreat | null {
  if (!summary?.available) return null;
  return (
    summary.threats.find((threat) =>
      frequencies.some((hz) => hz !== null && threat.band_hz !== null && hz >= threat.band_hz[0] && hz <= threat.band_hz[1]),
    ) ?? null
  );
}

/** "NE · about 600 m · getting closer". */
export function rowText(threat: DirectionThreat): string {
  return [threat.direction_short ?? (threat.direction !== "unknown" ? threat.direction : null), threat.distance_text, threat.trend_text]
    .filter((part) => part && part !== "unknown")
    .join(" · ");
}

/** How far from the centre of the compass rose each distance band sits (1 = the edge). */
export const RING: Record<DirectionThreat["distance_band"], number | null> = {
  near: 0.3,
  medium: 0.62,
  far: 0.9,
  unknown: null,
};

/** A point on the rose for a bearing (degrees from north, clockwise) and a radius, north up. */
export function compassPoint(bearingDeg: number, radius: number): { x: number; y: number } {
  const rad = (bearingDeg * Math.PI) / 180;
  return { x: Math.sin(rad) * radius, y: -Math.cos(rad) * radius };
}

/** The arrow for a trend: toward you, away from you, or none. */
export const TREND_ARROW: Record<DirectionThreat["trend"], string> = {
  closer: "↘",
  away: "↗",
  steady: "·",
  unknown: "?",
};

/**
 * The guided walk's reading: how the live level changed since the walk started. Stronger
 * means closer; within ±2 dB is noise (people and walls change the level easily).
 */
export function walkReading(startDb: number, nowDb: number): { change: number; verdict: "closer" | "farther" | "same" } {
  const change = Math.round((nowDb - startDb) * 10) / 10;
  return { change, verdict: change > 2 ? "closer" : change < -2 ? "farther" : "same" };
}
