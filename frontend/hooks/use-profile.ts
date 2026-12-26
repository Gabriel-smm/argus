"use client";

import { create } from "zustand";

import { EMPTY_SAVED, parseSaved, type Profile, type ProfileFields, type SavedProfile } from "@/lib/review";

const STORAGE_KEY = "argus.profile";
/** The one profile everyone uses (data/context/user_profiles.json): what is normal here, who to call. */
export const SITE_PROFILE = "military_site_survey";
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
  /** Open the app. Only the name is kept, in this browser, for the account menu. */
  signUp: (name: string) => void;
  /** Keep the setup answers and close the setup screen. */
  saveSetup: (fields: ProfileFields) => void;
  /** Forget the name and every answer, and go back to the landing page. */
  signOut: () => void;
  /** The setup screen is open ("Edit setup"). */
  editing: boolean;
  editSetup: () => void;
  /** Close the setup screen without saving. */
  stopEditing: () => void;
};

function save(state: SavedProfile) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Private windows and blocked storage: the sign-up lasts until the page reloads.
  }
}

/**
 * Who is using Argus. A demo sign-up: no real account, nothing leaves this computer. The
 * answers (region, phone numbers) are kept in this browser and sent only to the local
 * Argus service, to fill in review cards.
 */
export const useProfile = create<ProfileState>((set, get) => ({
  ...EMPTY_SAVED,
  name: undefined,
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
    // Browsers that saved one of the older roles move to the one profile.
    set({ ...saved, active: saved.active ? SITE_PROFILE : null, restored: true });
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

  signUp: (name) => {
    const next = { active: SITE_PROFILE, fields: get().fields, name };
    set({ ...next, editing: false });
    save(next);
  },

  saveSetup: (fields) => {
    const next = { active: SITE_PROFILE, fields: { ...get().fields, [SITE_PROFILE]: fields }, name: get().name };
    set({ ...next, editing: false });
    save(next);
  },

  signOut: () => {
    set({ ...EMPTY_SAVED, name: undefined, editing: false });
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Storage unavailable: nothing was kept.
    }
  },

  editing: false,
  editSetup: () => set({ editing: true }),
  stopEditing: () => set({ editing: false }),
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
