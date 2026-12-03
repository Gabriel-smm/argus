/**
 * The Direction tab's top-down map: metres east and north of you, north up. Pure, tested
 * in direction-map.test.ts. The data is Juan Maddela's simulation (GET /direction).
 */
import type { DirectionSummary, SensorRow } from "./direction";

export type Point = { east_m: number; north_m: number };

/** Range rings on the map, metres. */
export const RINGS_M = [300, 1000] as const;
/** The map always shows the 1 km ring, and never zooms out past this. */
export const MIN_EXTENT_M = 1200;
export const MAX_EXTENT_M = 5000;

/** Map metres to drawing coordinates: x east, y down (so north is up). */
export const toSvg = (point: Point) => ({ x: point.east_m, y: -point.north_m });

/** The end of a line of bearing: `length` metres from `from` along a compass bearing (degrees clockwise from north). */
export function bearingEnd(from: Point, bearingDeg: number, length: number): Point {
  const rad = (bearingDeg * Math.PI) / 180;
  return { east_m: from.east_m + Math.sin(rad) * length, north_m: from.north_m + Math.cos(rad) * length };
}

/** Half the map's width in metres: enough for the squad, every drone, pilot and its uncertainty, in round steps. */
export function mapExtent(summary: DirectionSummary | null): number {
  if (!summary?.available) return MIN_EXTENT_M;
  const reach: number[] = [];
  const far = (point: Point | null | undefined, plus = 0) => {
    if (point) reach.push(Math.hypot(point.east_m, point.north_m) + plus);
  };
  for (const member of summary.squad ?? []) far(member.east_m !== undefined ? (member as Point) : null);
  for (const threat of summary.threats) {
    far(threat.position, Math.min(threat.ellipse?.a ?? 0, 800));
    far(threat.pilot ?? null);
  }
  const needed = Math.max(MIN_EXTENT_M, ...reach.map((value) => value * 1.1));
  const step = needed <= 2000 ? 200 : 500;
  return Math.min(MAX_EXTENT_M, Math.ceil(needed / step) * step);
}

/** What the page shows: waiting for the first answer, the simulation off, or the map. */
export function pageState(summary: DirectionSummary | null): "loading" | "off" | "on" {
  if (summary === null) return "loading";
  return summary.available ? "on" : "off";
}

/** The sensor list's kit name, as the i18n key suffix. */
export function sensorKit(kit: string): "backpack" | "wearable" | "handheld" | "array" {
  const text = kit.toLowerCase();
  if (text.includes("array") || text.includes("argus")) return "array";
  if (text.includes("backpack")) return "backpack";
  if (text.includes("handheld") || text.includes("direction finder")) return "handheld";
  return "wearable";
}

/** What a sensor gives, as the i18n key suffix. */
export function sensorProvides(provides: string): "bearing" | "presence" | "decoded" {
  const text = provides.toLowerCase();
  if (text.includes("decoded")) return "decoded";
  if (text.includes("bearing")) return "bearing";
  return "presence";
}

/** Status as shown: connected, "last heard N s ago" (stale), or offline. */
export function sensorStatus(row: Pick<SensorRow, "status" | "last_heard_s">): { key: "connected" | "lastHeard" | "offline"; seconds: number } {
  const seconds = Math.round(row.last_heard_s ?? 0);
  if (row.status === "connected") return { key: "connected", seconds };
  if (row.status === "stale") return { key: "lastHeard", seconds };
  return { key: "offline", seconds };
}

/** Signal bars (0 to 4) from the strongest drone report a sensor sent: -95 dBm is one bar, -50 dBm four. */
export function signalBars(dbm: number | null): number {
  if (dbm === null) return 0;
  return Math.max(1, Math.min(4, Math.round(1 + ((dbm + 95) / 45) * 3)));
}

/** Radians (direction-sim's ellipse `rot`, already for north-up drawing) to SVG degrees. */
export const rotDegrees = (rot: number) => (rot * 180) / Math.PI;
