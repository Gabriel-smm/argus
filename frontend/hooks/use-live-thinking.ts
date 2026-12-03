"use client";

import { create } from "zustand";

import { useLive } from "@/hooks/use-live";
import { absorbSnapshot, EMPTY_THINKING, type Thinking } from "@/lib/live-thinking";

/**
 * "How Argus is thinking", folded from every live snapshot (lib/live-thinking.ts). It follows
 * the live store directly, so the log keeps growing while the section is closed or another
 * page is open.
 */
export const useLiveThinking = create<Thinking>(() => EMPTY_THINKING);

if (typeof window !== "undefined") {
  useLive.subscribe((state, previous) => {
    if (state.snapshot !== previous.snapshot) useLiveThinking.setState((current) => absorbSnapshot(current, state.snapshot));
  });
}
