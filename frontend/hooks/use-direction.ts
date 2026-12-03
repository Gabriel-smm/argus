"use client";

import { useCallback, useEffect, useState } from "react";

import type { DirectionSummary } from "@/lib/direction";

/** How often to read the simulation's picture: it steps once a second. */
export const DIRECTION_POLL_MS = 1500;

/**
 * GET /direction, polled while mounted: Juan Maddela's simulated direction to each drone,
 * or {available: false} when the simulation is not running. `summary` is null until the
 * first answer; `retry` reads it again at once.
 */
export function useDirection(intervalMs = DIRECTION_POLL_MS): { summary: DirectionSummary | null; retry: () => void } {
  const [summary, setSummary] = useState<DirectionSummary | null>(null);
  const [tick, setTick] = useState(0);
  const retry = useCallback(() => {
    setSummary(null);
    setTick((value) => value + 1);
  }, []);

  useEffect(() => {
    let alive = true;
    const read = () =>
      fetch("/api/pipeline/direction", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : { available: false }))
        .then((next: DirectionSummary) => {
          if (alive) setSummary(next);
        })
        .catch(() => {
          if (alive) setSummary({ available: false });
        });
    void read();
    const id = setInterval(() => void read(), intervalMs);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [intervalMs, tick]);

  return { summary, retry };
}
