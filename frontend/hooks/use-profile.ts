"use client";

import { create } from "zustand";

import { EMPTY_SAVED, parseSaved, type Profile, type ProfileFields, type SavedProfile } from "@/lib/review";

const STORAGE_KEY = "argus.profile";
/** Everything this app keeps in the browser starts with this ("/?fresh=1" clears it all). */
const STORAGE_PREFIX = "argus.";

type ProfileState = SavedProfile & {
  /** The saved choice has been read (false during the first render, so the app does not flash). */
  restored: boolean;
  /** The roles from GET /profiles, once loaded. */
  profiles: Profile[] | null;
  loadError: boolean;
  /** Read the saved choice. With `fresh`, forget everything Argus saved in this browser first. */
  restore: (fresh?: boolean) => void;
  load: () => Promise<void>;
  /** Sign in as a role with its setup answers. */
  choose: (profile: string, fields: ProfileFields) => void;
  /**
   * "Who's using Argus?" is open (the logo, or Switch role). Still signed in, with every
   * answer kept: a refresh goes back to the app, and only Sign out forgets.
   */
  choosing: boolean;
  chooseRole: () => void;
  /** Forget the role and every answer, and go back to the sign-in page. */
  signOut: () => void;
  /** The setup screen is open for the signed-in role ("Edit setup"). */
  editing: boolean;
  editSetup: () => void;
  /** Close the setup screen without saving ("Skip for now" while editing). */
  stopEditing: () => void;
};

function save(state: SavedProfile) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Private windows and blocked storage: the sign-in lasts until the page reloads.
  }
}

/**
 * Who is using Argus. A demo sign-in: no account, nothing leaves this computer. The
 * answers (region, phone numbers) are kept in this browser and sent only to the local
 * Argus service, to fill in review cards.
 */
export const useProfile = create<ProfileState>((set, get) => ({
  ...EMPTY_SAVED,
  restored: false,
  profiles: null,
  loadError: false,

  restore: (fresh = false) => {
    let saved = EMPTY_SAVED;
    try {
      if (fresh) {
        for (const key of Object.keys(window.localStorage)) {
          if (key.startsWith(STORAGE_PREFIX)) window.localStorage.removeItem(key);
        }
      }
      saved = parseSaved(window.localStorage.getItem(STORAGE_KEY));
    } catch {
      // Storage unavailable: start signed out.
    }
    set({ ...saved, restored: true });
  },

  load: async () => {
    set({ loadError: false });
    try {
      const res = await fetch("/api/pipeline/profiles");
      const payload = res.ok ? await res.json() : null;
      if (!Array.isArray(payload?.profiles)) throw new Error("no profiles");
      set({ profiles: payload.profiles });
    } catch {
      set({ loadError: true });
    }
  },

  choose: (profile, fields) => {
    const next = { active: profile, fields: { ...get().fields, [profile]: fields } };
    set({ ...next, editing: false, choosing: false });
    save(next);
  },

  choosing: false,
  chooseRole: () => set({ choosing: true, editing: false }),

  signOut: () => {
    set({ ...EMPTY_SAVED, editing: false, choosing: false });
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Storage unavailable: nothing was kept.
    }
  },

  editing: false,
  editSetup: () => set({ editing: true, choosing: false }),
  stopEditing: () => set({ editing: false, choosing: false }),
}));

/** The answers that pick the site and frequency list (SITE_FIELDS in pipeline/lookup.py). */
export const SITE_FIELDS = ["site_type", "region"] as const;

/** Only the site answers, filled in: what the live requests send. Phone numbers stay out of it. */
export function siteAnswers(fields: ProfileFields | undefined = currentProfile()?.fields): ProfileFields {
  return Object.fromEntries(
    SITE_FIELDS.flatMap((key) => (fields?.[key]?.trim() ? [[key, fields[key].trim()]] : [])),
  );
}

/** The signed-in role's id and answers, for requests to the Argus service. */
export function currentProfile(): { id: string; fields: ProfileFields } | null {
  const { active, fields } = useProfile.getState();
  return active ? { id: active, fields: fields[active] ?? {} } : null;
}
