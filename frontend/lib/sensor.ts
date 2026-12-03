/**
 * The sensor bar on the live pages (Overview and RF expert): which radio Argus listens with,
 * its antenna, and whether it is listening. Pure, tested in sensor.test.ts.
 */
import type { ProfileFields } from "./review";
import type { Device, Snapshot } from "./signals";

/** The setup form's "Antenna" answer (user_profiles.json), as a key. Blank means the default. */
export type Antenna = "omni" | "directional" | "array";

export const ANTENNA_DEFAULT: Antenna = "omni";

export function antennaOf(fields: ProfileFields | undefined): Antenna {
  const text = (fields?.antenna ?? "").toLowerCase();
  if (text.includes("array") || text.startsWith("4")) return "array";
  if (text.includes("directional") && !text.includes("omni")) return "directional";
  return ANTENNA_DEFAULT;
}

/** Only a 4-antenna array can say which way a signal comes from; the others give a rough distance. */
export const findsDirection = (antenna: Antenna) => antenna === "array";

export type SensorState = "listening" | "idle" | "replay";

export type SensorBar =
  | { connected: false; state: SensorState }
  | { connected: true; state: SensorState; name: string; rate: string | null; replay: boolean };

/** Sample rate as "20 MS/s". */
export function rateText(hz: number | undefined): string | null {
  if (!hz || hz <= 0) return null;
  const ms = hz / 1e6;
  return `${Number.isInteger(ms) ? ms : ms.toFixed(1)} MS/s`;
}

/**
 * What the bar says. Listening to saved recordings counts as connected ("Replay"); a radio
 * counts when the service found it. Anything else: "No sensor connected · Replay available".
 */
export function sensorBar(snapshot: Pick<Snapshot, "listening" | "source">, device: Device | null): SensorBar {
  const replaying = snapshot.listening && snapshot.source === "replay";
  if (replaying) {
    return { connected: true, state: "replay", name: device?.kind === "replay" ? device.name : "Saved recordings", rate: null, replay: true };
  }
  const state: SensorState = snapshot.listening ? "listening" : "idle";
  if (device?.kind === "radio" && device.connected) {
    return { connected: true, state, name: device.name, rate: rateText(device.sample_rate_hz), replay: false };
  }
  return { connected: false, state };
}

/** The details panel's rows: label key and value, only those the device reported. */
export function deviceDetails(device: Device | null): { key: string; value: string }[] {
  if (!device) return [];
  const rows: { key: string; value: string | null | undefined }[] = [
    { key: "name", value: device.name },
    { key: "serial", value: device.serial },
    { key: "firmware", value: device.firmware },
    { key: "link", value: device.link },
    { key: "rate", value: rateText(device.sample_rate_hz) },
    { key: "gain", value: device.lna_db !== undefined && device.vga_db !== undefined ? `LNA ${device.lna_db} dB · VGA ${device.vga_db} dB` : null },
    { key: "folder", value: device.folder },
    { key: "recordings", value: device.recordings !== undefined ? String(device.recordings) : null },
    { key: "error", value: device.error },
  ];
  return rows.filter((row): row is { key: string; value: string } => Boolean(row.value));
}
