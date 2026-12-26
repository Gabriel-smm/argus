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
};

export type DirectionSummary =
  | { available: false }
  | { available: true; simulated: true; source: string; you: { callsign: string; kit: string }; threats: DirectionThreat[] };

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

/**
 * The guided walk's reading: how the live level changed since the walk started. Stronger
 * means closer; within ±2 dB is noise (people and walls change the level easily).
 */
export function walkReading(startDb: number, nowDb: number): { change: number; verdict: "closer" | "farther" | "same" } {
  const change = Math.round((nowDb - startDb) * 10) / 10;
  return { change, verdict: change > 2 ? "closer" : change < -2 ? "farther" : "same" };
}
