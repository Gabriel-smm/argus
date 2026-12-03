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
  /** Filled in when nothing was saved (the antenna starts as "Omnidirectional"). */
  default?: string;
};

/** A group of setup fields under one heading ("Who to call"). */
export type SetupSection = { id: string; title: string; fields: string[] };

/** One role on the sign-in page (GET /profiles). */
export type Profile = {
  id: string;
  label: string;
  who: string;
  setup_fields: SetupField[];
  setup_sections?: SetupSection[];
  /** The page this role starts on: the Overview, or the RF expert monitor. */
  lands_on?: "overview" | "rf";
};

/** Who a role's cards will call, in order (POST /contacts). */
export type PreviewContact = { id: string; short: string; name: string; status: Contact["status"] };

export type ProfileFields = Record<string, string>;

/** What the sign-in page saves in this browser. Answers are kept per role, so switching back keeps them. */
export type SavedProfile = {
  active: string | null;
  fields: Record<string, ProfileFields>;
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

/** A role's setup answers to start the form with: the saved ones over each field's default. */
export function startingAnswers(profile: Pick<Profile, "setup_fields">, saved: ProfileFields | undefined): ProfileFields {
  const defaults = Object.fromEntries(profile.setup_fields.flatMap((field) => (field.default ? [[field.id, field.default]] : [])));
  return { ...defaults, ...saved };
}

/**
 * The role cards on "Who's using Argus?": which one was used last (highlighted), and which
 * have saved answers (choosing one of those goes straight in; "Edit" opens its form).
 */
export function roleChoices(
  profiles: readonly Pick<Profile, "id">[],
  saved: SavedProfile,
): { id: string; lastUsed: boolean; hasSaved: boolean }[] {
  return profiles.map((profile) => ({
    id: profile.id,
    lastUsed: saved.active === profile.id,
    hasSaved: profile.id in saved.fields,
  }));
}

/** Read what the sign-in page saved; anything unreadable counts as not signed in. */
export function parseSaved(text: string | null): SavedProfile {
  if (!text) return EMPTY_SAVED;
  try {
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== "object") return EMPTY_SAVED;
    const { active, fields } = value as Record<string, unknown>;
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
    return { active: typeof active === "string" ? active : null, fields: clean };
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
