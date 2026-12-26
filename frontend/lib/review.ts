/**
 * Who is using Argus (data/context/user_profiles.json) and the review card for a flagged
 * signal (pipeline/review.py). Types and small pure helpers, tested in review.test.ts.
 */

export type SetupField = {
  id: string;
  label: string;
  /** A fixed list to pick from; otherwise a free answer of `type`. */
  options?: string[];
  type?: "text" | "phone";
  /** One line saying what the answer changes. */
  hint?: string;
};

/** A group of setup fields under one heading ("Who to call"). */
export type SetupSection = { id: string; title: string; fields: string[] };

/** One profile (GET /profiles). The app uses one of them, SITE_PROFILE in hooks/use-profile.ts. */
export type Profile = {
  id: string;
  label: string;
  who: string;
  setup_fields: SetupField[];
  setup_sections?: SetupSection[];
};

/** Who a role's cards will call, in order (POST /contacts). */
export type PreviewContact = { id: string; short: string; name: string; status: Contact["status"] };

export type ProfileFields = Record<string, string>;

/** What sign-up and setup save in this browser: never the email or the password. */
export type SavedProfile = {
  active: string | null;
  fields: Record<string, ProfileFields>;
  /** The name given at sign-up; absent in older saves. */
  name?: string;
};

export type Urgency = "urgent" | "soon" | "log";

export type Contact = {
  id: string;
  name: string;
  phone?: string;
  phone_alt?: string[];
  email?: string;
  web?: string;
  hours?: string;
  for?: string;
  note?: string;
  /** ok: has a phone; not_set_up: a setup phone left blank; on_board: no phone, ask on board. */
  status: "ok" | "not_set_up" | "on_board";
};

/** The review card for one flagged signal (POST /review). */
export type ReviewCard = {
  review_id: string;
  signal_id: string;
  profile: string;
  card_order: CardField[];
  title: string;
  urgency: { level: Urgency; label: string };
  detected: string;
  do_now: string[];
  characteristics: { id: string; label: string; value: string }[];
  contacts: Contact[];
  report_info: string[];
  dont: string[];
  why_it_matters: string;
  reasons: string[];
  /** The prefilled report the Copy report button copies. */
  report_text: string;
  verdict: string;
  /** The local chat model reworded `detected` and `report_text`. */
  polished: boolean;
  /** Ships, live signals: "Find the device", a guided walk on Gabriel's live signal level. */
  walk?: {
    title: string;
    steps: string[];
    signal: { frequency_hz: number | null; label: string | null; level_db: number };
  } | null;
  /** From Juan Maddela's simulation, for a drone in its band: always simulated. */
  direction?: { text: string; how_located: string | null; uncertainty_m: number | null; simulated: true };
};

export type CardField =
  | "title"
  | "urgency"
  | "detected"
  | "do_now"
  | "walk"
  | "characteristics"
  | "contacts"
  | "report_info"
  | "dont"
  | "why_it_matters"
  | "reasons";

export const EMPTY_SAVED: SavedProfile = { active: null, fields: {} };

/** Read what sign-up saved; anything unreadable counts as not signed in. */
export function parseSaved(text: string | null): SavedProfile {
  if (!text) return EMPTY_SAVED;
  try {
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== "object") return EMPTY_SAVED;
    const { active, fields, name } = value as Record<string, unknown>;
    const clean: Record<string, ProfileFields> = {};
    if (fields && typeof fields === "object") {
      for (const [profile, answers] of Object.entries(fields as Record<string, unknown>)) {
        if (!answers || typeof answers !== "object") continue;
        clean[profile] = Object.fromEntries(
          Object.entries(answers as Record<string, unknown>).filter(
            (entry): entry is [string, string] => typeof entry[1] === "string",
          ),
        );
      }
    }
    return {
      active: typeof active === "string" ? active : null,
      fields: clean,
      ...(typeof name === "string" && name ? { name } : {}),
    };
  } catch {
    return EMPTY_SAVED;
  }
}

/** A tel: link for a phone number as people write it ("+1 703-313-5900"), or null if it has no digits. */
export function telHref(phone: string): string | null {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;
  return `tel:${trimmed.startsWith("+") ? "+" : ""}${digits}`;
}

/** The fields to send with a review request: only answers that are filled in. */
export function filledFields(fields: ProfileFields | undefined): ProfileFields {
  return Object.fromEntries(Object.entries(fields ?? {}).filter(([, value]) => value.trim() !== ""));
}

/** A link's site name for display ("www.ukmto.org"); the link as given if it is not a URL. */
export function hostOf(link: string): string {
  try {
    return new URL(link).hostname || link;
  } catch {
    return link;
  }
}

/**
 * The setup screen's preview: "Your cards will call: Team leader → S6". A contact whose
 * phone is blank says so; one on board needs no phone.
 */
export function previewText(
  contacts: readonly PreviewContact[],
  t: (key: "setup.preview" | "setup.notSetUp", vars?: Record<string, string>) => string,
): string {
  const names = contacts.map((contact) =>
    contact.status === "not_set_up" ? `${contact.short} (${t("setup.notSetUp")})` : contact.short,
  );
  return t("setup.preview", { contacts: names.join(" → ") });
}
